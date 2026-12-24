import type {
  AmbiguousDate,
  ChildRelation,
  RelationAnchor,
  TreePayload,
} from '@family-tree/shared';
import { childRelations } from '@family-tree/shared/pure';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, Search, Undo2, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AmbiguousDateField } from '@/components/person/AmbiguousDateField';
import { childRelationLabel, parentRelationLabel } from '@/components/person/labels';
import { SaveError } from '@/components/person/save-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { SegmentedControl, Spinner, Toggle } from '@/components/ui/misc';
import { ModalContent } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { type DisplayContext, listOf, nameOf, relativeTime, withNote } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

export type AddPersonTarget =
  | { kind: 'standalone' }
  | { kind: 'parent' | 'spouse' | 'child' | 'sibling'; personId: string; personName: string };

const titles: Record<AddPersonTarget['kind'], () => string> = {
  standalone: () => m.tree_add_person(),
  parent: () => m.add_parent(),
  spouse: () => m.add_spouse(),
  child: () => m.add_child(),
  sibling: () => m.add_sibling(),
};

/** 「相手は書かない」を選んだときの値。 */
const NO_PARTNER = 'none';

interface AddPersonDialogProps {
  target: AddPersonTarget | null;
  payload: TreePayload | undefined;
  context: DisplayContext;
  onClose: () => void;
  onCreated: (personId: string, target: AddPersonTarget) => void;
}

/**
 * 人を足す（要件 6章「家系図上の人物から親・配偶者・子・兄弟姉妹を追加」）。
 * 名前だけで登録できる。すでに登録されている人を選んでつなぐこともできる
 * （婚姻で別の家系から来た人などを、二重に登録しないため）。
 */
export function AddPersonDialog({ target, onClose, ...rest }: AddPersonDialogProps) {
  // 閉じる動きのあいだも中身が空にならないよう、最後の相手を持っておく。
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  return (
    <Dialog.Root open={target !== null} onOpenChange={(next) => !next && onClose()}>
      <ModalContent>
        {shown && <AddPersonForm key={keyOf(shown)} {...rest} target={shown} onClose={onClose} />}
      </ModalContent>
    </Dialog.Root>
  );
}

const keyOf = (target: AddPersonTarget) =>
  target.kind === 'standalone' ? target.kind : `${target.kind}-${target.personId}`;

type Mode = 'new' | 'existing' | 'deleted';

