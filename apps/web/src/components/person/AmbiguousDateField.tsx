import {
  type AmbiguousDate,
  type DateQualifier,
  isRealDate,
  toWareki,
  waerekiEras,
  warekiToGregorianYear,
} from '@family-tree/shared/pure';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/field';
import { useDisplaySettings } from '@/lib/display-settings';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const qualifiers: { value: DateQualifier; label: () => string }[] = [
  { value: 'exact', label: m.date_exact },
  { value: 'about', label: m.date_about },
  { value: 'before', label: m.date_before },
  { value: 'after', label: m.date_after },
];

/** 打っている途中の値。年を打ち直すあいだも、月と日を消さずに持っておく。 */
interface Typed {
  /** 元号の名前。空なら西暦。 */
  era: string;
  year: string;
  month: string;
  day: string;
  qualifier: DateQualifier;
}

function toTyped(value: AmbiguousDate | null, wareki: boolean, era = ''): Typed {
  const japanese = value && (wareki || era) ? toWareki(value) : null;
  return {
    era: japanese ? japanese.era.name : value ? '' : era,
    year: value ? String(japanese ? japanese.year : value.year) : '',
    month: value?.month ? String(value.month) : '',
    day: value?.day ? String(value.day) : '',
    qualifier: value?.qualifier ?? 'exact',
  };
}

