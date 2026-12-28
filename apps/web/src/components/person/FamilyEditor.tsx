import type {
  AmbiguousDate,
  ChildRelation,
  TreePayload,
  UnionEndReason,
  UnionType,
} from '@family-tree/shared/pure';
import { childRelations, unionEndReasons, unionTypes } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Link2Off, Undo2 } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Select } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import { type DisplayContext, nameOf, withNote } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';
import { type AddRelative, AddRelativeButtons, childGroups } from './FamilyView';
import { childRelationLabel, endReasonLabel, parentRelationLabel, unionTypeLabel } from './labels';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

type Spouse = PersonDetail['spouses'][number];

/**
 * 家族関係の編集（要件 7章「家族関係」、6章「関係の種類」）。
 * 婚姻の日・終わり方、実子か養子か、生まれた順を、あとから直せるようにする。
 */
export function FamilyEditor({
  data,
  payload,
  context,
  onAddRelative,
}: {
  data: PersonDetail;
  payload: TreePayload;
  context: DisplayContext;
  onAddRelative: AddRelative;
}) {
  const queryClient = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const [error, setError] = useState<unknown>(null);
  /** 外したばかりのつながり。すぐに戻せるように覚えておく。 */
  const [undo, setUndo] = useState<string | null>(null);
  const [savedUnion, setSavedUnion] = useState<string | null>(null);
  const personId = data.person.id;

  const personById = useMemo(
    () => new Map(payload.persons.map((person) => [person.id, person])),
    [payload],
  );
  const nameFor = (id: string | null | undefined) => {
    const person = id ? personById.get(id) : undefined;
    return person ? nameOf(person, context) || m.unnamed() : m.unnamed();
  };

  const refresh = async (others: (string | null | undefined)[] = []) => {
    setError(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      queryClient.invalidateQueries({ queryKey: ['tree'] }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
      queryClient.invalidateQueries({ queryKey: ['audit', personId] }),
      ...others
        .filter((id): id is string => !!id)
        .map((id) => queryClient.invalidateQueries({ queryKey: ['person', id] })),
    ]);
  };
  const onError = (cause: unknown) => {
    setError(cause);
    // ほかの人が先に直していたら、新しい内容にしておく。
    void queryClient.invalidateQueries({ queryKey: ['person', personId] });
  };

  const relation = useMutation({
    mutationFn: (input: { unionId: string; childId: string; relation: ChildRelation }) =>
      api.updateChildRelation(input.unionId, input.childId, input.relation),
    onSuccess: (_, input) => refresh([input.childId]),
    onError,
  });

  const unlink = useMutation({
    mutationFn: (input: { unionId: string; childId: string }) =>
      api.removeChild(input.unionId, input.childId),
    onSuccess: async (result, input) => {
      await refresh([input.childId]);
      setUndo(result.auditId);
    },
    onError,
  });

  const restore = useMutation({
    mutationFn: (auditId: string) => api.revertAudit(auditId),
    onSuccess: async () => {
      setUndo(null);
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['person'] });
    },
    onError,
  });

  const reorder = useMutation({
    mutationFn: (input: { unionId: string; childIds: string[] }) =>
      api.reorderChildren(input.unionId, input.childIds),
    onSuccess: () => refresh(),
    onError,
  });

  const removeUnion = useMutation({
    mutationFn: (spouse: Spouse) => api.deleteUnion(spouse.unionId),
    onSuccess: async (result, spouse) => {
      await refresh([spouse.personId]);
      setUndo(result.auditId);
    },
    onError,
  });

  // 親は「どの夫婦の子か」ごとにまとめる。
  const parentUnions = useMemo(() => {
    const groups = new Map<string, { unionId: string; parentIds: string[]; relation: string }>();
    for (const parent of data.parents) {
      const group = groups.get(parent.unionId);
      if (group) group.parentIds.push(parent.personId);
      else
        groups.set(parent.unionId, {
          unionId: parent.unionId,
          parentIds: [parent.personId],
          relation: parent.relation,
        });
    }
    return [...groups.values()];
  }, [data.parents]);

  const childrenByUnion = useMemo(() => {
    const groups = new Map<string, PersonDetail['children']>();
    for (const child of [...data.children].sort((a, b) => a.position - b.position)) {
      const list = groups.get(child.unionId);
      if (list) list.push(child);
      else groups.set(child.unionId, [child]);
    }
    return groups;
  }, [data.children]);

  const spouseOf = (unionId: string) => data.spouses.find((spouse) => spouse.unionId === unionId);

  const busy =
    relation.isPending ||
    unlink.isPending ||
    reorder.isPending ||
    removeUnion.isPending ||
    restore.isPending;

  return (
    <div className="flex flex-col gap-6">
      <Group title={m.profile_parents()} empty={parentUnions.length === 0}>
        {parentUnions.map((union) => (
          <li key={union.unionId} className="rounded-[16px] border border-line bg-surface p-3">
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2">
                {union.parentIds.map((id) => {
                  const person = personById.get(id);
                  return person ? (
                    <PersonAvatar key={id} person={person} locale={context.locale} size={32} ring />
                  ) : null;
                })}
              </div>
              <p className="serif min-w-0 flex-1 truncate text-[0.95rem] text-ink">
                {union.parentIds.map(nameFor).join(context.locale === 'ja' ? ' ・ ' : ' & ')}
              </p>
              <UnlinkButton
                label={m.family_unlink_parent()}
                disabled={busy}
                onClick={async () => {
                  const ok = await confirm({
                    title: m.family_unlink_parent_confirm(),
                    body: m.family_unlink_note(),
                    confirmLabel: m.family_unlink(),
                    danger: true,
                  });
                  if (ok) unlink.mutate({ unionId: union.unionId, childId: personId });
                }}
              />
            </div>
            <div className="mt-3">
              <Field label={m.family_relation_to_parents()}>
                {(id) => (
                  <Select
                    id={id}
                    value={union.relation}
                    disabled={busy}
                    onChange={(event) =>
                      relation.mutate({
                        unionId: union.unionId,
                        childId: personId,
                        relation: event.target.value as ChildRelation,
                      })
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
          </li>
        ))}
      </Group>

      <Group title={m.profile_spouse()} empty={data.spouses.length === 0}>
        {data.spouses.map((spouse) => (
          <SpouseEditor
            key={`${spouse.unionId}-${spouse.version}`}
            spouse={spouse}
            partner={spouse.personId ? personById.get(spouse.personId) : undefined}
            partnerName={nameFor(spouse.personId)}
            context={context}
            hasChildren={(childrenByUnion.get(spouse.unionId)?.length ?? 0) > 0}
            justSaved={savedUnion === spouse.unionId}
            onSaved={async () => {
              await refresh([spouse.personId]);
              setSavedUnion(spouse.unionId);
              window.setTimeout(() => setSavedUnion(null), 2500);
            }}
            onError={onError}
            onRemove={async () => {
              const ok = await confirm({
                title: m.family_unlink_spouse_confirm({ name: nameFor(spouse.personId) }),
                body: m.family_unlink_note(),
                confirmLabel: m.family_unlink(),
                danger: true,
              });
              if (ok) removeUnion.mutate(spouse);
            }}
          />
        ))}
      </Group>

      <Group title={m.profile_children()} empty={data.children.length === 0}>
        <li className="text-xs leading-relaxed text-subtle">{m.family_order_hint()}</li>
        {[...childrenByUnion.entries()].map(([unionId, children]) => {
          const spouse = spouseOf(unionId);
          return (
            <li key={unionId} className="rounded-[16px] border border-line bg-surface p-2">
              {childGroups(data) && (
                <p className="px-2 pb-1 pt-1 text-xs text-muted">
                  {spouse?.personId
                    ? m.family_children_with({ name: nameFor(spouse.personId) })
                    : m.family_children_other()}
                </p>
              )}
              <ol className="flex flex-col">
                {children.map((child, index) => {
                  const person = personById.get(child.personId);
                  const ids = children.map((candidate) => candidate.personId);
                  const move = (delta: number) => {
                    const next = [...ids];
                    const [moved] = next.splice(index, 1);
                    next.splice(index + delta, 0, moved!);
                    reorder.mutate({ unionId, childIds: next });
                  };
                  return (
                    <li
                      key={child.personId}
                      className="border-b border-hairline px-2 py-2.5 last:border-0 dark:border-line"
                    >
                      <div className="flex items-center gap-2">
                        <span className="year w-5 text-center text-xs text-subtle">
                          {index + 1}
                        </span>
                        {person && (
                          <PersonAvatar person={person} locale={context.locale} size={32} />
                        )}
                        <span className="serif min-w-0 flex-1 truncate text-[0.95rem] text-ink">
                          {nameFor(child.personId)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 pl-7">
                        <select
                          aria-label={m.family_child_relation({ name: nameFor(child.personId) })}
                          value={child.relation}
                          disabled={busy}
                          onChange={(event) =>
                            relation.mutate({
                              unionId,
                              childId: child.personId,
                              relation: event.target.value as ChildRelation,
                            })
                          }
                          className="min-h-11 min-w-0 rounded-[12px] border border-line bg-surface px-2.5 text-sm text-ink"
                        >
                          {childRelations.map((value) => (
                            <option key={value} value={value}>
                              {childRelationLabel[value]()}
                            </option>
                          ))}
                        </select>
                        <div className="flex">
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            aria-label={m.family_move_up()}
                            disabled={busy || index === 0}
                            onClick={() => move(-1)}
                          >
                            <ArrowUp className="size-4" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            aria-label={m.family_move_down()}
                            disabled={busy || index === children.length - 1}
                            onClick={() => move(1)}
                          >
                            <ArrowDown className="size-4" aria-hidden />
                          </Button>
                          <UnlinkButton
                            label={m.family_unlink_child()}
                            disabled={busy}
                            onClick={async () => {
                              const ok = await confirm({
                                title: m.family_unlink_child_confirm({
                                  name: nameFor(child.personId),
                                }),
                                body: m.family_unlink_note(),
                                confirmLabel: m.family_unlink(),
                                danger: true,
                              });
                              if (ok) unlink.mutate({ unionId, childId: child.personId });
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </Group>

      <section>
        <h4 className="mb-2 text-sm font-medium text-ink">{m.family_add_title()}</h4>
        <AddRelativeButtons onAddRelative={onAddRelative} />
      </section>

      {(undo || !!error || busy) && (
        <div className="sticky bottom-3 z-10 flex flex-col gap-2">
          {busy && <Spinner className="size-4 self-center" />}
          {!!error && (
            <div className="rounded-[14px] bg-surface shadow-float">
              <SaveError cause={error} />
            </div>
          )}
          {undo && (
            <div
              role="status"
              className="flex animate-pop-in items-center justify-between gap-3 rounded-[14px] border border-line bg-surface py-1.5 pl-4 pr-1.5 text-sm text-ink shadow-float"
            >
              {m.family_unlinked()}
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => restore.mutate(undo)}
              >
                <Undo2 className="size-4" aria-hidden />
                {m.person_restore()}
              </Button>
            </div>
          )}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

function Group({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-sm font-medium text-ink">{title}</h4>
      {empty ? (
        <p className="text-sm text-muted">{m.fact_empty()}</p>
      ) : (
        <ul className="flex flex-col gap-2">{children}</ul>
      )}
    </section>
  );
}

function UnlinkButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="quiet"
      size="icon"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="hover:text-danger"
    >
      <Link2Off className="size-4" aria-hidden />
    </Button>
  );
}

/** 1組の夫婦の記録（種類・婚姻の日・終わり方）。家系図の編集モードでも使う。 */
export function SpouseEditor({
  spouse,
  partner,
  partnerName,
  context,
  hasChildren,
  justSaved,
  onSaved,
  onError,
  onRemove,
}: {
  spouse: Spouse;
  partner: Parameters<typeof PersonAvatar>[0]['person'] | undefined;
  partnerName: string;
  context: DisplayContext;
  hasChildren: boolean;
  justSaved: boolean;
  onSaved: (saved: { auditIds: string[] }) => Promise<void>;
  onError: (cause: unknown) => void;
  /** なければ、外すボタンを出さない。 */
  onRemove?: () => void;
}) {
  const [type, setType] = useState<UnionType>((spouse.type as UnionType) ?? 'marriage');
  const [start, setStart] = useState<AmbiguousDate | null>(
    (spouse.startDate as AmbiguousDate | null) ?? null,
  );
  const [endReason, setEndReason] = useState<UnionEndReason | ''>(
    (spouse.endReason as UnionEndReason | null) ?? '',
  );
  const [end, setEnd] = useState<AmbiguousDate | null>(
    (spouse.endDate as AmbiguousDate | null) ?? null,
  );
  const values = JSON.stringify([type, start, endReason, endReason ? end : null]);
  const [opened] = useState(values);
  const dirty = values !== opened;
  useUnsaved(`union-${spouse.unionId}`, dirty);

  const save = useMutation({
    mutationFn: () =>
      api.updateUnion(spouse.unionId, {
        version: spouse.version,
        type,
        startDate: start,
        endReason: endReason || null,
        endDate: endReason ? end : null,
      }),
    onSuccess: onSaved,
    onError,
  });

  return (
    <li className="rounded-[16px] border border-line bg-surface p-3">
      <form
        className="flex flex-col gap-3"
        aria-label={m.family_union_of({ name: partnerName })}
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <div className="flex items-center gap-2">
          {partner && <PersonAvatar person={partner} locale={context.locale} size={32} />}
          <p className="serif min-w-0 flex-1 truncate text-[0.95rem] text-ink">{partnerName}</p>
          {!hasChildren && onRemove && (
            <UnlinkButton label={m.family_unlink_spouse()} onClick={onRemove} />
          )}
        </div>

        <Field label={m.family_union_type()}>
          {(id) => (
            <Select
              id={id}
              value={type}
              onChange={(event) => setType(event.target.value as UnionType)}
            >
              {unionTypes.map((value) => (
                <option key={value} value={value}>
                  {unionTypeLabel[value]()}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <AmbiguousDateField
          label={m.family_union_start()}
          value={start}
          onChange={setStart}
          compact
        />

        <Field label={m.family_union_end()}>
          {(id) => (
            <Select
              id={id}
              value={endReason}
              onChange={(event) => setEndReason(event.target.value as UnionEndReason | '')}
            >
              <option value="">{m.family_union_ongoing()}</option>
              {unionEndReasons.map((value) => (
                <option key={value} value={value}>
                  {endReasonLabel[value]()}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {endReason && (
          <AmbiguousDateField
            label={m.family_union_end_date()}
            value={end}
            onChange={setEnd}
            compact
          />
        )}

        <div className="flex items-center justify-end gap-3">
          <span role="status" className="text-sm text-accent-strong dark:text-accent">
            {dirty ? m.edit_unsaved_mark() : justSaved ? m.edit_saved_quietly() : ''}
          </span>
          <Button
            type="submit"
            variant={dirty ? 'primary' : 'outline'}
            disabled={!dirty || save.isPending}
          >
            {save.isPending ? <Spinner className="size-4" /> : m.save()}
          </Button>
        </div>
        {hasChildren && (
          <p className="text-xs leading-relaxed text-subtle">{m.family_unlink_spouse_blocked()}</p>
        )}
      </form>
    </li>
  );
}
