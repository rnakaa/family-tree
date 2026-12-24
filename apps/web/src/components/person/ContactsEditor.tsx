import type { ContactKind, Visibility } from '@family-tree/shared/pure';
import { contactKinds, detectContactKind, visibilities } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { Badge, Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { contactKindLabel, visibilityLabel } from './labels';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

interface Draft {
  id: string | null;
  kind: ContactKind;
  value: string;
  label: string;
  visibility: Visibility;
}

const blank: Draft = { id: null, kind: 'phone', value: '', label: '', visibility: 'family' };

/**
 * 新しく足せる種類。登録する住所は出身地と墓地だけにしたので、「住所」は選べない。
 * 以前に書いた住所は一覧に残り、直したり消したりはできる。
 */
const selectableKinds = contactKinds.filter((kind) => kind !== 'address');

/** 連絡先とSNS（要件 7章）。項目ごとに見せる範囲を選べる。 */
export function ContactsEditor({ data, personId }: { data: PersonDetail; personId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  useUnsaved(
    'contacts',
    !!draft &&
      draft.value.trim() !==
        (data.contacts.find((contact) => contact.id === draft.id)?.value ?? ''),
  );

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

  const kindsFor = (current: ContactKind) =>
    current === 'address' ? [...selectableKinds, 'address' as const] : selectableKinds;

  return (
    <div className="flex flex-col gap-3">
      {data.contacts.length === 0 && !draft && <EmptyNote>{m.fact_empty()}</EmptyNote>}

      {data.contacts.length > 0 && (
        <ul className="overflow-hidden rounded-[16px] border border-line bg-surface">
          {data.contacts.map((contact) => (
            <li
              key={contact.id}
              className="flex items-center gap-2 border-b border-hairline px-3 py-2.5 last:border-0 dark:border-line"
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
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {contact.label ||
                    contactKindLabel[contact.kind as ContactKind]?.() ||
                    contact.kind}
                  <Badge tone="outline">
                    {visibilityLabel[contact.visibility as Visibility]?.() ?? contact.visibility}
                  </Badge>
                </span>
              </button>
              <Pencil className="size-3.5 shrink-0 text-subtle" aria-hidden />
              <Button
                type="button"
                variant="quiet"
                size="icon-sm"
                aria-label={m.delete()}
                onClick={() => remove.mutate(contact.id)}
                disabled={remove.isPending}
                className="hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <form
          className="flex animate-pop-in flex-col gap-3 rounded-card border border-accent/30 bg-accent-soft p-4"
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
                <Select
                  id={id}
                  value={draft.kind}
                  onChange={(event) =>
                    setDraft({ ...draft, kind: event.target.value as ContactKind })
                  }
                >
                  {kindsFor(draft.kind).map((kind) => (
                    <option key={kind} value={kind}>
                      {contactKindLabel[kind]()}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={m.contact_visibility()}>
              {(id) => (
                <Select
                  id={id}
                  value={draft.visibility}
                  onChange={(event) =>
                    setDraft({ ...draft, visibility: event.target.value as Visibility })
                  }
                >
                  {visibilities.map((visibility) => (
                    <option key={visibility} value={visibility}>
                      {visibilityLabel[visibility]()}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <Field label={m.contact_label()} hint={m.contact_label_hint()}>
            {(id) => (
              <Input
                id={id}
                value={draft.label}
                maxLength={60}
                onChange={(event) => setDraft({ ...draft, label: event.target.value })}
              />
            )}
          </Field>

          <SaveError cause={save.error} />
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setDraft(blank)}
        >
          <Plus className="size-4" aria-hidden />
          {m.contact_add()}
        </Button>
      )}
      <SaveError cause={remove.error} />
    </div>
  );
}
