import type { AmbiguousDate } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { SegmentedControl, Spinner, Toggle } from '@/components/ui/misc';
import { ApiError, api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';
import { type PlaceOption, PlacePicker } from './PlacePicker';

type Person = PersonDetail['person'];

interface Draft {
  familyName: string;
  givenName: string;
  familyKana: string;
  givenKana: string;
  familyRomaji: string;
  givenRomaji: string;
  calledBy: string;
  formerFamilyNames: string;
  aliases: string;
  posthumousName: string;
  gender: string;
  bloodType: string;
  heightCm: string;
  handedness: string;
  birthDate: AmbiguousDate | null;
  birthTime: string;
  deathDate: AmbiguousDate | null;
  isLiving: boolean;
  buddhistSect: string;
  hobbies: string;
  skills: string;
  dialect: string;
  languages: string;
  note: string;
}

/** 配列の項目は、読点・改行で区切った1つの欄にまとめて書いてもらう。 */
function listToText(values: string[] | undefined): string {
  return (values ?? []).join('、');
}

function textToList(value: string): string[] {
  return value
    .split(/[、,\n]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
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
    formerFamilyNames: listToText(person.formerFamilyNames),
    aliases: listToText(person.aliases),
    posthumousName: person.posthumousName ?? '',
    gender: person.gender ?? '',
    bloodType: (person.bloodType as string | null) ?? '',
    heightCm: person.heightCm ? String(person.heightCm) : '',
    handedness: (person.handedness as string | null) ?? '',
    birthDate: (person.birthDate as AmbiguousDate | null) ?? null,
    birthTime: (person.birthTime as string | null) ?? '',
    deathDate: (person.deathDate as AmbiguousDate | null) ?? null,
    isLiving: person.isLiving,
    buddhistSect: (person.buddhistSect as string | null) ?? '',
    hobbies: listToText(person.hobbies),
    skills: listToText(person.skills),
    dialect: person.dialect ?? '',
    languages: listToText(person.languages),
    note: person.note ?? '',
  };
}

/** 空文字は「未入力」として null にする。空文字で残すと項目が消えない。 */
function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * プロフィールの編集（要件 6章・7章）。
 * 人物そのものの項目はここでまとめて保存し、経歴・連絡先・墓所・質問は
 * それぞれの欄で個別に保存する（1つの巨大な保存ボタンにしないため）。
 */
export function PersonEditForm({
  data,
  onDone,
  onCancel,
}: {
  data: PersonDetail;
  onDone: () => void;
  onCancel: () => void;
}) {
  const person = data.person;
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => toDraft(person));
  const [error, setError] = useState<string | null>(null);
  const findPlace = (id: unknown): PlaceOption | null =>
    typeof id === 'string' ? (data.places.find((place) => place.id === id) ?? null) : null;
  const [birthPlace, setBirthPlace] = useState<PlaceOption | null>(() =>
    findPlace(person.birthPlaceId),
  );
  const [deathPlace, setDeathPlace] = useState<PlaceOption | null>(() =>
    findPlace(person.deathPlaceId),
  );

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
        formerFamilyNames: textToList(draft.formerFamilyNames),
        aliases: textToList(draft.aliases),
        posthumousName: blankToNull(draft.posthumousName),
        gender: blankToNull(draft.gender),
        bloodType: blankToNull(draft.bloodType),
        heightCm: draft.heightCm ? Number(draft.heightCm) : null,
        handedness: blankToNull(draft.handedness),
        birthDate: draft.birthDate,
        birthTime: blankToNull(draft.birthTime),
        birthPlaceId: birthPlace?.id ?? null,
        deathDate: draft.deathDate,
        deathPlaceId: deathPlace?.id ?? null,
        isLiving: draft.isLiving,
        buddhistSect: blankToNull(draft.buddhistSect),
        hobbies: textToList(draft.hobbies),
        skills: textToList(draft.skills),
        dialect: blankToNull(draft.dialect),
        languages: textToList(draft.languages),
        note: blankToNull(draft.note),
      } as never),
    onSuccess: async () => {
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['person', person.id] }),
        queryClient.invalidateQueries({ queryKey: ['audit', person.id] }),
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
        queryClient.invalidateQueries({ queryKey: ['timeline'] }),
        queryClient.invalidateQueries({ queryKey: ['place-map'] }),
      ]);
      onDone();
    },
    onError: (cause) => {
      if (cause instanceof ApiError && cause.status === 409) setError(m.error_conflict());
      else if (cause instanceof ApiError) setError(cause.message);
      else setError(m.error_generic());
    },
  });

  const text = (key: keyof Draft, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => (
        <Input
          id={id}
          value={draft[key] as string}
          onChange={(event) => set(key, event.target.value as Draft[typeof key])}
        />
      )}
    </Field>
  );

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-medium text-muted">{m.edit_section_names()}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('familyName', m.field_family_name())}
          {text('givenName', m.field_given_name())}
          {text('familyKana', `${m.field_kana()}（${m.field_family_name()}）`)}
          {text('givenKana', `${m.field_kana()}（${m.field_given_name()}）`)}
          {text('familyRomaji', `${m.field_romaji()}（${m.field_family_name()}）`)}
          {text('givenRomaji', `${m.field_romaji()}（${m.field_given_name()}）`)}
        </div>
        {text('calledBy', m.field_called_by())}
        {text('formerFamilyNames', m.field_former_family(), m.field_list_hint())}
        {text('aliases', m.field_aliases(), m.field_list_hint())}
        {text('posthumousName', m.field_posthumous())}
      </section>

      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-medium text-muted">{m.edit_section_basic()}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('gender', m.field_gender())}
          {text('bloodType', m.field_blood_type())}
          <Field label={m.field_height()}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                min={30}
                max={280}
                className="tabular"
                value={draft.heightCm}
                onChange={(event) => set('heightCm', event.target.value)}
              />
            )}
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-muted">{m.field_handedness()}</span>
            <SegmentedControl
              label={m.field_handedness()}
              value={draft.handedness || 'none'}
              onChange={(value) => set('handedness', value === 'none' ? '' : value)}
              options={[
                { value: 'none', label: m.place_none() },
                { value: 'right', label: m.hand_right() },
                { value: 'left', label: m.hand_left() },
                { value: 'both', label: m.hand_both() },
              ]}
            />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-medium text-muted">{m.edit_section_life()}</h3>
        <AmbiguousDateField
          label={m.field_birth()}
          value={draft.birthDate}
          onChange={(value) => set('birthDate', value)}
        />
        <Field label={m.field_birth_time()} hint={m.field_birth_time_hint()}>
          {(id) => (
            <Input
              id={id}
              type="time"
              className="tabular w-36"
              value={draft.birthTime}
              onChange={(event) => set('birthTime', event.target.value)}
            />
          )}
        </Field>
        <PlacePicker
          label={m.field_birth_place()}
          value={birthPlace}
          known={data.places}
          onChange={setBirthPlace}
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
          <>
            <AmbiguousDateField
              label={m.field_death()}
              value={draft.deathDate}
              onChange={(value) => set('deathDate', value)}
            />
            <PlacePicker
              label={m.field_death_place()}
              value={deathPlace}
              known={data.places}
              onChange={setDeathPlace}
            />
            {text('buddhistSect', m.field_sect())}
          </>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-medium text-muted">{m.edit_section_likes()}</h3>
        {text('hobbies', m.field_hobbies(), m.field_list_hint())}
        {text('skills', m.field_skills(), m.field_list_hint())}
        {text('dialect', m.field_dialect())}
        {text('languages', m.field_languages(), m.field_list_hint())}
        <Field label={m.field_note()} error={error}>
          {(id) => (
            <Textarea
              id={id}
              value={draft.note}
              onChange={(event) => set('note', event.target.value)}
            />
          )}
        </Field>
      </section>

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
