import type { AmbiguousDate } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner, Toggle } from '@/components/ui/misc';
import { ApiError, api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';

type Person = PersonDetail['person'];

interface Draft {
  familyName: string;
  givenName: string;
  familyKana: string;
  givenKana: string;
  familyRomaji: string;
  givenRomaji: string;
  calledBy: string;
  gender: string;
  birthDate: AmbiguousDate | null;
  deathDate: AmbiguousDate | null;
  isLiving: boolean;
  note: string;
}

function toDraft(person: Person): Draft {
  return {
    familyName: person.familyName ?? '',
    givenName: person.givenName ?? '',
    familyKana: person.familyKana ?? '',
    givenKana: person.givenKana ?? '',
    familyRomaji: person.familyRomaji ?? '',
    givenRomaji: person.givenRomaji ?? '',
    calledBy: person.calledBy ?? '',
    gender: person.gender ?? '',
    birthDate: (person.birthDate as AmbiguousDate | null) ?? null,
    deathDate: (person.deathDate as AmbiguousDate | null) ?? null,
    isLiving: person.isLiving,
    note: person.note ?? '',
  };
}

/** 空文字は「未入力」として null にする。空文字のまま保存すると項目が残ってしまう。 */
function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * プロフィールの編集（要件 6章）。
 * 保存のたびに version を送り、他の人が先に直していたら 409 で止まる。
 * 変更は audit_log に前後の差分が残るので、履歴から元に戻せる。
 */
export function PersonEditForm({
  person,
  onDone,
  onCancel,
}: {
  person: Person;
  onDone: () => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => toDraft(person));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));

  const save = useMutation({
    mutationFn: () =>
      api.updatePerson(person.id, {
        version: person.version,
        family: blankToNull(draft.familyName),
        given: blankToNull(draft.givenName),
        familyKana: blankToNull(draft.familyKana),
        givenKana: blankToNull(draft.givenKana),
        familyRomaji: blankToNull(draft.familyRomaji),
        givenRomaji: blankToNull(draft.givenRomaji),
        calledBy: blankToNull(draft.calledBy),
        gender: blankToNull(draft.gender),
        birthDate: draft.birthDate,
        deathDate: draft.deathDate,
        isLiving: draft.isLiving,
        note: blankToNull(draft.note),
      } as never),
    onSuccess: async () => {
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['person', person.id] }),
        queryClient.invalidateQueries({ queryKey: ['audit', person.id] }),
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
      ]);
      onDone();
    },
    onError: (cause) => {
      if (cause instanceof ApiError && cause.status === 409) setError(m.error_conflict());
      else if (cause instanceof ApiError) setError(cause.message);
      else setError(m.error_generic());
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={m.field_family_name()}>
          {(id) => (
            <Input
              id={id}
              value={draft.familyName}
              onChange={(event) => set('familyName', event.target.value)}
            />
          )}
        </Field>
        <Field label={m.field_given_name()}>
          {(id) => (
            <Input
              id={id}
              value={draft.givenName}
              onChange={(event) => set('givenName', event.target.value)}
            />
          )}
        </Field>
        <Field label={`${m.field_kana()}（${m.field_family_name()}）`}>
          {(id) => (
            <Input
              id={id}
              value={draft.familyKana}
              onChange={(event) => set('familyKana', event.target.value)}
            />
          )}
        </Field>
        <Field label={`${m.field_kana()}（${m.field_given_name()}）`}>
          {(id) => (
            <Input
              id={id}
              value={draft.givenKana}
              onChange={(event) => set('givenKana', event.target.value)}
            />
          )}
        </Field>
        <Field label={`${m.field_romaji()}（${m.field_family_name()}）`}>
          {(id) => (
            <Input
              id={id}
              value={draft.familyRomaji}
              onChange={(event) => set('familyRomaji', event.target.value)}
            />
          )}
        </Field>
        <Field label={`${m.field_romaji()}（${m.field_given_name()}）`}>
          {(id) => (
            <Input
              id={id}
              value={draft.givenRomaji}
              onChange={(event) => set('givenRomaji', event.target.value)}
            />
          )}
        </Field>
      </div>

      <Field label={m.field_called_by()}>
        {(id) => (
          <Input
            id={id}
            value={draft.calledBy}
            onChange={(event) => set('calledBy', event.target.value)}
          />
        )}
      </Field>

      <Field label={m.field_gender()}>
        {(id) => (
          <Input
            id={id}
            value={draft.gender}
            onChange={(event) => set('gender', event.target.value)}
          />
        )}
      </Field>

      <AmbiguousDateField
        label={m.field_birth()}
        value={draft.birthDate}
        onChange={(value) => set('birthDate', value)}
      />

      <Toggle
        label={m.field_is_living()}
        checked={draft.isLiving}
        onCheckedChange={(checked) => {
          set('isLiving', checked);
          if (checked) set('deathDate', null);
        }}
      />

      {!draft.isLiving && (
        <AmbiguousDateField
          label={m.field_death()}
          value={draft.deathDate}
          onChange={(value) => set('deathDate', value)}
        />
      )}

      <Field label={m.field_note()} error={error}>
        {(id) => (
          <Textarea
            id={id}
            value={draft.note}
            onChange={(event) => set('note', event.target.value)}
          />
        )}
      </Field>

      <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {m.cancel()}
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <Spinner className="size-4" /> : m.save()}
        </Button>
      </div>
    </form>
  );
}
