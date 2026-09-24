import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/lib/utils';

const separators = /[、,，\n]/;

/**
 * いくつかの言葉を並べて入れる欄（趣味・特技など）。
 * 読点・カンマ・Enter で区切ると札になり、× で外せる。書きかけの言葉も保存時に拾う。
 */
export function TagInput({
  id,
  label,
  values,
  onChange,
  pending,
  onPendingChange,
  placeholder,
}: {
  id?: string;
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  /** まだ札になっていない書きかけの言葉。保存のときに足せるよう、外に持たせる。 */
  pending: string;
  onPendingChange: (value: string) => void;
  placeholder?: string;
}) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [focused, setFocused] = useState(false);

  const commit = (raw: string) => {
    const parts = raw
      .split(separators)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const part of parts) if (!next.includes(part)) next.push(part);
    onChange(next);
  };

  return (
    <div
      className={cn(
        'flex min-h-[3.125rem] flex-wrap items-center gap-1.5 rounded-button border border-line bg-surface px-2 py-1.5 shadow-xs transition-[border-color,box-shadow]',
        focused && 'border-accent ring-4 ring-accent/15',
      )}
    >
      {values.map((value) => (
        <span
          key={value}
          className="flex items-center gap-1 rounded-full bg-sunken py-1 pl-2.5 pr-1 text-sm text-ink"
        >
          {value}
          <button
            type="button"
            aria-label={`${value} ×`}
            onClick={() => onChange(values.filter((candidate) => candidate !== value))}
            className="grid size-5 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink"
          >
            <X className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={inputId}
        aria-label={label}
        value={pending}
        placeholder={values.length === 0 ? placeholder : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (pending.trim()) {
            commit(pending);
            onPendingChange('');
          }
        }}
        onChange={(event) => {
          const raw = event.target.value;
          if (separators.test(raw)) {
            const parts = raw.split(separators);
            const rest = parts.pop() ?? '';
            commit(parts.join('、'));
            onPendingChange(rest);
          } else {
            onPendingChange(raw);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commit(pending);
            onPendingChange('');
          } else if (event.key === 'Backspace' && pending === '' && values.length > 0) {
            onChange(values.slice(0, -1));
          }
        }}
        className="min-w-[8rem] flex-1 bg-transparent px-1.5 py-1.5 text-[1rem] text-ink outline-none placeholder:text-subtle"
      />
    </div>
  );
}

/** 書きかけの言葉も含めた、保存する値。 */
export function withPending(values: string[], pending: string): string[] {
  const extra = pending
    .split(separators)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...values, ...extra.filter((part) => !values.includes(part))];
}
