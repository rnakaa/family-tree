import type { AmbiguousDate, NameVariant } from '@family-tree/shared/pure';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { SegmentedControl, Spinner, Toggle } from '@/components/ui/misc';
import { TagInput, withPending } from '@/components/ui/tag-input';
import { ApiError, api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { AmbiguousDateField } from './AmbiguousDateField';
import { scriptOptions } from './labels';
import { type PlaceOption, PlacePicker } from './PlacePicker';

type Person = PersonDetail['person'];
type ListKey = 'formerFamilyNames' | 'aliases' | 'hobbies' | 'skills' | 'languages';

interface Draft {
  familyName: string;
  givenName: string;
  familyKana: string;
  givenKana: string;
  familyRomaji: string;
  givenRomaji: string;
  calledBy: string;
  posthumousName: string;
  variants: NameVariant[];
  gender: string;
  bloodType: string;
  heightCm: string;
  handedness: string;
  birthOrder: string;
  birthDate: AmbiguousDate | null;
  birthTime: string;
  deathDate: AmbiguousDate | null;
  isLiving: boolean;
  dialect: string;
  note: string;
  lists: Record<ListKey, string[]>;
  /** 札になる前の書きかけ。 */
  pending: Record<ListKey, string>;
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
    posthumousName: person.posthumousName ?? '',
    variants: (person.nameVariants ?? []).map((variant) => ({ ...variant })),
    gender: person.gender ?? '',
    bloodType: person.bloodType ?? '',
    heightCm: person.heightCm ? String(person.heightCm) : '',
    handedness: person.handedness ?? '',
    birthOrder: person.birthOrder ? String(person.birthOrder) : '',
    birthDate: (person.birthDate as AmbiguousDate | null) ?? null,
    birthTime: person.birthTime ?? '',
    deathDate: (person.deathDate as AmbiguousDate | null) ?? null,
    isLiving: person.isLiving,
    dialect: person.dialect ?? '',
    note: person.note ?? '',
    lists: {
      formerFamilyNames: [...(person.formerFamilyNames ?? [])],
      aliases: [...(person.aliases ?? [])],
      hobbies: [...(person.hobbies ?? [])],
      skills: [...(person.skills ?? [])],
      languages: [...(person.languages ?? [])],
    },
    pending: { formerFamilyNames: '', aliases: '', hobbies: '', skills: '', languages: '' },
  };
}

