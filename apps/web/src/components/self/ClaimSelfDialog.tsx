import type { RelationAnchor, SessionUser, TreePayload, TreePerson } from '@family-tree/shared';
import { matchesName, roleAtLeast, similarPeople, splitName } from '@family-tree/shared/pure';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Search, UserPlus } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { PersonPicker } from '@/components/PersonPicker';
import { SaveError } from '@/components/person/save-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Skeleton, Spinner, Toggle } from '@/components/ui/misc';
import { ModalContent } from '@/components/ui/sheet';
import { ApiError, api } from '@/lib/api';
import { couplesOf } from '@/lib/couples';
import { type DisplayContext, listOf, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { cluesOf } from './clues';

interface ClaimSelfDialogProps {
  open: boolean;
  me: SessionUser;
  /** いま選んである自分。 */
  selfId: string | null;
  payload: TreePayload | undefined;
  /** 「あとで」。 */
  onLater: () => void;
  onLinked: (me: SessionUser) => Promise<void>;
}

type View = 'choose' | 'confirm' | 'add' | 'similar';

/**
 * 「家系図の中の、あなたはどなたですか？」
 * 登録済みの人から選んで確かめるか、いなければ自分を足して、アカウントとつなぐ。
 */
export function ClaimSelfDialog({ open, onLater, ...rest }: ClaimSelfDialogProps) {
  const title = useRef<HTMLHeadingElement>(null);
  /** 送っているあいだは閉じない（閉じたのに、つながった、とならないように）。 */
  const [sending, setSending] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && !sending && onLater()}>
      <ModalContent
        className="w-[min(540px,calc(100vw-1.5rem))] p-5 sm:p-6"
        // スマホで、開いたとたんにキーボードが出ないよう、欄ではなく見出しから始める。
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus({ preventScroll: true });
        }}
        // うっかり外を押しただけで、もうたずねなくなるのを防ぐ。
        onInteractOutside={(event) => event.preventDefault()}
      >
        <ClaimSelf {...rest} title={title} onLater={onLater} onSending={setSending} />
      </ModalContent>
    </Dialog.Root>
  );
}