function AddPersonForm({
  target,
  payload,
  context,
  onClose,
  onCreated,
}: AddPersonDialogProps & { target: AddPersonTarget }) {
  const queryClient = useQueryClient();
  const relative = target.kind === 'standalone' ? null : target;
  const [mode, setMode] = useState<Mode>('new');
  const [family, setFamily] = useState('');
  const [given, setGiven] = useState('');
  const [familyKana, setFamilyKana] = useState('');
  const [givenKana, setGivenKana] = useState('');
  const [more, setMore] = useState(false);
  const [birthDate, setBirthDate] = useState<AmbiguousDate | null>(null);
  const [isLiving, setIsLiving] = useState(true);
  const [deathDate, setDeathDate] = useState<AmbiguousDate | null>(null);
  const [relation, setRelation] = useState<ChildRelation>('biological');
  const [nameMissing, setNameMissing] = useState(false);

  // この人が親・配偶者として入っている組。子の相手を選ぶときと、配偶者を足すときに使う。
  const { couples, single } = useMemo(() => {
    const persons = new Map((payload?.persons ?? []).map((person) => [person.id, person]));
    const name = (id: string) => {
      const person = persons.get(id);
      return person ? nameOf(person, context) || m.unnamed() : '';
    };
    const couples: { unionId: string; partner: string; ended: boolean }[] = [];
    let single: { unionId: string; children: string[] } | null = null;
    for (const union of payload?.unions ?? []) {
      if (!relative || ![union.partnerAId, union.partnerBId].includes(relative.personId)) continue;
      const partnerId =
        union.partnerAId === relative.personId ? union.partnerBId : union.partnerAId;
      const partner = partnerId ? name(partnerId) : '';
      if (partner) couples.push({ unionId: union.id, partner, ended: !!union.endReason });
      else if (union.children.length > 0)
        single = {
          unionId: union.id,
          children: union.children.map((child) => name(child.personId)).filter(Boolean),
        };
    }
    // いま続いている相手を先に出す。
    couples.sort((a, b) => Number(a.ended) - Number(b.ended));
    return { couples, single };
  }, [payload, relative, context]);
  const [union, setUnion] = useState<string | null>(null);
  const chosenUnion = union ?? couples[0]?.unionId ?? NO_PARTNER;
  const [joinChildren, setJoinChildren] = useState(true);

  const familyName = useMemo(() => {
    const person = relative && payload?.persons.find((item) => item.id === relative.personId);
    return person?.family ?? null;
  }, [payload, relative]);

  const anchor = (): RelationAnchor | undefined => {
    if (!relative) return undefined;
    const { kind, personId } = relative;
    if (kind === 'spouse')
      return {
        kind,
        personId,
        unionType: 'marriage',
        unionId: single && joinChildren ? single.unionId : undefined,
      };
    if (kind === 'child')
      return {
        kind,
        personId,
        relation,
        unionId: couples.length === 0 ? undefined : chosenUnion === NO_PARTNER ? null : chosenUnion,
      };
    return { kind, personId, relation };
  };

  const done = async (personId: string) => {
    await Promise.all(
      ['tree', 'person', 'audit', 'timeline', 'place-map', 'deleted-persons'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
    onCreated(personId, target);
    onClose();
  };

  const create = useMutation({
    mutationFn: () =>
      api.createPerson({
        family: family.trim() || undefined,
        given: given.trim() || undefined,
        familyKana: familyKana.trim() || undefined,
        givenKana: givenKana.trim() || undefined,
        birthDate: birthDate ?? undefined,
        isLiving,
        deathDate: isLiving ? undefined : (deathDate ?? undefined),
        anchor: anchor(),
      }),
    onSuccess: (created) => done(created.id),
  });

  const deleted = useQuery({
    queryKey: ['deleted-persons'],
    queryFn: api.deletedPersons,
    enabled: !relative,
  });

  const modes: { value: Mode; label: string; icon: React.ReactNode }[] = [
    { value: 'new', label: m.add_mode_new(), icon: <UserPlus /> },
  ];
  if (relative) modes.push({ value: 'existing', label: m.add_mode_existing(), icon: <Users /> });
  else if (deleted.data?.length)
    modes.push({ value: 'deleted', label: m.add_mode_deleted(), icon: <Undo2 /> });

  const relationLabels = relative?.kind === 'parent' ? parentRelationLabel : childRelationLabel;

  return (
    <>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent">
          <UserPlus className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <Dialog.Title className="serif text-xl text-ink">{titles[target.kind]()}</Dialog.Title>
          {relative && (
            <Dialog.Description className="mt-0.5 text-sm text-muted">
              {m.add_for({ name: relative.personName })}
            </Dialog.Description>
          )}
        </div>
      </div>

      {modes.length > 1 && (
        <SegmentedControl
          className="mt-5 w-full [&>label]:flex-1"
          label={m.add_mode()}
          value={mode}
          onChange={setMode}
          options={modes}
        />
      )}

      {mode !== 'deleted' && relative?.kind === 'child' && couples.length > 0 && (
        <Field className="mt-4" label={m.add_other_parent()}>
          {(id) => (
            <Select id={id} value={chosenUnion} onChange={(event) => setUnion(event.target.value)}>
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

      {relative?.kind === 'spouse' && single && (
        <div className="mt-4 rounded-[16px] border border-line bg-raised px-4 py-2">
          <Toggle
            label={m.add_join_children({ names: listOf(single.children, getLocale()) })}
            checked={joinChildren}
            onCheckedChange={setJoinChildren}
          />
        </div>
      )}

      {mode !== 'deleted' && relative && relative.kind !== 'spouse' && (
        <Field className="mt-4" label={m.add_relation()}>
          {(id) => (
            <Select
              id={id}
              value={relation}
              onChange={(event) => setRelation(event.target.value as ChildRelation)}
            >
              {childRelations.map((value) => (
                <option key={value} value={value}>
                  {relationLabels[value]()}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      {mode === 'new' && (
        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (![family, given, familyKana, givenKana].some((value) => value.trim())) {
              setNameMissing(true);
              return;
            }
            create.mutate();
          }}
        >
          <p className="-mt-1 text-sm leading-relaxed text-muted">{m.add_name_only()}</p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            <Field label={m.field_family_name()}>
              {(id) => (
                <>
                  <Input
                    id={id}
                    value={family}
                    onChange={(event) => setFamily(event.target.value)}
                    autoComplete="off"
                    aria-invalid={nameMissing}
                  />
                  {familyName && !family && (
                    <button
                      type="button"
                      onClick={() => setFamily(familyName)}
                      className="min-h-9 self-start rounded-full border border-line px-3 text-xs text-muted transition-colors hover:border-accent/50 hover:text-ink"
                    >
                      {m.add_same_family({ name: familyName })}
                    </button>
                  )}
                </>
              )}
            </Field>
            <Field label={m.field_given_name()}>
              {(id) => (
                <Input
                  id={id}
                  value={given}
                  onChange={(event) => setGiven(event.target.value)}
                  autoComplete="off"
                  aria-invalid={nameMissing}
                  autoFocus
                />
              )}
            </Field>
          </div>
          {nameMissing && !family && !given && (
            <p role="alert" className="-mt-2 text-sm text-danger">
              {m.add_name_missing()}
            </p>
          )}

          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((value) => !value)}
            className="tap -my-1 flex items-center gap-1.5 self-start text-sm text-muted transition-colors hover:text-ink"
          >
            <ChevronRight
              className={cn('size-4 transition-transform', more && 'rotate-90')}
              aria-hidden
            />
            {m.add_more()}
          </button>
          {more && (
            <div className="flex animate-pop-in flex-col gap-4">
              <div className="grid grid-cols-2 gap-x-3">
                <Field label={withNote(m.field_kana(), m.field_family_name(), getLocale())}>
                  {(id) => (
                    <Input
                      id={id}
                      value={familyKana}
                      onChange={(event) => setFamilyKana(event.target.value)}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <Field label={withNote(m.field_kana(), m.field_given_name(), getLocale())}>
                  {(id) => (
                    <Input
                      id={id}
                      value={givenKana}
                      onChange={(event) => setGivenKana(event.target.value)}
                      autoComplete="off"
                    />
                  )}
                </Field>
              </div>
              <AmbiguousDateField
                label={m.field_birth()}
                value={birthDate}
                onChange={setBirthDate}
              />
              <div className="rounded-[16px] border border-line bg-raised px-4 py-2">
                <Toggle
                  label={m.field_is_living()}
                  checked={isLiving}
                  onCheckedChange={setIsLiving}
                />
              </div>
              {!isLiving && (
                <AmbiguousDateField
                  label={m.field_death()}
                  value={deathDate}
                  onChange={setDeathDate}
                  compact
                />
              )}
            </div>
          )}

          <SaveError cause={create.error} />
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit" variant="primary" disabled={create.isPending}>
              {create.isPending ? <Spinner className="size-4" /> : m.add()}
            </Button>
          </div>
        </form>
      )}

      {mode === 'existing' && relative && (
        <ExistingPicker
          personId={relative.personId}
          anchor={anchor}
          onClose={onClose}
          onDone={done}
        />
      )}
      {mode === 'deleted' && (
        <DeletedPicker
          people={deleted.data ?? []}
          context={context}
          onClose={onClose}
          onDone={done}
        />
      )}
    </>
  );
}

const listClass =
  'scroll-quiet max-h-64 overflow-y-auto overscroll-contain rounded-[14px] border border-line';

/** 登録済みの人を探して、つなぐ。 */
function ExistingPicker({
  personId,
  anchor,
  onClose,
  onDone,
}: {
  personId: string;
  anchor: () => RelationAnchor | undefined;
  onClose: () => void;
  onDone: (personId: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: debounced.length > 0,
    staleTime: 30_000,
  });
  const people = results.data?.filter((result) => result.personId !== personId);

  const link = useMutation({
    mutationFn: async (id: string) => {
      const relation = anchor();
      if (!relation) throw new Error('no anchor');
      await api.linkRelation(id, relation);
      return id;
    },
    onSuccess: onDone,
  });

  return (
    <div className="mt-5 flex flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPicked(null);
          }}
          placeholder={m.search_placeholder()}
          aria-label={m.search_placeholder()}
          className="pl-10"
        />
      </div>
      <ul className={listClass}>
        {!debounced && (
          <li className="px-4 py-6 text-center text-sm text-muted">{m.add_existing_hint()}</li>
        )}
        {results.isFetching && (
          <li className="grid place-items-center py-6">
            <Spinner className="size-4" />
          </li>
        )}
        {debounced && !results.isFetching && people?.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted">{m.search_no_result()}</li>
        )}
        {people?.map((result) => (
          <PickRow
            key={result.personId}
            picked={picked === result.personId}
            onPick={() => {
              link.reset();
              setPicked(result.personId);
            }}
            name={result.display}
            note={result.secondary}
            avatarUrl={result.avatarUrl}
          />
        ))}
      </ul>
      <SaveError cause={link.error ?? results.error} />
      <div className="mt-1 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {m.cancel()}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!picked || link.isPending}
          onClick={() => picked && link.mutate(picked)}
        >
          {link.isPending ? <Spinner className="size-4" /> : m.add_link()}
        </Button>
      </div>
    </div>
  );
}

/** 前に消した人を選んで、つながりごと戻す。 */
function DeletedPicker({
  people,
  context,
  onClose,
  onDone,
}: {
  people: Awaited<ReturnType<typeof api.deletedPersons>>;
  context: DisplayContext;
  onClose: () => void;
  onDone: (personId: string) => Promise<void>;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const restore = useMutation({
    mutationFn: async (id: string) => {
      await api.restorePerson(id);
      return id;
    },
    onSuccess: onDone,
  });
  return (
    <div className="mt-5 flex flex-col gap-3">
      <p className="text-sm leading-relaxed text-muted">{m.add_deleted_lead()}</p>
      <ul className={listClass}>
        {people.map((person) => (
          <PickRow
            key={person.id}
            picked={picked === person.id}
            onPick={() => setPicked(person.id)}
            name={person.display}
            note={relativeTime(person.deletedAt, context.locale)}
          />
        ))}
      </ul>
      <SaveError cause={restore.error} />
      <div className="mt-1 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {m.cancel()}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!picked || restore.isPending}
          onClick={() => picked && restore.mutate(picked)}
        >
          {restore.isPending ? <Spinner className="size-4" /> : m.person_restore()}
        </Button>
      </div>
    </div>
  );
}

function PickRow({
  picked,
  onPick,
  name,
  note,
  avatarUrl,
}: {
  picked: boolean;
  onPick: () => void;
  name: string;
  note?: string | null;
  avatarUrl?: string | null;
}) {
  return (
    <li className="border-b border-hairline last:border-0">
      <button
        type="button"
        onClick={onPick}
        aria-pressed={picked}
        className={cn(
          'tap flex w-full items-center gap-3 px-3 py-1.5 text-left transition-colors',
          picked ? 'bg-accent-soft' : 'hover:bg-sunken/70',
        )}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            className="serif grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-sm text-muted"
            aria-hidden
          >
            {[...name][0]}
          </span>
        )}
        <span className="serif min-w-0 flex-1 truncate text-ink">{name}</span>
        {note && <span className="year text-xs text-subtle">{note}</span>}
        {picked && <Check className="size-4 text-accent" aria-hidden />}
      </button>
    </li>
  );
}
