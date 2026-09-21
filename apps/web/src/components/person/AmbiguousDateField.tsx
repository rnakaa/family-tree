import type { AmbiguousDate, DateQualifier } from '@family-tree/shared/pure';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import * as m from '@/paraglide/messages.js';

const qualifiers: { value: DateQualifier; label: () => string }[] = [
  { value: 'exact', label: m.date_exact },
  { value: 'about', label: m.date_about },
  { value: 'before', label: m.date_before },
  { value: 'after', label: m.date_after },
];

/**
 * 曖昧な日付の入力（要件 7章）。
 * 古い世代は正確な日付が分からないことが多いので、年だけ・「頃」だけでも保存できる。
 */
export function AmbiguousDateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: AmbiguousDate | null;
  onChange: (value: AmbiguousDate | null) => void;
}) {
  const id = useId();

  const update = (patch: Partial<AmbiguousDate>) => {
    const year = patch.year ?? value?.year;
    if (!year) {
      onChange(null);
      return;
    }
    onChange({
      year,
      month: 'month' in patch ? patch.month : value?.month,
      day: 'day' in patch ? patch.day : value?.day,
      qualifier: patch.qualifier ?? value?.qualifier ?? 'exact',
      calendar: 'gregorian',
    });
  };

  const number = (raw: string): number | undefined => {
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-sm font-medium text-muted">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={3000}
          placeholder={m.date_year()}
          aria-label={m.date_year()}
          className="tabular w-24"
          value={value?.year ?? ''}
          onChange={(event) => update({ year: number(event.target.value) })}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={12}
          placeholder={m.date_month()}
          aria-label={m.date_month()}
          className="tabular w-20"
          disabled={!value?.year}
          value={value?.month ?? ''}
          onChange={(event) => update({ month: number(event.target.value), day: undefined })}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={31}
          placeholder={m.date_day()}
          aria-label={m.date_day()}
          className="tabular w-20"
          disabled={!value?.month}
          value={value?.day ?? ''}
          onChange={(event) => update({ day: number(event.target.value) })}
        />
        {value && (
          <Button type="button" variant="quiet" size="sm" onClick={() => onChange(null)}>
            {m.date_clear()}
          </Button>
        )}
      </div>

      {value && (
        <div
          className="mt-1 flex flex-wrap gap-1"
          role="radiogroup"
          aria-label={m.date_qualifier()}
        >
          {qualifiers.map((option) => (
            <label
              key={option.value}
              className={`relative flex min-h-8 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors ${
                (value.qualifier ?? 'exact') === option.value
                  ? 'border-accent bg-accent-soft text-ink'
                  : 'border-line text-muted hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name={`${id}-qualifier`}
                value={option.value}
                checked={(value.qualifier ?? 'exact') === option.value}
                onChange={() => update({ qualifier: option.value })}
                className="absolute inset-0 cursor-pointer appearance-none opacity-0"
              />
              {option.label()}
            </label>
          ))}
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted">{m.date_unknown_ok()}</p>
    </fieldset>
  );
}
