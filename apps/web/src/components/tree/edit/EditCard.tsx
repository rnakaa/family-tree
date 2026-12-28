import {
  type ChildRelation,
  childRelations,
  type TreePerson,
  type TreeUnion,
} from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  BookUser,
  CalendarHeart,
  ChevronRight,
  Link2,
  Link2Off,
  UserPlus,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { SpouseEditor } from '@/components/person/FamilyEditor';
import { childRelationLabel, parentRelationLabel } from '@/components/person/labels';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Input, Select } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { type DisplayContext, withNote } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import type { Pane } from '../framing';
import { endText } from '../UnionNotes';
import {
  type Ask,
  type Family,
  type Grip,
  type Plan,
  partnersOf,
  planKey,
  type Target,
} from './links';
import type { Step, TreeEdit } from './useTreeEdit';
import { parentsText } from './words';

/** 一覧に一度に出す数。多いときは、名前でしぼってもらう。 */
const MOST_LISTED = 40;

/**
 * 編集中に、選んだ線や人について「できること」を出すカード。
 * 引っぱらなくても、ここだけで全部できる（指でも、キーボードでも、読み上げでも同じ道筋）。
 */
export function EditCard({
  edit,
  context,
  onOpenPerson,
  onAddChild,
  onShown,
}: {
  edit: TreeEdit;
  context: DisplayContext;
  /** カードが出た。選んでいる人が下に隠れるときは、図のほうをずらしてもらう。 */
  onShown: (personId: string, card: Pane) => void;
  onOpenPerson: (personId: string) => void;
  onAddChild: (personId: string, unionId: string) => void;
}) {
  const { step, setStep, words, family, payload } = edit;
  const [confirm, confirmDialog] = useConfirm();
  const box = useRef<HTMLElement>(null);
  const persons = useMemo(
    () => new Map(payload.persons.map((person) => [person.id, person])),
    [payload],
  );
  const key = step ? JSON.stringify(step) : null;
  const about = step && personOf(step, family);
  const shown = useRef(onShown);
  shown.current = onShown;

  // キーボードや読み上げで選んだときも、続けて操作できるように、カードへ移る。
  useEffect(() => {
    if (key) box.current?.focus({ preventScroll: true });
  }, [key]);
  useEffect(() => {
    const card = box.current;
    if (!key || !about || !card) return;
    // 出てくる動きの途中でも正しく測れるよう、変形を含まない値を使う。
    const { offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight } = card;
    shown.current(about, { left, top, right: left + offsetWidth, bottom: top + offsetHeight });
  }, [key, about]);

  if (!step) return confirmDialog;

  const close = () => setStep(null);
  const shell = (
    title: string,
    faces: (string | null | undefined)[],
    body: ReactNode,
    detail = '',
  ) => (
    <>
      <section
        ref={box}
        tabIndex={-1}
        aria-label={[title, detail].filter(Boolean).join(' · ')}
        data-testid="edit-card"
        className="tree-edit-card fixed z-30 flex animate-pop-in flex-col rounded-[22px] border border-line bg-surface shadow-panel outline-none"
      >
        <header className="flex items-center gap-3 py-2 pl-4 pr-2">
          <Faces ids={faces} persons={persons} context={context} />
          <div className="min-w-0 flex-1 py-1">
            <h2 className="serif text-[1.0625rem] leading-snug text-ink [word-break:auto-phrase]">
              {title}
            </h2>
            {detail && (
              <p className="text-sm leading-snug text-muted [word-break:auto-phrase]">{detail}</p>
            )}
          </div>
          <Button variant="quiet" size="icon" aria-label={m.close()} onClick={close}>
            <X className="size-4" aria-hidden />
          </Button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2">{body}</div>
      </section>
      {confirmDialog}
    </>
  );

  if (step.kind === 'link') {
    const union = family.unions.get(step.unionId);
    const child = union?.children.find((item) => item.personId === step.childId);
    if (!union || !child) return confirmDialog;
    const parents = parentsText(family, union.id, words);
    return shell(
      words.people([step.childId]),
      [step.childId],
      <>
        <Action
          icon={<ArrowRightLeft />}
          onClick={() => setStep({ kind: 'pick', grip: { ...step, kind: 'link' } })}
        >
          {m.tree_edit_relink()}
        </Action>
        <div className="px-3 py-2">
          <Field label={m.family_relation_to_parents()}>
            {(id) => (
              <Select
                id={id}
                value={child.relation}
                disabled={edit.busy}
                onChange={(event) =>
                  edit.setRelation(union.id, step.childId, event.target.value as ChildRelation)
                }
              >
                {childRelations.map((value) => (
                  <option key={value} value={value}>
                    {withNote(
                      childRelationLabel[value](),
                      parentRelationLabel[value](),
                      context.locale,
                    )}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Action
          icon={<Link2Off />}
          danger
          onClick={async () => {
            const ok = await confirm({
              title: m.family_unlink_child_confirm({ name: words.name(step.childId) }),
              body: m.tree_edit_unlink_child_body({ child: words.name(step.childId), parents }),
              confirmLabel: m.family_unlink(),
              danger: true,
            });
            if (ok) edit.removeLink(union.id, step.childId);
          }}
        >
          {m.family_unlink()}
        </Action>
      </>,
      m.tree_edit_child_of({ parents }),
    );
  }

  if (step.kind === 'family') {
    const union = family.unions.get(step.unionId);
    const children = (union?.children ?? []).filter((child) => persons.has(child.personId));
    return shell(
      m.tree_edit_which_child(),
      [],
      children.map(({ personId }) => (
        <Action
          key={personId}
          icon={<Faces ids={[personId]} persons={persons} context={context} />}
          onClick={() => setStep({ kind: 'link', childId: personId, unionId: step.unionId })}
        >
          {words.name(personId)}
        </Action>
      )),
    );
  }

  if (step.kind === 'couple') {
    const union = family.unions.get(step.unionId);
    if (!union) return confirmDialog;
    const partners = partnersOf(family, union);
    const couple = words.people(partners);
    const end = endText(union, context);
    const hasChildren = union.children.some((child) => persons.has(child.personId));
    return shell(
      couple,
      partners,
      <>
        <Action icon={<UserPlus />} onClick={() => onAddChild(partners[0]!, union.id)}>
          {m.tree_edit_couple_child()}
        </Action>
        <Action
          icon={<CalendarHeart />}
          onClick={() => setStep({ kind: 'record', unionId: union.id })}
        >
          {m.tree_edit_couple_record()}
        </Action>
        <Action
          icon={<Link2Off />}
          danger
          disabled={hasChildren}
          note={hasChildren ? m.family_unlink_spouse_blocked() : undefined}
          onClick={async () => {
            const ok = await confirm({
              title: m.family_unlink_spouse(),
              body: m.tree_edit_unlink_couple_body({ couple }),
              confirmLabel: m.family_unlink(),
              danger: true,
            });
            if (ok) edit.removeCouple(union.id);
          }}
        >
          {m.family_unlink()}
        </Action>
      </>,
      end,
    );
  }

  if (step.kind === 'record') {
    const union = family.unions.get(step.unionId);
    if (!union) return confirmDialog;
    return shell(
      parentsText(family, union.id, words),
      partnersOf(family, union),
      <CoupleRecord edit={edit} union={union} persons={persons} context={context} />,
    );
  }

  if (step.kind === 'person') {
    const { personId } = step;
    return shell(
      words.name(personId),
      [personId],
      <>
        <Action
          icon={<Link2 />}
          onClick={() => setStep({ kind: 'pick', grip: { kind: 'person', personId } })}
        >
          {m.tree_edit_person_connect()}
        </Action>
        <Action icon={<BookUser />} onClick={() => onOpenPerson(personId)}>
          {m.tree_edit_person_page()}
        </Action>
      </>,
    );
  }

  if (step.kind === 'pick') {
    const { grip } = step;
    const self = grip.kind === 'link' ? grip.childId : grip.personId;
    return shell(
      m.tree_edit_pick(),
      [self],
      <PickList edit={edit} grip={grip} persons={persons} context={context} />,
      words.people([self]),
    );
  }

  return shell(
    questionOf(step.ask, edit),
    step.ask.kind === 'which-kind' ? [step.ask.aId, step.ask.bId] : [step.ask.childId],
    <Answers ask={step.ask} edit={edit} persons={persons} context={context} />,
  );
}

/** そのカードが、だれの話か。 */
function personOf(step: Step, family: Family): string | null {
  if (step.kind === 'link') return step.childId;
  if (step.kind === 'person') return step.personId;
  if (step.kind === 'pick')
    return step.grip.kind === 'link' ? step.grip.childId : step.grip.personId;
  if (step.kind === 'ask') return step.ask.kind === 'which-kind' ? step.ask.aId : step.ask.childId;
  const union = family.unions.get(step.unionId);
  return union ? (partnersOf(family, union)[0] ?? null) : null;
}

function questionOf(ask: Ask, { words }: TreeEdit): string {
  if (ask.kind === 'which-parents')
    return `${words.people([ask.childId])} · ${m.add_other_parent_question()}`;
  if (ask.kind === 'has-parents') return m.tree_edit_ask_has({ child: words.name(ask.childId) });
  return m.tree_edit_ask_kind({ a: words.name(ask.aId), b: words.name(ask.bId) });
}

type Persons = Map<string, TreePerson>;

function Answers({
  ask,
  edit,
  persons,
  context,
}: {
  ask: Ask;
  edit: TreeEdit;
  persons: Persons;
  context: DisplayContext;
}) {
  const { words, family } = edit;
  if (ask.kind === 'which-kind')
    return ask.options.map(({ kind, next }) => {
      const label =
        kind === 'couple'
          ? m.tree_edit_kind_couple()
          : m.tree_edit_kind_child(
              kind === 'parent'
                ? { child: words.name(ask.aId), parent: words.name(ask.bId) }
                : { child: words.name(ask.bId), parent: words.name(ask.aId) },
            );
      return (
        <Action
          key={kind}
          onClick={() =>
            edit.answer(
              next.kind === 'ask' ? next.ask : null,
              next.kind === 'plan' ? next.plan : null,
            )
          }
        >
          {label}
        </Action>
      );
    });

  return ask.options.map((plan) => {
    if (plan.kind !== 'parents') return null;
    const { parentIds, unionId } = plan.to;
    const union = unionId ? family.unions.get(unionId) : undefined;
    // 「もう1人の親はだれですか？」には、相手の名前で答えてもらう。
    if (ask.kind === 'which-parents') {
      const other = parentIds.find((id) => id !== ask.personId);
      return (
        <Action
          key={planKey(plan)}
          icon={other && <Faces ids={[other]} persons={persons} context={context} />}
          note={other ? endText(union ?? {}, context) : m.tree_edit_will_one(oneOf(plan, edit))}
          onClick={() => edit.carryOut(plan)}
        >
          {other ? words.name(other) : m.add_other_parent_none()}
        </Action>
      );
    }
    return (
      <Action
        key={planKey(plan)}
        icon={<Faces ids={parentIds} persons={persons} context={context} />}
        note={
          plan.from
            ? m.tree_edit_ask_move_note({ parents: parentsText(family, plan.from, words) })
            : m.tree_edit_ask_add_note()
        }
        onClick={() => edit.carryOut(plan)}
      >
        {words.will(plan)}
      </Action>
    );
  });
}

const oneOf = (plan: Extract<Plan, { kind: 'parents' }>, { words }: TreeEdit) => ({
  child: words.name(plan.childId),
  a: words.name(plan.to.parentIds[0]!),
});

/** つなぐ先の一覧。図の遠くにいる人や、キーボードで選ぶときのため。 */
function PickList({
  edit,
  grip,
  persons,
  context,
}: {
  edit: TreeEdit;
  grip: Grip;
  persons: Persons;
  context: DisplayContext;
}) {
  const { targets, family, words } = edit;
  const [query, setQuery] = useState('');
  const all = useMemo(() => {
    const couples = [...(targets?.unions ?? [])].map((unionId) => ({
      key: unionId,
      target: { kind: 'union', unionId } as Target,
      ids: partnersOf(family, family.unions.get(unionId)!),
    }));
    const people = [...(targets?.persons ?? [])].map((personId) => ({
      key: personId,
      target: { kind: 'person', personId } as Target,
      ids: [personId],
    }));
    const readings = (id: string) => {
      const person = persons.get(id);
      return person
        ? [person.family, person.given, person.familyKana, person.givenKana, person.calledBy]
        : [];
    };
    return [...couples, ...people].map((item) => ({
      ...item,
      label: words.people(item.ids),
      search: [...item.ids.map(words.name), ...item.ids.flatMap(readings)]
        .join('')
        .replace(/\s/g, '')
        .toLowerCase(),
    }));
  }, [targets, family, words, persons]);
  const wanted = query.replace(/\s/g, '').toLowerCase();
  const found = wanted ? all.filter((item) => item.search.includes(wanted)) : all;

  return (
    <>
      <p className="px-3 pb-2 text-sm leading-relaxed text-muted">{m.tree_edit_pick_note()}</p>
      <div className="px-3 pb-1">
        <Input
          type="search"
          value={query}
          placeholder={m.tree_edit_pick_search()}
          aria-label={m.tree_edit_pick_search()}
          className="py-2.5"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <ul className="tree-edit-card__list">
        {found.slice(0, MOST_LISTED).map(({ key, target, ids, label }) => (
          <li key={key}>
            <Action
              icon={<Faces ids={ids} persons={persons} context={context} />}
              onClick={() => edit.connect(grip, target)}
            >
              {label}
            </Action>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="px-3 py-2 text-sm text-muted">{m.search_no_result()}</p>}
      {found.length > MOST_LISTED && (
        <p className="px-3 py-2 text-xs text-subtle">
          {m.tree_edit_pick_more({ count: found.length - MOST_LISTED })}
        </p>
      )}
    </>
  );
}

/** 離婚・死別や日付。人物ページの「編集」と同じ欄を使う。 */
function CoupleRecord({
  edit,
  union,
  persons,
  context,
}: {
  edit: TreeEdit;
  union: TreeUnion;
  persons: Persons;
  context: DisplayContext;
}) {
  const [first, second] = partnersOf(edit.family, union);
  const detail = useQuery({
    queryKey: ['person', first],
    queryFn: () => api.person(first!),
    enabled: !!first,
  });
  const spouse = detail.data?.spouses.find((item) => item.unionId === union.id);
  if (!spouse) return <Spinner className="m-3 size-4" />;
  return (
    <ul className="px-1 pb-1">
      <SpouseEditor
        key={`${spouse.unionId}-${spouse.version}`}
        spouse={spouse}
        partner={second ? persons.get(second) : undefined}
        partnerName={second ? edit.words.name(second) : ''}
        context={context}
        hasChildren={false}
        justSaved={false}
        onSaved={(saved) => edit.recorded(union.id, saved.auditIds)}
        onError={edit.fail}
      />
    </ul>
  );
}

function Faces({
  ids,
  persons,
  context,
}: {
  ids: (string | null | undefined)[];
  persons: Persons;
  context: DisplayContext;
}) {
  const people = ids.flatMap((id) => persons.get(id ?? '') ?? []);
  if (people.length === 0) return null;
  return (
    <span className="flex shrink-0 -space-x-2">
      {people.map((person) => (
        <PersonAvatar key={person.id} person={person} locale={context.locale} size={34} ring />
      ))}
    </span>
  );
}

/** カードの中の1行。指でも押しやすい高さ（48px）。 */
function Action({
  icon,
  note,
  danger,
  disabled,
  onClick,
  children,
}: {
  icon?: ReactNode;
  note?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`tap flex min-h-12 w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left text-[0.95rem] [word-break:auto-phrase] transition-colors hover:bg-sunken/70 disabled:hover:bg-transparent [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-muted ${
        danger ? 'text-danger [&>svg]:!text-danger' : 'text-ink'
      }`}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span
          className={`block ${disabled ? 'opacity-45' : ''}`}
          style={{ overflowWrap: 'anywhere' }}
        >
          {children}
        </span>
        {note && <span className="block text-xs leading-relaxed text-muted">{note}</span>}
      </span>
      {!danger && <ChevronRight className="!size-4 !text-subtle" aria-hidden />}
    </button>
  );
}