function ClaimSelf({
  me,
  selfId,
  payload,
  title,
  onLater,
  onLinked,
  onSending,
}: Omit<ClaimSelfDialogProps, 'open'> & {
  title: React.RefObject<HTMLHeadingElement | null>;
  onSending: (sending: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [settings] = useDisplaySettings();
  const context = useMemo<DisplayContext>(
    () => ({ locale: getLocale() as DisplayContext['locale'], calendar: settings.calendar }),
    [settings.calendar],
  );
  const canAdd = roleAtLeast(me.role, 'editor');
  const [view, setView] = useState<View>('choose');
  const [picked, setPicked] = useState<TreePerson | null>(null);
  /** 確かめる画面で「いいえ」を押したときに戻るところ。 */
  const [from, setFrom] = useState<View>('choose');
  const [draft, setDraft] = useState<Draft>(() => ({
    ...splitName(me.name),
    kind: 'later',
    personId: null,
    unionId: null,
    joinChildren: true,
  }));

  const taken = useQuery({
    queryKey: ['taken-persons'],
    queryFn: api.takenPersons,
    staleTime: 0,
  });
  const takenIds = useMemo(() => new Set(taken.data?.personIds), [taken.data]);
  const living = useMemo(
    () =>
      (payload?.persons ?? [])
        .filter((person) => person.isLiving && !person.deathYear)
        .map((person) => ({ person, name: nameOf(person, context) || m.unnamed() }))
        .sort((a, b) => a.name.localeCompare(b.name, context.locale))
        .map(({ person }) => person),
    [payload, context],
  );
  const clues = useMemo(
    () => (payload ? cluesOf(payload, context) : new Map<string, string[]>()),
    [payload, context],
  );

  // 画面が替わったら、見出しから読み上げる。
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    title.current?.focus({ preventScroll: true });
  }, [view, title]);

  const refused = (cause: unknown) => {
    onSending(false);
    // ほかの人が先に選んでいたら、選べないことを、すぐ一覧にも出す。
    if (cause instanceof ApiError && cause.code === 'person_taken')
      void queryClient.invalidateQueries({ queryKey: ['taken-persons'] });
  };
  const choose = useMutation({
    mutationFn: async (personId: string) => {
      onSending(true);
      await onLinked(await api.chooseSelf(personId));
    },
    onSuccess: () => onSending(false),
    onError: refused,
  });
  const create = useMutation({
    mutationFn: async () => {
      onSending(true);
      const family = draft.family.trim() || undefined;
      const given = draft.given.trim() || undefined;
      await onLinked(
        await api.createSelf({
          family,
          given,
          anchor: anchorOf(draft, payload),
          replaces: me.personId ?? null,
        }),
      );
    },
    onSuccess: () => onSending(false),
    onError: refused,
  });

  const similar = useMemo(
    () => similarPeople({ family: draft.family, given: draft.given }, living),
    [draft.family, draft.given, living],
  );
  const pick = (person: TreePerson) => {
    choose.reset();
    setPicked(person);
    setFrom(view);
    setView('confirm');
  };
  const row = (person: TreePerson) => (
    <PersonRow
      key={person.id}
      person={person}
      context={context}
      clue={clues.get(person.id)}
      state={person.id === selfId ? 'self' : takenIds.has(person.id) ? 'taken' : 'free'}
      onPick={() => pick(person)}
    />
  );

  if (view === 'confirm' && picked) {
    const name = nameOf(picked, context) || m.unnamed();
    return (
      <div className="flex flex-col items-center text-center" data-testid="claim-confirm">
        <PersonAvatar person={picked} locale={context.locale} size={96} />
        <Heading ref={title} className="mt-4">
          {m.self_confirm_title({ name })}
        </Heading>
        <Clue parts={clues.get(picked.id)} className="mt-1.5 text-sm text-ink" />
        <p className="mt-3 text-sm leading-relaxed text-muted">{m.self_confirm_body()}</p>
        <div className="mt-4 w-full text-left empty:hidden">
          <SaveError cause={choose.error} />
        </div>
        <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row-reverse sm:justify-center">
          <Button
            variant="primary"
            size="lg"
            disabled={choose.isPending || takenIds.has(picked.id)}
            onClick={() => choose.mutate(picked.id)}
          >
            {choose.isPending ? <Spinner className="size-4" /> : m.self_yes()}
          </Button>
          <Button
            variant="outline"
            size="lg"
            disabled={choose.isPending}
            onClick={() => setView(from)}
          >
            {m.self_no()}
          </Button>
        </div>
      </div>
    );
  }

  if (view === 'similar') {
    return (
      <div data-testid="claim-similar">
        <Heading ref={title}>{m.self_similar_title()}</Heading>
        <p className="mt-2 text-sm leading-relaxed text-muted">{m.self_similar_lead()}</p>
        <ul className={cn(listClass, 'mt-4')}>{similar.map(row)}</ul>
        <div className="mt-4 empty:hidden">
          <SaveError cause={create.error} />
        </div>
        <Actions>
          <Button variant="outline" disabled={create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? <Spinner className="size-4" /> : m.self_similar_none()}
          </Button>
          <Button variant="ghost" disabled={create.isPending} onClick={() => setView('add')}>
            {m.back()}
          </Button>
        </Actions>
      </div>
    );
  }

  if (view === 'add') {
    return (
      <AddSelf
        title={title}
        draft={draft}
        onChange={(patch) => {
          create.reset();
          setDraft((previous) => ({ ...previous, ...patch }));
        }}
        payload={payload}
        context={context}
        pending={create.isPending}
        error={create.error}
        onBack={() => setView('choose')}
        // 二重に作る前に、よく似た名前の人を見せる。
        onSubmit={() => (similar.length > 0 ? setView('similar') : create.mutate())}
      />
    );
  }

  return (
    <Choose
      title={title}
      me={me}
      living={living}
      loading={!payload || taken.isLoading}
      row={row}
      canAdd={canAdd}
      onAdd={() => setView('add')}
      onLater={onLater}
    />
  );
}

/** 小さい画面や大きい文字でも、下の「あとで」まで見えるように、一覧のほうを縮める。 */
const listClass =
  'scroll-quiet max-h-[max(10rem,min(24rem,100dvh-31rem))] sm:max-h-[min(24rem,46dvh)] overflow-y-auto overscroll-contain rounded-[16px] border border-line';

function Heading({
  ref,
  className,
  children,
}: {
  ref: React.Ref<HTMLHeadingElement>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Title
      ref={ref}
      tabIndex={-1}
      className={cn(
        // 日本語は「、」のあとで折り返す（言葉の途中で切らない）。
        'serif break-keep text-[1.375rem] leading-snug text-ink outline-none [overflow-wrap:anywhere]',
        className,
      )}
    >
      {children}
    </Dialog.Title>
  );
}

/** 下のボタン。スマホでは縦に並べて、長い言葉でもはみ出さないようにする。 */
function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">{children}</div>;
}

