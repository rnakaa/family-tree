import { useMutation, useQuery } from '@tanstack/react-query';
import { MapPin, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { SaveError } from './save-error';

export interface PlaceOption {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
}

/**
 * 場所を選ぶ（出生地・住まい・墓所などで共用）。
 * すでに登録した場所から選ぶか、地名を検索して緯度経度ごと登録する。
 * 座標が無くても名前だけで残せるが、その場合は地図に出ない。
 */
export function PlacePicker({
  label,
  hint,
  value,
  known,
  onChange,
}: {
  label: string;
  hint?: string;
  value: PlaceOption | null;
  /** すでにこの人のプロフィールに出てきている場所。 */
  known: PlaceOption[];
  onChange: (place: PlaceOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const saved = useQuery({
    queryKey: ['places', debounced],
    queryFn: () => api.places(debounced),
    enabled: open,
    staleTime: 30_000,
  });

  const found = useQuery({
    queryKey: ['geocode', debounced],
    queryFn: () => api.geocode(debounced),
    enabled: open && debounced.length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const create = useMutation({ mutationFn: api.createPlace });

  const choose = (place: PlaceOption) => {
    create.reset();
    onChange(place);
    setOpen(false);
    setQuery('');
  };

  const chooseFound = async (result: {
    name: string;
    names?: Partial<Record<'ja' | 'en' | 'ru', string>>;
    address: string;
    lat: number;
    lng: number;
  }) => {
    // 失敗したときは、下の知らせに理由を出す。
    const created = await create
      .mutateAsync({
        name: result.name,
        names: result.names,
        address: result.address,
        lat: result.lat,
        lng: result.lng,
      })
      .catch(() => null);
    if (!created) return;
    choose({
      id: created.id,
      name: result.name,
      address: result.address,
      lat: result.lat,
      lng: result.lng,
    });
  };

  const chooseManual = async () => {
    if (!query.trim()) return;
    const created = await create.mutateAsync({ name: query.trim() }).catch(() => null);
    if (!created) return;
    choose({ id: created.id, name: query.trim(), address: null, lat: null, lng: null });
  };

  const suggestions = [...known, ...(saved.data ?? [])].filter(
    (place, index, all) => all.findIndex((other) => other.id === place.id) === index,
  );

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-muted">{label}</span>

      {value ? (
        <div className="flex items-center gap-3 rounded-button border border-line bg-surface px-3 py-2.5 shadow-xs">
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full',
              value.lat === null ? 'bg-sunken text-muted' : 'bg-accent-soft text-accent',
            )}
          >
            <MapPin className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.95rem] text-ink">{value.name}</span>
            {value.address && value.address !== value.name && (
              <span className="block truncate text-xs text-subtle">{value.address}</span>
            )}
          </span>
          <button
            type="button"
            aria-label={m.place_clear()}
            onClick={() => onChange(null)}
            className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="justify-start text-muted"
          onClick={() => setOpen((previous) => !previous)}
        >
          <Search className="size-4" aria-hidden />
          {m.place_search()}
        </Button>
      )}
      {hint && !value && !open && <p className="text-xs leading-relaxed text-subtle">{hint}</p>}

      {value && value.lat === null && (
        <p className="text-xs text-muted">{m.place_needs_coords()}</p>
      )}

      {open && !value && (
        <div className="animate-pop-in rounded-card border border-line bg-raised p-3 shadow-soft">
          <Input
            autoFocus
            onKeyDown={(event) => {
              // この欄の Enter で、外側のプロフィールまで保存されないようにする。
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
            }}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={m.place_search()}
            aria-label={m.place_search()}
          />

          {suggestions.length > 0 && (
            <>
              <p className="mt-3 text-xs text-muted">{m.place_existing()}</p>
              <ul className="mt-1 flex flex-col">
                {suggestions.slice(0, 6).map((place) => (
                  <li key={place.id}>
                    <button
                      type="button"
                      onClick={() => choose(place)}
                      className="tap flex w-full items-center gap-2 rounded-button px-2 text-left text-sm text-ink hover:bg-accent-soft"
                    >
                      <MapPin
                        className={cn(
                          'size-3.5 shrink-0',
                          place.lat === null ? 'text-muted' : 'text-accent',
                        )}
                        aria-hidden
                      />
                      <span className="truncate">{place.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {debounced.length >= 2 && (
            <>
              <p className="mt-3 flex items-center gap-2 text-xs text-muted">
                {m.place_from_map()}
                {found.isFetching && <Spinner className="size-3" />}
              </p>
              {found.data?.enabled === false && (
                <p className="mt-1 text-xs text-muted">{m.place_geocode_off()}</p>
              )}
              <ul className="mt-1 flex flex-col">
                {(found.data?.results ?? []).map((result) => (
                  <li key={`${result.lat},${result.lng}`}>
                    <button
                      type="button"
                      onClick={() => chooseFound(result)}
                      disabled={create.isPending}
                      className="tap flex w-full flex-col items-start rounded-button px-2 py-1 text-left hover:bg-accent-soft"
                    >
                      <span className="text-sm text-ink">{result.name}</span>
                      <span className="truncate text-xs text-muted">{result.address}</span>
                    </button>
                  </li>
                ))}
                {found.isFetched &&
                  (found.data?.results.length ?? 0) === 0 &&
                  found.data?.enabled && (
                    <li className="px-2 py-1 text-xs text-muted">{m.place_no_results()}</li>
                  )}
              </ul>
            </>
          )}

          <div className="mt-3 empty:hidden">
            <SaveError cause={create.error ?? found.error} />
          </div>
          <div className="mt-3 flex justify-between gap-2">
            <Button type="button" variant="quiet" size="sm" onClick={() => setOpen(false)}>
              {m.cancel()}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!query.trim() || create.isPending}
              onClick={chooseManual}
            >
              {m.place_manual()}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
