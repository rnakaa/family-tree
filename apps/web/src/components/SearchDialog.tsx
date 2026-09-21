import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import * as m from '@/paraglide/messages.js';

/** 名前でさがして、その人へ滑らかに移動する（要件 6章）。 */
export function SearchDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (personId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: debounced.length > 0,
    staleTime: 30_000,
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-[12vh] z-50 w-[min(560px,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-[--radius-card] border border-line bg-surface shadow-[--shadow-panel] outline-none">
          <Dialog.Title className="sr-only">{m.search()}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search className="size-5 shrink-0 text-muted" aria-hidden />
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={m.search_placeholder()}
              aria-label={m.search_placeholder()}
              className="border-0 px-0 py-4 focus:ring-0"
            />
            {results.isFetching && <Spinner className="size-4" />}
          </div>

          <ul className="max-h-[50vh] overflow-y-auto p-2">
            {debounced && results.data?.length === 0 && !results.isFetching && (
              <li className="px-3 py-6 text-center text-sm text-muted">{m.search_no_result()}</li>
            )}
            {results.data?.map((result) => (
              <li key={result.personId}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(result.personId);
                    onOpenChange(false);
                  }}
                  className="tap flex w-full items-center gap-3 rounded-[--radius-button] px-3 text-left transition-colors hover:bg-accent-soft"
                >
                  {result.avatarUrl ? (
                    <img
                      src={result.avatarUrl}
                      alt=""
                      className="size-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="size-9 shrink-0 rounded-full bg-paper" aria-hidden />
                  )}
                  <span className="serif flex-1 truncate text-ink">{result.display}</span>
                  {result.secondary && (
                    <span className="year text-xs text-muted">{result.secondary}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