/** 空文字は「未入力」として null にする。空文字で残すと項目が消えない。 */
function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** 編集画面の中の見出し付きのまとまり。上の目次から飛んでこられるよう id を持つ。 */
export function FormSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 flex flex-col gap-4">
      <div>
        <h3 className="serif text-lg text-ink">{title}</h3>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * プロフィールの編集（要件 6章・7章）。
 * 人物そのものの項目はここでまとめて保存し、家族・経歴・連絡先・墓所・質問は
 * それぞれの欄で個別に保存する（1つの巨大な保存ボタンにしないため）。
 * 登録する場所は「出身地」と、故人なら「墓地」だけにしている。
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
  const [hometown, setHometown] = useState<PlaceOption | null>(() =>
    person.birthPlaceId
      ? (data.places.find((place) => place.id === person.birthPlaceId) ?? null)
      : null,
  );

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const setList = (key: ListKey, values: string[]) =>
    setDraft((previous) => ({ ...previous, lists: { ...previous.lists, [key]: values } }));
  const setPending = (key: ListKey, value: string) =>
    setDraft((previous) => ({ ...previous, pending: { ...previous.pending, [key]: value } }));
  const list = (key: ListKey) => withPending(draft.lists[key], draft.pending[key]);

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
        formerFamilyNames: list('formerFamilyNames'),
        aliases: list('aliases'),
        posthumousName: blankToNull(draft.posthumousName),
        variants: draft.variants
          .map((variant) => ({
            script: variant.script,
            family: variant.family?.trim() || undefined,
            given: variant.given?.trim() || undefined,
          }))
          .filter((variant) => variant.family || variant.given),
        gender: blankToNull(draft.gender),
        bloodType: blankToNull(draft.bloodType),
        heightCm: draft.heightCm ? Number(draft.heightCm) : null,
        handedness: blankToNull(draft.handedness),
        birthOrder: draft.birthOrder ? Number(draft.birthOrder) : null,
        birthDate: draft.birthDate,
        birthTime: blankToNull(draft.birthTime),
        birthPlaceId: hometown?.id ?? null,
        deathDate: draft.isLiving ? null : draft.deathDate,
        isLiving: draft.isLiving,
        hobbies: list('hobbies'),
        skills: list('skills'),
        dialect: blankToNull(draft.dialect),
        languages: list('languages'),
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

  const text = (key: keyof Draft, label: string, hint?: string, placeholder?: string) => (
    <Field label={label} hint={hint}>
      {(id) => (
        <Input
          id={id}
          value={draft[key] as string}
          placeholder={placeholder}
          onChange={(event) => set(key, event.target.value as Draft[typeof key])}
        />
      )}
    </Field>
  );

  const tags = (key: ListKey, label: string, placeholder?: string) => (
    <Field label={label} hint={m.field_list_hint()}>
      {(id) => (
        <TagInput
          id={id}
          label={label}
          values={draft.lists[key]}
          onChange={(values) => setList(key, values)}
          pending={draft.pending[key]}
          onPendingChange={(value) => setPending(key, value)}
          placeholder={placeholder}
        />
      )}
    </Field>
  );

  return (
    <form
      className="flex flex-col gap-10"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <FormSection id="edit-names" title={m.edit_section_names()}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('familyName', m.field_family_name())}
          {text('givenName', m.field_given_name())}
          {text('familyKana', `${m.field_kana()}（${m.field_family_name()}）`)}
          {text('givenKana', `${m.field_kana()}（${m.field_given_name()}）`)}
          {text('familyRomaji', `${m.field_romaji()}（${m.field_family_name()}）`)}
          {text('givenRomaji', `${m.field_romaji()}（${m.field_given_name()}）`)}
        </div>
        {text('calledBy', m.field_called_by(), undefined, m.field_called_by_placeholder())}
        {tags('formerFamilyNames', m.field_former_family())}
        {tags('aliases', m.field_aliases())}
        {text('posthumousName', m.field_posthumous())}

        <VariantsEditor
          variants={draft.variants}
          onChange={(variants) => set('variants', variants)}
        />
      </FormSection>

      <FormSection id="edit-basic" title={m.edit_section_basic()}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={m.field_gender()}>
            {(id) => (
              <>
                <Input
                  id={id}
                  list={`${id}-genders`}
                  value={draft.gender}
                  onChange={(event) => set('gender', event.target.value)}
                />
                <datalist id={`${id}-genders`}>
                  <option value={m.gender_male()} />
                  <option value={m.gender_female()} />
                </datalist>
              </>
            )}
          </Field>
          <Field label={m.field_blood_type()}>
            {(id) => (
              <Select
                id={id}
                value={draft.bloodType}
                onChange={(event) => set('bloodType', event.target.value)}
              >
                <option value="">{m.place_none()}</option>
                {['A', 'B', 'O', 'AB'].map((type) => (
                  <option key={type} value={type}>
                    {m.blood_type_value({ type })}
                  </option>
                ))}
              </Select>
            )}
          </Field>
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
          <Field label={m.field_birth_order()} hint={m.field_birth_order_hint()}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                className="tabular"
                value={draft.birthOrder}
                onChange={(event) => set('birthOrder', event.target.value)}
              />
            )}
          </Field>
        </div>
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
      </FormSection>

      <FormSection id="edit-life" title={m.edit_section_life()}>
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
              className="tabular w-40"
              value={draft.birthTime}
              onChange={(event) => set('birthTime', event.target.value)}
            />
          )}
        </Field>
        <PlacePicker
          label={m.field_hometown()}
          hint={m.field_hometown_hint()}
          value={hometown}
          known={data.places}
          onChange={setHometown}
        />

        <div className="rounded-[16px] border border-line bg-raised px-4 py-2">
          <Toggle
            label={m.field_is_living()}
            checked={draft.isLiving}
            onCheckedChange={(checked) => {
              set('isLiving', checked);
              if (checked) set('deathDate', null);
            }}
          />
        </div>

        {!draft.isLiving && (
          <AmbiguousDateField
            label={m.field_death()}
            value={draft.deathDate}
            onChange={(value) => set('deathDate', value)}
          />
        )}
      </FormSection>

      <FormSection id="edit-likes" title={m.edit_section_likes()}>
        {tags('hobbies', m.field_hobbies())}
        {tags('skills', m.field_skills())}
        {text('dialect', m.field_dialect())}
        {tags('languages', m.field_languages())}
        <Field label={m.field_note()} error={error}>
          {(id) => (
            <Textarea
              id={id}
              value={draft.note}
              onChange={(event) => set('note', event.target.value)}
            />
          )}
        </Field>
      </FormSection>

      <div className="sticky bottom-0 z-10 -mx-5 flex items-center justify-between gap-2 border-t border-line bg-surface/90 px-5 py-3 backdrop-blur">
        <p className="text-xs text-subtle">{m.edit_save_note()}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {m.cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? <Spinner className="size-4" /> : m.save()}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** 他言語での表記（要件 7章「他言語での表記（複数可）」）。表示言語に合う表記が優先して使われる。 */
