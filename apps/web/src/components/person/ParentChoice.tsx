import type { TreePayload, TreePerson, UnionEndReason } from '@family-tree/shared/pure';
import { UserRoundX } from 'lucide-react';
import { type ReactNode, useId, useMemo } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { type Couples, couplesOf } from '@/lib/couples';
import { type DisplayContext, listOf, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { endReasonLabel } from './labels';

/** 「もう1人の親は、ほかの人・わからない」を選んだときの値。 */
export const NO_PARTNER = 'none';

/** その人の相手と、片親だけで登録済みの子。名前も、その言語の書き方でそろえる。 */
export function useCouples(
  payload: TreePayload | undefined,
  personId: string | null,
  context: DisplayContext,
): Couples {
  return useMemo(() => {
    const persons = new Map((payload?.persons ?? []).map((person) => [person.id, person]));
    return couplesOf(payload, personId, (id) => {
      const person = persons.get(id);
      return person ? nameOf(person, context) || m.unnamed() : '';
    });
  }, [payload, personId, context]);
}

/**
 * 子の、もう1人の親を決める組。相手が1人なら、その人に決めておく。
 * 2人以上いるときは、選ぶまで null（黙って1人目の子にしない）。
 */
export const otherParentOf = (couples: Couples['couples'], chosen: string | null) =>
  chosen ?? (couples.length === 0 ? NO_PARTNER : couples.length === 1 ? couples[0]!.unionId : null);

interface Choice {
  value: string;
  label: string;
  note?: string;
  picture?: ReactNode;
}

/** 顔と名前を並べて、1つを選ぶ。中身はラジオボタン。 */
function Choices({
  question,
  options,
  value,
  onChange,
  missing,
  className,
  children,
}: {
  question: string;
  options: Choice[];
  value: string | null;
  onChange: (value: string) => void;
  /** 選ばずに進もうとしたときの言葉。 */
  missing?: string | null;
  className?: string;
  children?: ReactNode;
}) {
  const name = useId();
  return (
    <fieldset className={cn('min-w-0', className)} aria-describedby={`${name}-missing`}>
      <legend className="mb-2 text-[0.95rem] font-medium text-ink">{question}</legend>
      {children}
      <div
        className={cn(
          'overflow-hidden rounded-[16px] border bg-raised',
          missing ? 'border-danger' : 'border-line',
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'tap flex min-h-13 cursor-pointer items-center gap-3 border-b border-hairline px-3 py-2 transition-colors last:border-0 dark:border-line',
              'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)]',
              value === option.value ? 'bg-accent-soft' : 'hover:bg-sunken/70',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="size-[1.125rem] shrink-0 accent-[var(--color-accent)]"
            />
            {option.picture}
            <span className="min-w-0 flex-1">
              <span className="serif block text-ink" style={{ overflowWrap: 'anywhere' }}>
                {option.label}
              </span>
              {option.note && (
                <span className="block text-xs leading-relaxed text-muted">{option.note}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      <p id={`${name}-missing`} role="alert" className="mt-1.5 text-sm text-danger empty:hidden">
        {missing}
      </p>
    </fieldset>
  );
}

const personsById = (payload: TreePayload | undefined) =>
  new Map((payload?.persons ?? []).map((person) => [person.id, person]));

const face = (person: TreePerson | undefined, context: DisplayContext, ring = false) =>
  person && (
    <PersonAvatar key={person.id} person={person} locale={context.locale} size={36} ring={ring} />
  );

/** 「もう1人の親はだれですか？」 */
export function OtherParentChoice({
  couples,
  payload,
  context,
  value,
  onChange,
  missing,
  className,
}: {
  couples: Couples['couples'];
  payload: TreePayload | undefined;
  context: DisplayContext;
  value: string | null;
  onChange: (unionId: string) => void;
  missing?: boolean;
  className?: string;
}) {
  const persons = useMemo(() => personsById(payload), [payload]);
  return (
    <Choices
      className={className}
      question={m.add_other_parent_question()}
      value={value}
      onChange={onChange}
      missing={missing ? m.add_other_parent_missing() : null}
      options={[
        ...couples.map((couple) => ({
          value: couple.unionId,
          label: couple.partner,
          note: couple.endReason
            ? endReasonLabel[couple.endReason as UnionEndReason]?.()
            : undefined,
          picture: face(persons.get(couple.partnerId), context),
        })),
        {
          value: NO_PARTNER,
          label: m.add_other_parent_none(),
          note: m.add_other_parent_none_note(),
          picture: (
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-muted">
              <UserRoundX className="size-4" aria-hidden />
            </span>
          ),
        },
      ]}
    />
  );
}

/** 先に片親だけで登録してあった子について、「この人が、もう1人の親ですか？」とたずねる。 */
export function JoinChildrenChoice({
  single,
  payload,
  context,
  value,
  onChange,
  missing,
  className,
}: {
  single: NonNullable<Couples['single']>;
  payload: TreePayload | undefined;
  context: DisplayContext;
  value: boolean | null;
  onChange: (join: boolean) => void;
  missing?: boolean;
  className?: string;
}) {
  const persons = useMemo(() => personsById(payload), [payload]);
  return (
    <Choices
      className={className}
      question={m.add_join_question({ names: listOf(single.children, context.locale) })}
      value={value === null ? null : value ? 'yes' : 'no'}
      onChange={(next) => onChange(next === 'yes')}
      missing={missing ? m.add_join_missing() : null}
      options={[
        { value: 'yes', label: m.yes(), note: m.add_join_yes_note() },
        { value: 'no', label: m.no(), note: m.add_join_no_note() },
      ]}
    >
      <div className="mb-2.5 flex -space-x-2" aria-hidden>
        {single.childIds.slice(0, 6).map((id) => face(persons.get(id), context, true))}
      </div>
    </Choices>
  );
}