function Choose({
  title,
  me,
  living,
  loading,
  row,
  canAdd,
  onAdd,
  onLater,
}: {
  title: React.RefObject<HTMLHeadingElement | null>;
  me: SessionUser;
  living: TreePerson[];
  loading: boolean;
  row: (person: TreePerson) => ReactNode;
  canAdd: boolean;
  onAdd: () => void;
  onLater: () => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);
  // 旧姓やあだ名は図のデータに入っていないので、サーバーでも探す。
  const found = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: debounced.length > 0,
    staleTime: 30_000,
  });
  const near = useMemo(() => similarPeople(splitName(me.name), living), [me.name, living]);
  const results = useMemo(() => {
    const ids = new Set(debounced ? found.data?.map((result) => result.personId) : []);
    return living.filter((person) => matchesName(query, person) || ids.has(person.id));
  }, [living, query, debounced, found.data]);
  const searching = query.trim() !== '';
  const suggested = !searching && near.length > 0;

  return (
    <div data-testid="claim-choose">
      <Heading ref={title}>{m.self_title()}</Heading>
      <p className="mt-2 text-sm leading-relaxed text-muted">{m.self_lead()}</p>
      {living.length > 0 && (
        <div className="relative mt-4">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={m.self_search()}
            aria-label={m.self_search()}
            autoComplete="off"
            className="pl-10"
          />
        </div>
      )}
      {loading ? (
        <Skeleton className="mt-3 h-48 rounded-[16px]" />
      ) : (
        <ul className={cn(listClass, 'mt-3')} aria-label={m.self_everyone()}>
          {suggested && (
            <>
              <Divider>{m.self_near()}</Divider>
              {near.map(row)}
              <Divider>{m.self_everyone()}</Divider>
            </>
          )}
          {(suggested ? living.filter((person) => !near.includes(person)) : results).map(row)}
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted">
              {found.isFetching ? (
                <Spinner className="mx-auto size-4" />
              ) : searching ? (
                m.search_no_result()
              ) : (
                m.self_empty()
              )}
            </li>
          )}
        </ul>
      )}
      {!canAdd && <p className="mt-3 text-sm leading-relaxed text-muted">{m.self_ask_editor()}</p>}
      <Actions>
        {canAdd && (
          <Button variant="outline" className="h-auto whitespace-normal py-2" onClick={onAdd}>
            <UserPlus className="size-4 shrink-0" aria-hidden />
            {m.self_add()}
          </Button>
        )}
        <Button variant="ghost" onClick={onLater}>
          {m.tour_later()}
        </Button>
      </Actions>
    </div>
  );
}

/** 見分ける手がかり。折り返すときは、「だれの子」と「生まれた年」のあいだで分ける。 */
function Clue({ parts, className }: { parts?: string[]; className: string }) {
  if (!parts?.length) return null;
  return (
    <span className={cn('block', className)}>
      {parts.map((part, index) => (
        <span key={part} className="inline-block">
          {part}
          {index < parts.length - 1 && <span className="whitespace-pre"> · </span>}
        </span>
      ))}
    </span>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <li className="border-b border-hairline bg-sunken/50 px-4 py-1.5 text-xs font-medium text-muted">
      {children}
    </li>
  );
}

function PersonRow({
  person,
  context,
  clue,
  state,
  onPick,
}: {
  person: TreePerson;
  context: DisplayContext;
  clue?: string[];
  state: 'free' | 'taken' | 'self';
  onPick: () => void;
}) {
  const note = state === 'taken' ? m.self_taken() : state === 'self' ? m.self_current() : null;
  return (
    <li className="border-b border-hairline last:border-0">
      <button
        type="button"
        onClick={onPick}
        disabled={state !== 'free'}
        data-claim-person={person.id}
        className="tap flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors enabled:hover:bg-sunken/70 focus-visible:-outline-offset-2"
      >
        <span className={cn('shrink-0', state === 'taken' && 'opacity-50')}>
          <PersonAvatar person={person} locale={context.locale} size={44} />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'serif block text-[1.0625rem] leading-snug',
              state === 'taken' ? 'text-muted' : 'text-ink',
            )}
            style={{ overflowWrap: 'anywhere' }}
          >
            {nameOf(person, context) || m.unnamed()}
          </span>
          <Clue parts={clue} className="text-xs leading-relaxed text-muted" />
          {note && <span className="block text-xs font-medium text-ink">{note}</span>}
        </span>
        {state === 'free' && <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />}
      </button>
    </li>
  );
}

const relations = ['later', 'child', 'parent', 'sibling', 'spouse'] as const;
type Relation = (typeof relations)[number];
const relationLabel: Record<Relation, () => string> = {
  later: () => m.self_relation_later(),
  child: () => m.self_relation_child(),
  parent: () => m.self_relation_parent(),
  sibling: () => m.self_relation_sibling(),
  spouse: () => m.self_relation_spouse(),
};

