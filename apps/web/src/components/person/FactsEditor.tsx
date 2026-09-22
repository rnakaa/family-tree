import type { AmbiguousDate, FactKind } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';
import { type PlaceOption, PlacePicker } from './PlacePicker';

export const factKindLabel: Record<FactKind, () => string> = {
  education: m.fact_kind_education,
  occupation: m.fact_kind_occupation,
  residence: m.fact_kind_residence,
  certification: m.fact_kind_certification,
  milestone: m.fact_kind_milestone,
  other: m.fact_kind_other,
};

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
  place: PlaceOption | null;
  from: AmbiguousDate | null;
  to: AmbiguousDate | null;
}

function toDraft(fact: Fact, places: PersonDetail['places']): Draft {
  const place = fact.placeId
    ? (places.find((candidate) => candidate.id === fact.placeId) ?? null)
    : null;
  return {
    id: fact.id,
    kind: (fact.kind as FactKind) ?? 'other',
    title: fact.title,
    detail: fact.detail ?? '',
    place,
    from: (fact.fromDate as AmbiguousDate | null) ?? null,
    to: (fact.toDate as AmbiguousDate | null) ?? null,
  };
}

const blank = (kind: FactKind): Draft => ({
  id: null,
  kind,
  title: '',
  detail: '',
  place: null,
  from: null,
  to: null,
});

/**
 * 経歴の編集（要件 7章「学歴・職歴・住まい・資格」）。
 * 「できごと」を選べば、結婚記念日や受賞など日付のあることは何でも残せる。
 */
export function FactsEditor({ data, personId }: { data: PersonDetail; personId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
      queryClient.invalidateQueries({ queryKey: ['place-map'] }),
    ]);

  const save = useMutation({
    mutationFn: async (value: Draft) => {
      const payload = {
        kind: value.kind,
        title: value.title.trim(),
        detail: value.detail.trim() || null,
        placeId: value.place?.id ?? null,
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

  const placeName = (id: string | null) =>
    id ? (data.places.find((place) => place.id === id)?.name ?? null) : null;

  return (
    <div className="flex flex-col gap-4">
      {data.facts.length === 0 && !draft && <EmptyNote>{m.fact_empty()}</EmptyNote>}

      {kindOrder.map((kind) => {
        const facts = data.facts.filter((fact) => fact.kind === kind);
        if (facts.length === 0) return null;
        return (
          <section key={kind}>
            <h4 className="mb-1.5 text-sm text-muted">{factKindLabel[kind]()}</h4>
            <ul className="flex flex-col gap-1">
              {facts.map((fact) => (
                <li
                  key={fact.id}
                  className="flex items-start justify-between gap-2 rounded-[--radius-button] border border-line px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => setDraft(toDraft(fact, data.places))}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block text-[0.95rem] text-ink">{fact.title}</span>
                    <span className="year block text-xs text-muted">
                      {[
                        fact.fromDate?.year,
                        fact.toDate?.year && fact.toDate.year !== fact.fromDate?.year
                          ? fact.toDate.year
                          : null,
                      ]
                        .filter(Boolean)
                        .join('–')}
                      {placeName(fact.placeId) ? ` · ${placeName(fact.placeId)}` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={m.delete()}
                    onClick={() => remove.mutate(fact.id)}
                    disabled={remove.isPending}
                    className="-m-1 p-1 text-muted hover:text-red-700"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {draft ? (
        <form
          className="flex flex-col gap-3 rounded-[--radius-card] border border-accent/40 bg-accent-soft/40 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.title.trim()) save.mutate(draft);
          }}
        >
          <Field label={m.fact_kind()}>
            {(id) => (
              <select
                id={id}
                value={draft.kind}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value as FactKind })}
                className="w-full rounded-[--radius-button] border border-line bg-surface px-3 py-3 text-[1rem] text-ink"
              >
                {kindOrder.map((kind) => (
                  <option key={kind} value={kind}>
                    {factKindLabel[kind]()}
                  </option>
                ))}
              </select>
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

          <PlacePicker
            label={m.place_label()}
            value={draft.place}
            known={data.places}
            onChange={(place) => setDraft({ ...draft, place })}
          />

          <AmbiguousDateField
            label={m.fact_from()}
            value={draft.from}
            onChange={(from) => setDraft({ ...draft, from })}
          />
          <AmbiguousDateField
            label={m.fact_to()}
            value={draft.to}
            onChange={(to) => setDraft({ ...draft, to })}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              {m.cancel()}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!draft.title.trim() || save.isPending}
            >
              {save.isPending ? <Spinner className="size-4" /> : m.save()}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDraft(blank('milestone'))}
        >
          <Plus className="size-4" aria-hidden />
          {m.fact_add()}
        </Button>
      )}
    </div>
  );
}