const number = (raw: string): number | undefined => {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

function toDate(typed: Typed): AmbiguousDate | null {
  const year = number(typed.year);
  if (!year) return null;
  const month = number(typed.month);
  return {
    year: typed.era ? (warekiToGregorianYear(typed.era, year) ?? year) : year,
    month,
    day: month ? number(typed.day) : undefined,
    qualifier: typed.qualifier,
    calendar: 'gregorian',
  };
}

/** 直したほうがよいところ。なければ null。 */
function problemOf(typed: Typed, date: AmbiguousDate | null): string | null {
  if (!date) return typed.month || typed.day ? m.date_needs_year() : null;
  if (date.month && date.month > 12) return m.date_not_real();
  if (typed.day && !date.month) return m.date_needs_month();
  if (date.month && date.day && !isRealDate(date.year, date.month, date.day))
    return m.date_not_real();
  return null;
}

/**
 * 曖昧な日付の入力（要件 7章）。
 * 古い世代は正確な日付が分からないことが多いので、年だけ・「頃」だけでも保存できる。
 * 日本語の画面では、墓石や戸籍のとおりに元号でも書ける。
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
  const japanese = getLocale() === 'ja';
  const [settings] = useDisplaySettings();
  const [typed, setTyped] = useState<Typed>(() =>
    toTyped(value, japanese && settings.calendar === 'wareki'),
  );
  const yearInput = useRef<HTMLInputElement>(null);
  const dayInput = useRef<HTMLInputElement>(null);

  // 外から値が変わったとき（消す・元に戻すなど）だけ、打っている途中の値を合わせ直す。
  const sent = useRef(JSON.stringify(value));
  const outside = JSON.stringify(value);
  useEffect(() => {
    if (outside === sent.current) return;
    sent.current = outside;
    setTyped((previous) =>
      toTyped(JSON.parse(outside) as AmbiguousDate | null, false, previous.era),
    );
  }, [outside]);

  const update = (patch: Partial<Typed>) => {
    const next = { ...typed, ...patch };
    setTyped(next);
    const date = toDate(next);
    sent.current = JSON.stringify(date);
    onChange(date);
  };

  const date = toDate(typed);
  const problem = problemOf(typed, date);
  // 保存のボタンを押したときも、ブラウザーがこの欄まで連れてきてくれる。
  useEffect(() => {
    yearInput.current?.setCustomValidity(problem && !date ? problem : '');
    dayInput.current?.setCustomValidity(problem && date ? problem : '');
  }, [problem, date]);

  const changeEra = (era: string) => {
    // 年が入っていれば、同じ年のまま書き方だけを変える。
    if (!date) return update({ era });
    const found = era ? waerekiEras.find((item) => item.name === era) : undefined;
    const year = found ? date.year - found.start.y + 1 : date.year;
    update({ era, year: year > 0 ? String(year) : typed.year });
  };

  const wareki = date ? toWareki(date) : null;
  const otherCalendar =
    japanese && date
      ? typed.era
        ? `${date.year}年`
        : wareki && `${wareki.era.name}${wareki.year === 1 ? '元' : wareki.year}年`
      : null;
  const filled = !!(typed.year || typed.month || typed.day);
  const cell = 'tabular rounded-none border-0 shadow-none focus:ring-0';

  const yearField = (
    <Input
      ref={yearInput}
      id={id}
      type="number"
      inputMode="numeric"
      min={1}
      max={typed.era ? 100 : 3000}
      placeholder={m.date_year()}
      aria-label={m.date_year()}
      className={cn(cell, 'min-w-0 flex-[1.5] px-3')}
      value={typed.year}
      onChange={(event) => update({ year: event.target.value })}
    />
  );
  const monthField = (
    <Input
      type="number"
      inputMode="numeric"
      min={1}
      max={12}
      placeholder={m.date_month()}
      aria-label={m.date_month()}
      className={cn(cell, 'min-w-0 flex-1 px-1 text-center')}
      disabled={japanese && !typed.year && !typed.month}
      value={typed.month}
      onChange={(event) =>
        update({
          month: event.target.value,
          // 日を先に書く言語では、月を打ち直すあいだも日を消さない。
          ...(japanese && !event.target.value ? { day: '' } : {}),
        })
      }
    />
  );
  const dayField = (
    <Input
      ref={dayInput}
      type="number"
      inputMode="numeric"
      min={1}
      max={31}
      placeholder={m.date_day()}
      aria-label={m.date_day()}
      className={cn(cell, 'min-w-0 flex-1 px-1 text-center')}
      disabled={japanese && !typed.month && !typed.day}
      value={typed.day}
      onChange={(event) => update({ day: event.target.value })}
    />
  );
  const slash = (
    <span className="text-subtle" aria-hidden>
      /
    </span>
  );

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-muted">{label}</legend>
      <div className="flex items-center gap-1">
        <div
          className={cn(
            'flex min-w-0 max-w-72 flex-1 items-center overflow-hidden rounded-button border border-line bg-surface shadow-xs focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15',
            problem && 'border-danger/60',
          )}
        >
          {japanese && (
            <select
              aria-label={m.date_calendar()}
              value={typed.era}
              onChange={(event) => changeEra(event.target.value)}
              className="min-h-12 border-r border-line bg-transparent pl-2.5 pr-1 text-sm text-ink outline-none"
            >
              <option value="">西暦</option>
              {waerekiEras.map((era) => (
                <option key={era.name} value={era.name}>
                  {era.name}
                </option>
              ))}
            </select>
          )}
          {/* 英語とロシア語は、日・月・年の順に書く。 */}
          {japanese ? yearField : dayField}
          {slash}
          {monthField}
          {slash}
          {japanese ? dayField : yearField}
        </div>
        {filled && (
          <button
            type="button"
            aria-label={m.date_clear()}
            title={m.date_clear()}
            onClick={() => update({ year: '', month: '', day: '', qualifier: 'exact' })}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>

      {problem ? (
        <p role="alert" className="text-xs leading-relaxed text-danger">
          {problem}
        </p>
      ) : (
        otherCalendar && <p className="year text-xs text-muted">{otherCalendar}</p>
      )}

      {date && (
        <div
          className="mt-1 flex flex-wrap gap-1.5"
          role="radiogroup"
          aria-label={m.date_qualifier()}
        >
          {qualifiers.map((option) => {
            const active = typed.qualifier === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  'relative flex min-h-10 cursor-pointer items-center rounded-full border px-3.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/25',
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
      {!compact && !filled && (
        <p className="text-xs leading-relaxed text-subtle">{m.date_unknown_ok()}</p>
      )}
    </fieldset>
  );
}