interface Draft {
  family: string;
  given: string;
  kind: Relation;
  /** だれとのつながりか。 */
  personId: string | null;
  /** だれかの子のとき、もう1人の親との組（null は、まだ選んでいない）。 */
  unionId: string | null;
  /** だれかの配偶者のとき、その人の子の親にもなるか。 */
  joinChildren: boolean;
}

/** 「もう1人の親は、ほかの人・わからない」を選んだときの値。 */
const NO_PARTNER = 'none';

function anchorOf(draft: Draft, payload: TreePayload | undefined): RelationAnchor | undefined {
  const { kind, personId } = draft;
  if (kind === 'later' || !personId) return undefined;
  const { couples, single } = couplesOf(payload, personId, (id) => id);
  if (kind === 'spouse')
    return {
      kind,
      personId,
      unionType: 'marriage',
      unionId: single && draft.joinChildren ? single.unionId : undefined,
    };
  if (kind === 'child') {
    const union = draft.unionId ?? couples[0]?.unionId;
    return {
      kind,
      personId,
      relation: 'biological',
      unionId: union === NO_PARTNER ? null : union,
    };
  }
  return { kind, personId, relation: 'biological' };
}

function AddSelf({
  title,
  draft,
  onChange,
  payload,
  context,
  pending,
  error,
  onBack,
  onSubmit,
}: {
  title: React.RefObject<HTMLHeadingElement | null>;
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  payload: TreePayload | undefined;
  context: DisplayContext;
  pending: boolean;
  error: unknown;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const [tried, setTried] = useState(false);
  const { couples, single } = useMemo(() => {
    const persons = new Map((payload?.persons ?? []).map((person) => [person.id, person]));
    return couplesOf(payload, draft.personId, (id) => {
      const person = persons.get(id);
      return person ? nameOf(person, context) || m.unnamed() : '';
    });
  }, [payload, draft.personId, context]);
  const nameMissing = !draft.family.trim() && !draft.given.trim();
  const personMissing = draft.kind !== 'later' && !draft.personId;

  const names = (['family', 'given'] as const).map((part) => (
    <Field key={part} label={part === 'family' ? m.field_family_name() : m.field_given_name()}>
      {(id) => (
        <Input
          id={id}
          value={draft[part]}
          maxLength={80}
          autoComplete="off"
          aria-invalid={tried && nameMissing}
          onChange={(event) => onChange({ [part]: event.target.value })}
        />
      )}
    </Field>
  ));

  return (
    <form
      data-testid="claim-add"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!nameMissing && !personMissing && !pending) onSubmit();
      }}
    >
      <Heading ref={title}>{m.self_add_title()}</Heading>
      <p className="mt-2 text-sm leading-relaxed text-muted">{m.self_add_lead()}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {/* 日本語のほかは、名を先に書く。 */}
        {context.locale === 'ja' ? names : names.toReversed()}
      </div>
      {tried && nameMissing && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {m.add_name_missing()}
        </p>
      )}

      <Field className="mt-4" label={m.self_relation()}>
        {(id) => (
          <Select
            id={id}
            value={draft.kind}
            onChange={(event) => onChange({ kind: event.target.value as Relation })}
          >
            {relations.map((kind) => (
              <option key={kind} value={kind}>
                {relationLabel[kind]()}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {draft.kind !== 'later' && (
        <div className="mt-3 rounded-[16px] border border-line bg-raised p-3">
          <PersonPicker
            label={m.self_relation_person()}
            value={draft.personId}
            onChange={(personId) => onChange({ personId, unionId: null })}
          />
          {draft.kind === 'child' && couples.length > 0 && (
            <Field className="mt-3" label={m.add_other_parent()}>
              {(id) => (
                <Select
                  id={id}
                  value={draft.unionId ?? couples[0]!.unionId}
                  onChange={(event) => onChange({ unionId: event.target.value })}
                >
                  {couples.map((couple) => (
                    <option key={couple.unionId} value={couple.unionId}>
                      {couple.partner}
                    </option>
                  ))}
                  <option value={NO_PARTNER}>{m.add_other_parent_none()}</option>
                </Select>
              )}
            </Field>
          )}
          {draft.kind === 'spouse' && single && (
            <div className="mt-3">
              <Toggle
                label={m.add_join_children({ names: listOf(single.children, context.locale) })}
                checked={draft.joinChildren}
                onCheckedChange={(joinChildren) => onChange({ joinChildren })}
              />
            </div>
          )}
        </div>
      )}
      {tried && personMissing && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {m.self_relation_missing()}
        </p>
      )}
      <div className="mt-4 empty:hidden">
        <SaveError cause={error} />
      </div>
      <Actions>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? <Spinner className="size-4" /> : m.self_add_submit()}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
          {m.back()}
        </Button>
      </Actions>
    </form>
  );
}
