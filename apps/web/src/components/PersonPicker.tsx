import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { lifeSpan, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/**
 * 家系図の中から1人を選ぶ（家系図の起点、アカウントと人物の紐づけなど）。
 * 今の人を顔と名前で見せ、「変える」で名前検索が開く。
 */
export function PersonPicker({
  value,
  onChange,
  label,
  allowClear = true,
  disabled,
}: {
  value: string | null;
  onChange: (personId: string | null) => void;
  label: string;
  allowClear?: boolean;
  disabled?: boolean;
}) {
  const locale = getLocale() as 'ja' | 'en' | 'ru';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });
  const current = value ? tree.data?.persons.find((person) => person.id === value) : undefined;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: open && debounced.length > 0,
    staleTime: 30_000,
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {current ? (
          <PersonAvatar person={current} locale={locale} size={36} />
        ) : (
          <span className="size-9 rounded-full border border-dashed border-line" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="serif text-[0.95rem] leading-snug text-ink [overflow-wrap:anywhere]">
            {current
              ? nameOf(current, { locale, calendar: 'gregorian' }) || m.unnamed()
              : m.picker_none()}
          </p>
          {current && (
            <p className="year text-xs text-subtle">
              {lifeSpan(current.birthYear, current.deathYear, current.isLiving)}
            </p>
          )}
        </div>
        {allowClear && current && !disabled && (
          <Button
            type="button"
            variant="quiet"
            size="icon-sm"
            aria-label={m.picker_clear()}
            onClick={() => onChange(null)}
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setOpen((previous) => !previous)}
          aria-expanded={open}
          aria-label={`${label}: ${m.picker_change()}`}
        >
          {m.picker_change()}
        </Button>
      </div>

      {open && (
        <div className="animate-pop-in rounded-card border border-line bg-raised p-2 shadow-soft">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={m.search_placeholder()}
              aria-label={label}
              className="pl-10"
            />
          </div>
          <ul className="scroll-quiet mt-1 max-h-56 overflow-y-auto">
            {results.isFetching && (
              <li className="grid place-items-center py-4">
                <Spinner className="size-4" />
              </li>
            )}
            {results.data?.map((result) => (
              <li key={result.personId}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(result.personId);
                    setOpen(false);
                    setQuery('');
                  }}
                  className="tap flex w-full items-center gap-3 rounded-[10px] px-2 text-left hover:bg-sunken/70"
                >
                  {result.avatarUrl ? (
                    <img
                      src={result.avatarUrl}
                      alt=""
                      className="size-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="size-7 rounded-full bg-sunken" aria-hidden />
                  )}
                  <span className="serif min-w-0 flex-1 truncate text-sm text-ink">
                    {result.display}
                  </span>
                  {result.secondary && (
                    <span className="year text-xs text-subtle">{result.secondary}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
