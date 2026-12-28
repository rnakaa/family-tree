import type {
  AmbiguousDate,
  ChildRelation,
  TreePayload,
  UnionEndReason,
  UnionType,
} from '@family-tree/shared/pure';
import { Baby, ChevronRight, HeartHandshake, Minus, Plus, UserPlus, Users } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Badge } from '@/components/ui/misc';
import type { PersonDetail } from '@/lib/api';
import { type DisplayContext, formatDate, lifeSpan, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { childRelationLabel, endReasonLabel, parentRelationLabel, unionTypeLabel } from './labels';

export type RelativeKind = 'parent' | 'spouse' | 'child' | 'sibling';

/** 家族を足す。子なら、どの相手との子か（null は、ほかの人との子。省くと、あとでたずねる）。 */
export type AddRelative = (kind: RelativeKind, unionId?: string | null) => void;

export interface ChildGroup {
  /** 相手との組。相手を書いていない子のまとまりは null。 */
  unionId: string | null;
  partnerId: string | null;
  children: PersonDetail['children'];
}

/**
 * 子を、相手ごとに分ける。相手が2人以上いるか、相手のほかに連れ子などがいるときだけ。
 * 分けなくてよい（だれとの子か、迷わない）ときは null。
 */
export function childGroups(data: Pick<PersonDetail, 'spouses' | 'children'>): ChildGroup[] | null {
  const partnered = data.spouses.filter((spouse) => !!spouse.personId);
  const groups: ChildGroup[] = partnered.map((spouse) => ({
    unionId: spouse.unionId,
    partnerId: spouse.personId,
    children: data.children.filter((child) => child.unionId === spouse.unionId),
  }));
  const known = new Set(partnered.map((spouse) => spouse.unionId));
  const others = data.children.filter((child) => !known.has(child.unionId));
  if (others.length > 0) groups.push({ unionId: null, partnerId: null, children: others });
  return groups.length > 1 ? groups : null;
}

/** 婚姻の説明（「婚姻 1970年 — 離婚 1990年頃」）。 */
export function unionSummary(
  spouse: PersonDetail['spouses'][number],
  context: DisplayContext,
): string {
  const parts: string[] = [];
  const type = unionTypeLabel[spouse.type as UnionType]?.();
  const start = spouse.startDate ? formatDate(spouse.startDate as AmbiguousDate, context) : '';
  if (spouse.type !== 'unknown' || start) parts.push([type, start].filter(Boolean).join(' '));
  if (spouse.endReason) {
    const end = spouse.endDate ? formatDate(spouse.endDate as AmbiguousDate, context) : '';
    parts.push(
      [endReasonLabel[spouse.endReason as UnionEndReason]?.(), end].filter(Boolean).join(' '),
    );
  }
  return parts.join(' — ');
}

/** 親・配偶者・子・兄弟姉妹を足すボタン。 */
export function AddRelativeButtons({ onAddRelative }: { onAddRelative: AddRelative }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          ['parent', m.add_parent()],
          ['spouse', m.add_spouse()],
          ['child', m.add_child()],
          ['sibling', m.add_sibling()],
        ] as const
      ).map(([kind, label]) => (
        <button
          key={kind}
          type="button"
          onClick={() => onAddRelative(kind)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] border border-dashed border-line px-2 text-sm text-ink transition-colors hover:border-accent hover:bg-accent-soft"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** 家族タブ。顔を並べ、たたくとその人へ移る。 */
export function FamilyView({
  data,
  payload,
  context,
  canEdit,
  onSelectPerson,
  onAddRelative,
  justAddedId,
  parentsSide,
  onToggleParents,
}: {
  data: PersonDetail;
  payload: TreePayload;
  context: DisplayContext;
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onAddRelative: AddRelative;
  /** いま足した人。どこに入ったか分かるよう、少しのあいだ印を付ける。 */
  justAddedId?: string | null;
  /** 家系図で、この人の親側が開いているか、畳んであるか。どちらでもなければ（畳めないなど）null。 */
  parentsSide?: 'open' | 'folded' | null;
  onToggleParents?: () => void;
}) {
  const personById = useMemo(
    () => new Map(payload.persons.map((person) => [person.id, person])),
    [payload],
  );

  const siblings = useMemo(() => {
    const out = new Map<string, ChildRelation>();
    for (const union of payload.unions) {
      // 親が書かれていない組や、親が2人とも消された組でも、きょうだいはきょうだい。
      if (!union.children.some((child) => child.personId === data.person.id)) continue;
      for (const child of union.children)
        if (child.personId !== data.person.id && personById.has(child.personId))
          out.set(child.personId, child.relation);
    }
    return [...out.keys()].sort(
      (a, b) =>
        (personById.get(a)?.birthSort ?? 99999999) - (personById.get(b)?.birthSort ?? 99999999),
    );
  }, [data, payload, personById]);

  const row = (personId: string, badge?: ReactNode, secondary?: string) => {
    const person = personById.get(personId);
    return (
      <li key={personId}>
        <button
          type="button"
          onClick={() => onSelectPerson(personId)}
          className={cn(
            'tap group flex w-full items-center gap-3 rounded-[14px] px-2 py-1.5 text-left transition-colors duration-500 hover:bg-sunken/70',
            personId === justAddedId && 'bg-accent-soft',
          )}
        >
          {person ? (
            <PersonAvatar person={person} locale={context.locale} size={40} />
          ) : (
            <span className="size-10 rounded-full bg-sunken" />
          )}
          <span className="min-w-0 flex-1">
            <span className="serif block truncate text-[0.975rem] text-ink">
              {person ? nameOf(person, context) || m.unnamed() : m.unnamed()}
            </span>
            <span className="year block truncate text-xs text-subtle">
              {secondary ??
                (person ? lifeSpan(person.birthYear, person.deathYear, person.isLiving) : '')}
            </span>
          </span>
          {personId === justAddedId && (
            <span role="status" className="text-xs text-accent-strong dark:text-accent">
              {m.history_created()}
            </span>
          )}
          {badge}
          <ChevronRight
            className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </button>
      </li>
    );
  };

  const heading = (title: string, icon: ReactNode, count: number) => (
    <h3 className="mb-1.5 flex items-center gap-2 px-2 text-xs font-medium text-muted [&_svg]:size-3.5 [&_svg]:shrink-0">
      {icon}
      {title}
      <span className="year text-subtle">{count}</span>
    </h3>
  );
  const group = (title: string, icon: ReactNode, items: ReactNode[]) =>
    items.length === 0 ? null : (
      <section key={title}>
        {heading(title, icon, items.length)}
        <ul className="flex flex-col">{items}</ul>
      </section>
    );

  const relationBadge = (relation: string, labels: Record<ChildRelation, () => string>) =>
    relation !== 'biological' ? (
      <Badge tone="outline">{labels[relation as ChildRelation]?.() ?? relation}</Badge>
    ) : undefined;

  const childRow = (child: PersonDetail['children'][number]) =>
    row(child.personId, relationBadge(child.relation, childRelationLabel));
  const nameFor = (id: string) => {
    const person = personById.get(id);
    return person ? nameOf(person, context) || m.unnamed() : m.unnamed();
  };
  const groups = childGroups(data);

  const empty =
    data.parents.length === 0 &&
    data.spouses.length === 0 &&
    data.children.length === 0 &&
    siblings.length === 0;

  return (
    <div className="flex flex-col gap-5">
      {empty && <p className="px-2 text-sm text-muted">{m.family_empty()}</p>}
      {group(
        m.profile_parents(),
        <Users />,
        data.parents.map((parent) =>
          row(parent.personId, relationBadge(parent.relation, parentRelationLabel)),
        ),
      )}
      {parentsSide && onToggleParents && (
        <button
          type="button"
          onClick={onToggleParents}
          className="-mt-3 ml-2 flex min-h-9 items-center gap-1.5 self-start rounded-full border border-line px-3 text-xs text-muted transition-colors hover:border-accent/50 hover:text-ink"
        >
          {parentsSide === 'open' ? (
            <Minus className="size-3.5" aria-hidden />
          ) : (
            <Plus className="size-3.5" aria-hidden />
          )}
          {parentsSide === 'open' ? m.tree_hide_parents() : m.tree_show_parents()}
        </button>
      )}
      {group(
        m.profile_spouse(),
        <HeartHandshake />,
        data.spouses
          .filter((spouse) => !!spouse.personId)
          .map((spouse) =>
            row(spouse.personId!, undefined, unionSummary(spouse, context) || undefined),
          ),
      )}
      {group(
        m.profile_siblings(),
        <Users />,
        siblings.map((id) => row(id)),
      )}
      {groups
        ? groups.map(({ unionId, partnerId, children }) => {
            const title = partnerId
              ? m.family_children_with({ name: nameFor(partnerId) })
              : m.family_children_other();
            return (
              <section key={unionId ?? 'other'} aria-label={title}>
                {heading(title, <Baby />, children.length)}
                <ul className="flex flex-col">{children.map(childRow)}</ul>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onAddRelative('child', unionId)}
                    aria-label={`${title} · ${m.add_child()}`}
                    className="ml-2 mt-0.5 flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3.5 text-[0.8125rem] text-muted transition-colors hover:border-accent/50 hover:text-ink"
                  >
                    <Plus className="size-3.5" aria-hidden />
                    {partnerId ? m.family_add_child_here() : m.family_add_child_other()}
                  </button>
                )}
              </section>
            );
          })
        : group(m.profile_children(), <Baby />, data.children.map(childRow))}

      {canEdit && (
        <section>
          <h3 className="mb-2 flex items-center gap-2 px-2 text-xs font-medium text-muted">
            <UserPlus className="size-3.5" aria-hidden />
            {m.family_add_title()}
          </h3>
          <AddRelativeButtons onAddRelative={onAddRelative} />
        </section>
      )}
    </div>
  );
}
