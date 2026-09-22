import type { ContactKind, Visibility } from '@family-tree/shared/pure';
import { contactKinds, detectContactKind, visibilities } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';

const kindLabels: Record<ContactKind, string> = {
  phone: '電話',
  email: 'メール',
  address: '住所',
  line: 'LINE',
  instagram: 'Instagram',
  x: 'X',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  website: 'Web',
  other: '—',
};

const visibilityLabel: Record<Visibility, () => string> = {
  family: m.visibility_family,
  editors: m.visibility_editors,
  private: m.visibility_private,
};

interface Draft {
  id: string | null;
  kind: ContactKind;
  value: string;
  label: string;
  visibility: Visibility;
}

const blank: Draft = { id: null, kind: 'phone', value: '', label: '', visibility: 'family' };

/** 連絡先とSNS（要件 7章）。項目ごとに見せる範囲を選べる。 */
export function ContactsEditor({ data, personId }: { data: PersonDetail; personId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['person', personId] });

  const save = useMutation({
    mutationFn: async (value: Draft) => {
      const payload = {
        kind: value.kind,
        value: value.value.trim(),
        label: value.label.trim() || null,
        visibility: value.visibility,
      };
      if (value.id) await api.updateContact(value.id, payload);
      else await api.createContact(personId, payload);
    },
    onSuccess: async () => {
      setDraft(null);
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteContact(id),
    onSuccess: refresh,
  });

  return (
    <div className="flex flex-col gap-3">
      {data.contacts.length === 0 && !draft && <EmptyNote>{m.fact_empty()}</EmptyNote>}

      <ul className="flex flex-col gap-1">
        {data.contacts.map((contact) => (
          <li
            key={contact.id}
            className="flex items-start justify-between gap-2 rounded-[--radius-button] border border-line px-3 py-2"
          >
            <button
              type="button"
              onClick={() =>
                setDraft({
                  id: contact.id,
                  kind: contact.kind as ContactKind,
                  value: contact.value,
                  label: contact.label ?? '',
                  visibility: contact.visibility as Visibility,
                })
              }
              className="min-w-0 flex-1 text-left"
            >
              <span className="block break-all text-[0.95rem] text-ink">{contact.value}</span>
              <span className="block text-xs text-muted">
                {kindLabels[contact.kind as ContactKind] ?? contact.kind} ·{' '}
                {visibilityLabel[contact.visibility as Visibility]?.() ?? contact.visibility}
              </span>
            </button>
            <button
              type="button"
              aria-label={m.delete()}
              onClick={() => remove.mutate(contact.id)}
              disabled={remove.isPending}
              className="-m-1 p-1 text-muted hover:text-red-700"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      {draft ? (
        <form
          className="flex flex-col gap-3 rounded-[--radius-card] border border-accent/40 bg-accent-soft/40 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.value.trim()) save.mutate(draft);
          }}
        >
          <Field label={m.contact_value()}>
            {(id) => (
              <Input
                id={id}
                autoFocus
                value={draft.value}
                onChange={(event) => {
                  const value = event.target.value;
                  // URLを貼ったらサービスを当てる（要件 7章「SNS」）。
                  const kind =
                    value.includes('.') || value.includes('://')
                      ? detectContactKind(value)
                      : draft.kind;
                  setDraft({ ...draft, value, kind });
                }}
              />
            )}
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={m.contact_kind()}>
              {(id) => (
                <select
                  id={id}
                  value={draft.kind}
                  onChange={(event) =>
                    setDraft({ ...draft, kind: event.target.value as ContactKind })
                  }
                  className="w-full rounded-[--radius-button] border border-line bg-surface px-3 py-3 text-[1rem] text-ink"
                >
                  {contactKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {kindLabels[kind]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={m.contact_visibility()}>
              {(id) => (
                <select
                  id={id}
                  value={draft.visibility}
                  onChange={(event) =>
                    setDraft({ ...draft, visibility: event.target.value as Visibility })
                  }
                  className="w-full rounded-[--radius-button] border border-line bg-surface px-3 py-3 text-[1rem] text-ink"
                >
                  {visibilities.map((visibility) => (
                    <option key={visibility} value={visibility}>
                      {visibilityLabel[visibility]()}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              {m.cancel()}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!draft.value.trim() || save.isPending}
            >
              {save.isPending ? <Spinner className="size-4" /> : m.save()}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setDraft(blank)}>
          <Plus className="size-4" aria-hidden />
          {m.contact_add()}
        </Button>
      )}
    </div>
  );
}
