import type { AmbiguousDate, FactKind } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import { type DisplayContext, formatDate } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';
import { factKindLabel } from './labels';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

const kindOrder: FactKind[] = [
  'education',
  'occupation',
  'residence',
  'certification',
  'milestone',
  'other',
];

type Fact = PersonDetail['facts'][number];

interface Draft {
  id: string | null;
  kind: FactKind;
  title: string;
  detail: string;
  from: AmbiguousDate | null;
  to: AmbiguousDate | null;
}

function toDraft(fact: Fact): Draft {
  return {
    id: fact.id,
    kind: (fact.kind as FactKind) ?? 'other',
    title: fact.title,
    detail: fact.detail ?? '',
    from: (fact.fromDate as AmbiguousDate | null) ?? null,
    to: (fact.toDate as AmbiguousDate | null) ?? null,
  };
}

const blank = (kind: FactKind): Draft => ({
  id: null,
  kind,
  title: '',
  detail: '',
  from: null,
  to: null,
});

/**
 * 経歴の編集（要件 7章「学歴・職歴・住まい・資格」）。
 * 「できごと」を選べば、結婚記念日や受賞など日付のあることは何でも残せる。
 * 場所として登録するのは出身地と墓地だけなので、ここでは地名を文字で書いてもらう。
 */
export function FactsEditor({
  data,
  personId,
  context,
}: {
  data: PersonDetail;
  personId: string;
  context: DisplayContext;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [opened, setOpened] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  useUnsaved('facts', draft !== null && JSON.stringify(draft) !== opened);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
      queryClient.invalidateQueries({ queryKey: ['place-map'] }),
    ]);

  const save = useMutation({
    mutationFn: async (value: Draft) => {
      // 以前に登録した場所（placeId）は送らずにそのまま残す。
      const payload = {
        kind: value.kind,
        title: value.title.trim(),
        detail: value.detail.trim() || null,
        from: value.from,
        to: value.to,
      };
      if (value.id) await api.updateFact(value.id, payload);
      else await api.createFact(personId, payload);
    },
    onSuccess: async () => {
      setDraft(null);
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteFact(id),
    onSuccess: refresh,
  });

  const setDraft = (next: Draft | null) => setDraftState(next);
  /** 新しい書きかけを開く。いま書いているものがあれば、消してよいかたずねる。 */
  const open = async (next: Draft) => {
    if (draft && JSON.stringify(draft) !== opened) {
      const ok = await confirm({
        title: m.edit_unsaved_title(),
        body: m.edit_unsaved_body(),
        confirmLabel: m.edit_unsaved_discard(),
        cancelLabel: m.edit_unsaved_back(),
        danger: true,
      });
      if (!ok) return;
    }
    save.reset();
    setOpened(JSON.stringify(next));
    setDraft(next);
  };

  const period = (fact: Fact) =>
    [
      fact.fromDate ? formatDate(fact.fromDate as AmbiguousDate, context) : null,
      fact.toDate ? formatDate(fact.toDate as AmbiguousDate, context) : null,
    ]
      .filter(Boolean)
      .join(' – ');

  return (
    <div className="flex flex-col gap-4">
      {data.facts.length === 0 && !draft && <EmptyNote>{m.fact_empty()}</EmptyNote>}

      {kindOrder.map((kind) => {
        const facts = data.facts.filter((fact) => fact.kind === kind);
        if (facts.length === 0) return null;
        return (
          <section key={kind}>
            <h4 className="mb-1.5 text-xs font-medium text-muted">{factKindLabel[kind]()}</h4>
            <ul className="overflow-hidden rounded-[16px] border border-line bg-surface">
              {facts.map((fact) => (
                <li
                  key={fact.id}
                  className="group flex items-center gap-2 border-b border-hairline px-3 py-2.5 last:border-0 dark:border-line"
                >
                  <button
                    type="button"
                    onClick={() => open(toDraft(fact))}
                    className="tap flex min-w-0 flex-1 flex-col justify-center text-left"
                  >
                    <span className="block text-[0.95rem] text-ink">{fact.title}</span>
                    {(period(fact) || fact.detail) && (
                      <span className="year block truncate text-xs text-muted">
                        {[period(fact), fact.detail].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </button>
                  <Pencil className="size-3.5 shrink-0 text-subtle" aria-hidden />
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon"
                    aria-label={m.delete()}
                    onClick={async () => {
                      const ok = await confirm({
                        title: m.fact_delete_confirm({ title: fact.title }),
                        confirmLabel: m.delete(),
                        danger: true,
                      });
                      if (ok) remove.mutate(fact.id);
                    }}
                    disabled={remove.isPending}
                    className="hover:text-danger"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {draft ? (
        <form
          className="flex animate-pop-in flex-col gap-3 rounded-card border border-accent/30 bg-accent-soft p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.title.trim()) save.mutate(draft);
          }}
        >
          <Field label={m.fact_kind()}>
            {(id) => (
              <Select
                id={id}
                value={draft.kind}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value as FactKind })}
              >
                {kindOrder.map((kind) => (
                  <option key={kind} value={kind}>
                    {factKindLabel[kind]()}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {draft.kind === 'milestone' && (
            <p className="text-xs text-muted">{m.fact_milestone_hint()}</p>
          )}

          <Field label={m.fact_title()}>
            {(id) => (
              <Input
                id={id}
                autoFocus
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            )}
          </Field>

          <Field label={m.fact_detail()}>
            {(id) => (
              <Textarea
                id={id}
                rows={2}
                value={draft.detail}
                onChange={(event) => setDraft({ ...draft, detail: event.target.value })}
              />
            )}
          </Field>

          <AmbiguousDateField
            label={m.fact_from()}
            value={draft.from}
            onChange={(from) => setDraft({ ...draft, from })}
            compact
          />
          <AmbiguousDateField
            label={m.fact_to()}
            value={draft.to}
            onChange={(to) => setDraft({ ...draft, to })}
            compact
          />

          <SaveError cause={save.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
              {m.cancel()}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!draft.title.trim() || save.isPending}
            >
              {save.isPending ? <Spinner className="size-4" /> : m.save()}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" onClick={() => open(blank('milestone'))}>
          <Plus className="size-4" aria-hidden />
          {m.fact_add()}
        </Button>
      )}
      <SaveError cause={remove.error} />
      {confirmDialog}
    </div>
  );
}
