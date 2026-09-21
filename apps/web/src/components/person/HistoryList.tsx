import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { relativeTime } from '@/lib/display';
import * as m from '@/paraglide/messages.js';

/** 変更のあった項目を、画面の言葉で並べる。 */
const fieldLabels: Record<string, () => string> = {
  familyName: m.field_family_name,
  givenName: m.field_given_name,
  familyKana: m.field_kana,
  givenKana: m.field_kana,
  familyRomaji: m.field_romaji,
  givenRomaji: m.field_romaji,
  calledBy: m.field_called_by,
  gender: m.field_gender,
  birthDate: m.field_birth,
  deathDate: m.field_death,
  isLiving: m.field_is_living,
  note: m.field_note,
};

const ignored = new Set([
  'version',
  'updatedAt',
  'createdAt',
  'searchText',
  'birthSort',
  'deathSort',
]);

function changedFields(before: unknown, after: unknown): string[] {
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return [];
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  const labels = new Set<string>();
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (ignored.has(key)) continue;
    if (JSON.stringify(a[key]) === JSON.stringify(b[key])) continue;
    labels.add(fieldLabels[key]?.() ?? key);
  }
  return [...labels];
}

function actionLabel(action: string): string {
  switch (action) {
    case 'create':
      return m.history_created();
    case 'delete':
      return m.history_deleted();
    case 'restore':
      return m.history_restored();
    case 'revert':
      return m.history_reverted_action();
    default:
      return m.history_updated();
  }
}

/**
 * 誰がいつ何を変えたか（要件 5章・6章）。
 * 変更前の値が残っているものは、ここから元に戻せる。
 */
export function HistoryList({
  personId,
  context,
  canRevert,
}: {
  personId: string;
  context: DisplayContext;
  canRevert: boolean;
}) {
  const queryClient = useQueryClient();
  const history = useQuery({
    queryKey: ['audit', personId],
    queryFn: () => api.audit('person', personId),
  });

  const revert = useMutation({
    mutationFn: (id: string) => api.revertAudit(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['audit', personId] }),
        queryClient.invalidateQueries({ queryKey: ['person', personId] }),
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
      ]);
    },
  });

  if (history.isLoading) return <Spinner className="size-4" />;
  if (history.isError) return <EmptyNote>{m.error_generic()}</EmptyNote>;
  if (!history.data || history.data.length === 0) return <EmptyNote>{m.history_empty()}</EmptyNote>;

  return (
    <ul className="flex flex-col gap-3">
      {history.data.map((entry) => {
        const fields = changedFields(entry.before, entry.after);
        const who = entry.userName ?? m.history_unknown_user();
        return (
          <li
            key={entry.id}
            className="flex items-start justify-between gap-3 border-t border-line/60 pt-3 first:border-0 first:pt-0"
          >
            <div className="min-w-0">
              <p className="text-sm text-ink">
                {m.history_by({ name: who })} {actionLabel(entry.action)}
                {entry.revertedAt && (
                  <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-muted">
                    {m.history_undone()}
                  </span>
                )}
              </p>
              {fields.length > 0 && (
                <p className="text-xs leading-relaxed text-muted">
                  {m.history_fields({ fields: fields.join('、') })}
                </p>
              )}
              <time dateTime={entry.createdAt} className="text-xs text-muted">
                {relativeTime(entry.createdAt, context.locale)}
              </time>
            </div>
            {canRevert &&
              entry.action === 'update' &&
              !entry.revertedAt &&
              entry.before != null && (
                <Button
                  variant="quiet"
                  size="sm"
                  disabled={revert.isPending}
                  onClick={() => revert.mutate(entry.id)}
                >
                  <Undo2 className="size-4" aria-hidden />
                  {m.settings_history_revert()}
                </Button>
              )}
          </li>
        );
      })}
    </ul>
  );
}