function VariantsEditor({
  variants,
  onChange,
}: {
  variants: NameVariant[];
  onChange: (variants: NameVariant[]) => void;
}) {
  const update = (index: number, patch: Partial<NameVariant>) =>
    onChange(variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)));

  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="text-sm font-medium text-muted">{m.field_variants()}</p>
        <p className="text-xs leading-relaxed text-subtle">{m.field_variants_hint()}</p>
      </div>
      {variants.map((variant, index) => (
        <div
          // 並びは入れ替えないので、位置で見分けてよい。
          // biome-ignore lint/suspicious/noArrayIndexKey: 行の順番は変わらない
          key={index}
          className="grid grid-cols-[7.5rem_1fr_1fr_auto] items-center gap-2 max-sm:grid-cols-[1fr_auto] max-sm:rounded-[14px] max-sm:border max-sm:border-line max-sm:p-2"
        >
          <select
            aria-label={m.field_variant_script()}
            value={variant.script}
            onChange={(event) => update(index, { script: event.target.value })}
            className="min-h-11 rounded-button border border-line bg-surface px-2.5 text-sm text-ink"
          >
            {scriptOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label()}
              </option>
            ))}
          </select>
          <Input
            aria-label={m.field_given_name()}
            placeholder={m.field_given_name()}
            value={variant.given ?? ''}
            onChange={(event) => update(index, { given: event.target.value })}
            className="max-sm:col-span-2 max-sm:row-start-2"
          />
          <Input
            aria-label={m.field_family_name()}
            placeholder={m.field_family_name()}
            value={variant.family ?? ''}
            onChange={(event) => update(index, { family: event.target.value })}
            className="max-sm:col-span-2 max-sm:row-start-3"
          />
          <Button
            type="button"
            variant="quiet"
            size="icon-sm"
            aria-label={m.delete()}
            onClick={() => onChange(variants.filter((_, i) => i !== index))}
            className="max-sm:col-start-2 max-sm:row-start-1"
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange([...variants, { script: 'en', given: '', family: '' }])}
      >
        <Plus className="size-4" aria-hidden />
        {m.field_variant_add()}
      </Button>
    </div>
  );
}
