import type { AmbiguousDate, DateQualifier } from '@family-tree/shared/pure';
import { X } from 'lucide-react';
import { useId } from 'react';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/utils';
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
  compact = false,
}: {
  label: string;
  value: AmbiguousDate | null;
  onChange: (value: AmbiguousDate | null) => void;
  /** 案内の一文を省く（同じ画面に日付欄がいくつも並ぶとき）。 */
  compact?: boolean;
}) {
  const id = useId();

  const update = (patch: Partial<AmbiguousDate>) => {
    const year = 'year' in patch ? patch.year : value?.year;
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
      <legend className="mb-1.5 text-sm font-medium text-muted">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center overflow-hidden rounded-button border border-line bg-surface shadow-xs focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={1}
            max={3000}
            placeholder={m.date_year()}
            aria-label={m.date_year()}
            className="tabular w-[5.5rem] rounded-none border-0 shadow-none focus:ring-0"
            value={value?.year ?? ''}
            onChange={(event) => update({ year: number(event.target.value) })}
          />
          <span className="text-subtle" aria-hidden>
            /
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            placeholder={m.date_month()}
            aria-label={m.date_month()}
            className="tabular w-16 rounded-none border-0 text-center shadow-none focus:ring-0"
            disabled={!value?.year}
            value={value?.month ?? ''}
            onChange={(event) => update({ month: number(event.target.value), day: undefined })}
          />
          <span className="text-subtle" aria-hidden>
            /
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            placeholder={m.date_day()}
            aria-label={m.date_day()}
            className="tabular w-16 rounded-none border-0 text-center shadow-none focus:ring-0"
            disabled={!value?.month}
            value={value?.day ?? ''}
            onChange={(event) => update({ day: number(event.target.value) })}
          />
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="flex min-h-9 items-center gap-1 rounded-full px-2.5 text-xs text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            <X className="size-3.5" aria-hidden />
            {m.date_clear()}
          </button>
        )}
      </div>

      {value && (
        <div
          className="mt-1 flex flex-wrap gap-1"
          role="radiogroup"
          aria-label={m.date_qualifier()}
        >
          {qualifiers.map((option) => {
            const active = (value.qualifier ?? 'exact') === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  'relative flex min-h-8 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors',
                  active
                    ? 'border-transparent bg-ink text-paper'
                    : 'border-line text-muted hover:text-ink',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-qualifier`}
                  value={option.value}
                  checked={active}
                  onChange={() => update({ qualifier: option.value })}
                  className="absolute inset-0 cursor-pointer appearance-none opacity-0"
                />
                {option.label()}
              </label>
            );
          })}
        </div>
      )}
      {!compact && <p className="text-xs leading-relaxed text-subtle">{m.date_unknown_ok()}</p>}
    </fieldset>
  );
}
