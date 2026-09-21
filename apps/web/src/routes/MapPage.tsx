import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  LngLatBounds,
  Map as MapLibre,
  type Map as MapLibreMap,
  Marker,
  NavigationControl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Spinner } from '@/components/ui/misc';
import { api, type MappedPlace, type MarkerKind } from '@/lib/api';
import { type DisplayContext, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { PageShell } from './PageShell';

const kindLabel: Record<MarkerKind, () => string> = {
  birth: m.map_kind_birth,
  death: m.map_kind_death,
  residence: m.map_kind_residence,
  grave: m.map_kind_grave,
  ceremony: m.map_kind_ceremony,
};

const kindOrder: MarkerKind[] = ['residence', 'grave', 'birth', 'death', 'ceremony'];

/**
 * 地図のタイル。既定は OpenStreetMap（無料・OSS、要件 12章）。
 * 一族で自前のタイルサーバーを立てる場合は `VITE_MAP_TILES` で差し替える。
 */
const tileUrl = import.meta.env.VITE_MAP_TILES ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** 一族の地図（要件 6章「地図表示」）。 */
export function MapPage() {
  const [settings] = useDisplaySettings();
  const context: DisplayContext = {
    locale: getLocale() as DisplayContext['locale'],
    calendar: settings.calendar,
  };

  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<MappedPlace | null>(null);
  const [kinds, setKinds] = useState<Set<MarkerKind>>(new Set());

  const placeMap = useQuery({ queryKey: ['place-map'], queryFn: api.placeMap, staleTime: 60_000 });
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  const personById = useMemo(
    () => new Map((tree.data?.persons ?? []).map((person) => [person.id, person])),
    [tree.data],
  );

  const places = useMemo(() => {
    const all = placeMap.data?.places ?? [];
    if (kinds.size === 0) return all;
    return all
      .map((place) => ({
        ...place,
        markers: place.markers.filter((marker) => kinds.has(marker.kind)),
      }))
      .filter((place) => place.markers.length > 0);
  }, [placeMap.data, kinds]);

  const availableKinds = useMemo(() => {
    const seen = new Set<MarkerKind>();
    for (const place of placeMap.data?.places ?? []) {
      for (const marker of place.markers) seen.add(marker.kind);
    }
    return kindOrder.filter((kind) => seen.has(kind));
  }, [placeMap.data]);

  // 地図そのものは一度だけ作る。
  useEffect(() => {
    if (!container.current || map.current) return;
    try {
      const instance = new MapLibre({
        container: container.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: [tileUrl],
              tileSize: 256,
              maxzoom: 19,
              attribution: m.map_attribution(),
            },
          },
          layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
        },
        center: [137.5, 36.5],
        zoom: 4,
        attributionControl: { compact: true },
      });
      instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      instance.on('load', () => setReady(true));
      instance.on('error', () => setFailed(true));
      map.current = instance;
    } catch {
      setFailed(true);
    }
    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // ピンは場所が変わるたびに置き直す。
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    for (const marker of markers.current) marker.remove();
    markers.current = [];
    if (places.length === 0) return;

    for (const place of places) {
      const element = document.createElement('button');
      element.type = 'button';
      const count = place.markers.reduce((total, marker) => total + marker.personIds.length, 0);
      element.className =
        'grid place-items-center rounded-full border-2 border-white bg-[var(--color-accent)] text-white shadow-md';
      const size = Math.min(44, 24 + Math.round(Math.log2(count + 1) * 5));
      element.style.width = `${size}px`;
      element.style.height = `${size}px`;
      element.style.fontSize = '0.6875rem';
      element.textContent = String(count);
      element.setAttribute('aria-label', `${place.name}（${m.map_people_count({ count })}）`);
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        setSelected(place);
        instance.flyTo({
          center: [place.lng, place.lat],
          zoom: Math.max(instance.getZoom(), 9),
          duration: 600,
        });
      });
      markers.current.push(
        new Marker({ element }).setLngLat([place.lng, place.lat]).addTo(instance),
      );
    }

    const bounds = new LngLatBounds();
    for (const place of places) bounds.extend([place.lng, place.lat]);
    instance.fitBounds(bounds, { padding: 64, maxZoom: 11, duration: 0 });
  }, [places, ready]);

  const toggle = (kind: MarkerKind) =>
    setKinds((previous) => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const loading = placeMap.isLoading || tree.isLoading;
  const empty = !loading && (placeMap.data?.places.length ?? 0) === 0;

  return (
    <PageShell title={m.map_title()} lead={m.map_lead()} wide>
      {availableKinds.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {availableKinds.map((kind) => {
            const active = kinds.size === 0 || kinds.has(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={kinds.has(kind)}
                onClick={() => toggle(kind)}
                className={cn(
                  'min-h-8 rounded-full border px-3 text-xs transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line text-muted hover:text-ink',
                )}
              >
                {kindLabel[kind]()}
              </button>
            );
          })}
        </div>
      )}

      {empty && <EmptyNote className="mb-4">{m.map_empty()}</EmptyNote>}
      {failed && <EmptyNote className="mb-4">{m.map_unavailable()}</EmptyNote>}

      <div className="relative overflow-hidden rounded-[--radius-card] border border-line">
        <div
          ref={container}
          className="h-[min(65dvh,34rem)] w-full bg-paper [&_.maplibregl-canvas]:outline-none"
          role="application"
          aria-label={m.map_title()}
        />
        {(loading || (!ready && !failed)) && (
          <div className="absolute inset-0 grid place-items-center bg-paper/70">
            <Spinner />
          </div>
        )}
      </div>

      {selected && (
        <section className="mt-4 rounded-[--radius-card] border border-line bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="serif text-lg text-ink">{selected.name}</h2>
              {selected.address && <p className="text-xs text-muted">{selected.address}</p>}
            </div>
            <Button variant="quiet" size="sm" onClick={() => setSelected(null)}>
              {m.close()}
            </Button>
          </div>

          <ul className="mt-3 flex flex-col gap-3">
            {kindOrder
              .filter((kind) => selected.markers.some((marker) => marker.kind === kind))
              .map((kind) => (
                <li key={kind}>
                  <h3 className="mb-1 text-xs text-muted">{kindLabel[kind]()}</h3>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {selected.markers
                      .filter((marker) => marker.kind === kind)
                      .flatMap((marker) =>
                        marker.personIds.map((personId) => ({ personId, marker })),
                      )
                      .map(({ personId, marker }) => {
                        const person = personById.get(personId);
                        const years = [marker.fromYear, marker.toYear].filter(Boolean).join('–');
                        return (
                          <li key={`${kind}-${personId}`}>
                            <Link
                              to="/"
                              search={{ person: personId }}
                              className="serif text-[0.95rem] text-ink hover:text-accent"
                            >
                              {person ? nameOf(person, context) || m.unnamed() : m.unnamed()}
                            </Link>
                            {(years || marker.detail) && (
                              <span className="year ml-1 text-xs text-muted">
                                {[years, marker.detail].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                </li>
              ))}
          </ul>
        </section>
      )}
    </PageShell>
  );
}
