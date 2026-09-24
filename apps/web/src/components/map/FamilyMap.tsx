import type { FeatureCollection } from 'geojson';
import {
  type GeoJSONSource,
  LngLatBounds,
  Map as MapLibre,
  type Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldUrl from 'world-atlas/countries-50m.json?url';
import { prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { LngLat } from './geo';
import { type FamilyGeography, homeRegion, type VisiblePlace } from './model';
import { buildStyle, type MapPalette, readPalette, withAlpha } from './style';

export type MapMode = 'globe' | 'flat' | 'relief';

export interface MapLayers {
  birth: boolean;
  grave: boolean;
  lineage: boolean;
  life: boolean;
}

export interface FamilyMapApi {
  flyToPlace: (placeId: string) => void;
  reset: () => void;
}

// MapLibre は描画の下ごしらえを Web Worker で行う。worker の場所を実行時に探す作りなので、
// Vite にまとめてもらった worker を明示的に渡す（渡さないと開発でも本番でも見つからない）。
setWorkerUrl(maplibreWorkerUrl);

/** 線の「流れ」を出す破線の並び。少しずつずらして、親から子へ流れて見せる。 */
const flowSteps: number[][] = [
  [0, 4, 3],
  [0.5, 4, 2.5],
  [1, 4, 2],
  [1.5, 4, 1.5],
  [2, 4, 1],
  [2.5, 4, 0.5],
  [3, 4, 0],
  [0, 0.5, 3, 3.5],
  [0, 1, 3, 3],
  [0, 1.5, 3, 2.5],
  [0, 2, 3, 2],
  [0, 2.5, 3, 1.5],
  [0, 3, 3, 1],
  [0, 3.5, 3, 0.5],
];

let worldCache: Promise<{ land: FeatureCollection; borders: FeatureCollection }> | null = null;

type Ring = number[][];

/**
 * 日付変更線をまたぐ輪（ロシアの東端・フィジーなど）は、経度が +180 と −180 を行き来する。
 * そのまま渡すと地図の端から端へ線が引かれてしまうので、東側へつなげて連続させる。
 */
function unwrapRing(ring: Ring): Ring {
  const crosses = ring.some(
    (point, index) => index > 0 && Math.abs(point[0]! - ring[index - 1]![0]!) > 180,
  );
  return crosses ? ring.map(([lng, lat]) => [lng! < 0 ? lng! + 360 : lng!, lat!]) : ring;
}

function unwrapFeatures(collection: FeatureCollection): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: collection.features
      // 南極は家族の地図には要らず、極まで伸びる輪が平面の地図を崩すので外す。
      .filter((item) => (item.properties as { name?: string } | null)?.name !== 'Antarctica')
      .map((item) => {
        const geometry = item.geometry;
        if (geometry.type === 'Polygon')
          return {
            ...item,
            geometry: { ...geometry, coordinates: geometry.coordinates.map(unwrapRing) },
          };
        if (geometry.type === 'MultiPolygon')
          return {
            ...item,
            geometry: {
              ...geometry,
              coordinates: geometry.coordinates.map((polygon) => polygon.map(unwrapRing)),
            },
          };
        return item;
      }),
  };
}

/** 同梱の国境データ（Natural Earth 1:50m）を読む。1回だけ取りに行く。 */
function loadWorld() {
  worldCache ??= fetch(worldUrl)
    .then((response) => response.json() as Promise<Topology>)
    .then((topology) => {
      const countries = topology.objects.countries as GeometryCollection;
      return {
        land: unwrapFeatures(feature(topology, countries) as unknown as FeatureCollection),
        borders: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'MultiLineString',
                coordinates: (
                  mesh(topology, countries, (a, b) => a !== b).coordinates as Ring[]
                ).map(unwrapRing),
              },
            },
          ],
        } as FeatureCollection,
      };
    });
  return worldCache;
}

function applyPalette(map: MapLibreMap, palette: MapPalette) {
  map.setPaintProperty('ocean', 'background-color', palette.ocean);
  map.setPaintProperty('grid', 'line-color', palette.grid);
  map.setPaintProperty('land', 'fill-color', palette.land);
  map.setPaintProperty('land', 'fill-outline-color', palette.coast);
  map.setPaintProperty('borders', 'line-color', palette.border);
  map.setPaintProperty('columns', 'fill-extrusion-color', [
    'match',
    ['get', 'kind'],
    'birth',
    palette.accent,
    palette.grave,
  ]);
  map.setPaintProperty('life', 'line-gradient', [
    'interpolate',
    ['linear'],
    ['line-progress'],
    0,
    withAlpha(palette.accent, 0.15),
    1,
    palette.grave,
  ]);
  map.setPaintProperty('lineage', 'line-gradient', [
    'interpolate',
    ['linear'],
    ['line-progress'],
    0,
    withAlpha(palette.accent, 0.1),
    0.6,
    withAlpha(palette.accent, 0.7),
    1,
    palette.accent,
  ]);
  map.setSky(palette.sky);
}

function centerOf(places: VisiblePlace[]): LngLat {
  if (places.length === 0) return [137.5, 36.5];
  let x = 0;
  let y = 0;
  let z = 0;
  let total = 0;
  for (const { place, births, graves } of places) {
    const weight = births.length + graves.length;
    const lat = (place.lat * Math.PI) / 180;
    const lng = (place.lng * Math.PI) / 180;
    x += Math.cos(lat) * Math.cos(lng) * weight;
    y += Math.cos(lat) * Math.sin(lng) * weight;
    z += Math.sin(lat) * weight;
    total += weight;
  }
  if (total === 0) return [137.5, 36.5];
  return [(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
}

/**
 * 一族の地図（MapLibre）。地球儀・平面・立体の3つの見え方を持つ。
 * ピンはボタンなので、キーボードや読み上げでも選べる。
 */
export const FamilyMap = forwardRef<
  FamilyMapApi,
  {
    mode: MapMode;
    geography: FamilyGeography;
    layers: MapLayers;
    selectedId: string | null;
    onSelect: (placeId: string | null) => void;
    onStatus: (status: 'loading' | 'ready' | 'failed') => void;
    /** 地球儀をゆっくり回す（操作すると止まる）。 */
    spin: boolean;
  }
>(function FamilyMap({ mode, geography, layers, selectedId, onSelect, onStatus, spin }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef(
    new Map<
      string,
      {
        marker: Marker;
        element: HTMLButtonElement;
        lngLat: LngLat;
        births: number;
        graves: number;
      }
    >(),
  );
  const clusters = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const interacting = useRef(0);
  const latest = useRef({ geography, mode, onSelect });
  latest.current = { geography, mode, onSelect };

  const frame = (target: MapMode, animate: boolean) => {
    const instance = map.current;
    if (!instance) return;
    const places = latest.current.geography.places;
    const duration = animate && !prefersReducedMotion() ? 1400 : 0;
    if (target === 'globe') {
      instance.easeTo({ center: centerOf(places), zoom: 1.7, pitch: 0, bearing: 0, duration });
      return;
    }
    const points =
      target === 'relief'
        ? homeRegion(places)
        : places.map(({ place }) => [place.lng, place.lat] as LngLat);
    if (points.length === 0) return;
    const bounds = new LngLatBounds();
    for (const point of points) bounds.extend(point);
    instance.fitBounds(bounds, {
      padding: { top: 120, bottom: 140, left: 60, right: 60 },
      maxZoom: target === 'relief' ? 7 : 9,
      pitch: target === 'relief' ? 58 : 0,
      bearing: target === 'relief' ? -18 : 0,
      duration,
    });
  };

  useImperativeHandle(ref, () => ({
    flyToPlace: (placeId) => {
      const entry = latest.current.geography.places.find(({ place }) => place.id === placeId);
      if (!entry || !map.current) return;
      interacting.current = Date.now();
      map.current.flyTo({
        center: [entry.place.lng, entry.place.lat],
        zoom: Math.max(map.current.getZoom(), latest.current.mode === 'globe' ? 4.5 : 8),
        duration: prefersReducedMotion() ? 0 : 1600,
        essential: true,
      });
    },
    reset: () => frame(latest.current.mode, true),
  }));

  // 地図そのものは一度だけ作る。見え方の切り替えは下の effect で行う（作り直すと点滅する）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 地図は最初に1回だけ作る
  useEffect(() => {
    if (!container.current || map.current) return;
    onStatus('loading');
    try {
      const instance = new MapLibre({
        container: container.current,
        style: buildStyle(readPalette(), mode === 'globe'),
        center: [137.5, 36.5],
        zoom: 1.6,
        attributionControl: { compact: true },
        maxPitch: 70,
        renderWorldCopies: false,
      });
      instance.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');
      instance.on('load', () => {
        setReady(true);
        onStatus('ready');
        void loadWorld()
          .then((world) => {
            (instance.getSource('land') as GeoJSONSource | undefined)?.setData(world.land);
            (instance.getSource('borders') as GeoJSONSource | undefined)?.setData(world.borders);
          })
          .catch(() => undefined);
      });
      instance.on('error', (event) => {
        // タイルが1枚読めないくらいでは止めない。地図そのものが作れないときだけ知らせる。
        if (!instance.loaded() && !(event as { tile?: unknown }).tile) onStatus('failed');
      });
      const touch = () => {
        interacting.current = Date.now();
      };
      instance.on('mousedown', touch);
      instance.on('touchstart', touch);
      instance.on('wheel', touch);
      instance.on('click', (event) => {
        if ((event.originalEvent.target as HTMLElement).closest('.family-marker')) return;
        if (latest.current.mode === 'relief') {
          const hit = instance.queryRenderedFeatures(event.point, { layers: ['columns'] })[0];
          const id = hit?.properties?.id as string | undefined;
          if (id) {
            latest.current.onSelect(id);
            return;
          }
        }
        latest.current.onSelect(null);
      });
      instance.on('mouseenter', 'columns', () => {
        instance.getCanvas().style.cursor = 'pointer';
      });
      instance.on('mouseleave', 'columns', () => {
        instance.getCanvas().style.cursor = '';
      });
      map.current = instance;
    } catch {
      onStatus('failed');
    }
    return () => {
      map.current?.remove();
      map.current = null;
      markers.current.clear();
      clusters.current = [];
    };
  }, []);

  // テーマ（明るい・暗い）が変わったら、色を塗り直す。
  useEffect(() => {
    if (!ready) return;
    const observer = new MutationObserver(() => {
      if (map.current) applyPalette(map.current, readPalette());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'style'],
    });
    return () => observer.disconnect();
  }, [ready]);

  // 見え方（地球儀・平面・立体）の切り替え。frame は最新の場所を参照するだけなので依存に入れない。
  const framed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 見え方が変わったときだけ動かす
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    instance.setProjection({ type: mode === 'globe' ? 'globe' : 'mercator' });
    instance.setLayoutProperty('columns', 'visibility', mode === 'relief' ? 'visible' : 'none');
    // 立体では柱そのものをたたいて選ぶ。丸いピンは柱を隠してしまうので出さない。
    container.current?.classList.toggle('map-relief', mode === 'relief');
    frame(mode, framed.current);
    framed.current = true;
  }, [mode, ready]);

  // 線と柱のデータ。
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    (instance.getSource('lineage') as GeoJSONSource | undefined)?.setData(geography.lineage);
    (instance.getSource('life') as GeoJSONSource | undefined)?.setData(geography.life);
    (instance.getSource('columns') as GeoJSONSource | undefined)?.setData(geography.columns);
  }, [geography, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const show = (id: string, visible: boolean) =>
      instance.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    show('lineage', layers.lineage);
    show('lineage-flow', layers.lineage);
    show('life', layers.life);
    instance.setFilter('columns', [
      'match',
      ['get', 'kind'],
      'birth',
      layers.birth,
      'grave',
      layers.grave,
      false,
    ]);
  }, [layers, ready]);

  // 親から子へ流れる動き。
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !layers.lineage || prefersReducedMotion()) return;
    let step = 0;
    const timer = window.setInterval(() => {
      step = (step + 1) % flowSteps.length;
      if (instance.getLayer('lineage-flow'))
        instance.setPaintProperty('lineage-flow', 'line-dasharray', flowSteps[step]);
    }, 70);
    return () => window.clearInterval(timer);
  }, [ready, layers.lineage]);

  // 地球儀はゆっくり回す。触ってから4秒は止めておく。
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || mode !== 'globe' || !spin || prefersReducedMotion()) return;
    let stopped = false;
    const turn = () => {
      if (stopped) return;
      const idle = Date.now() - interacting.current > 4000;
      if (idle && instance.getZoom() < 3.2 && !instance.isMoving()) {
        const center = instance.getCenter();
        instance.easeTo({
          center: [center.lng + 4, center.lat],
          duration: 1000,
          easing: (t) => t,
        });
      }
    };
    const timer = window.setInterval(turn, 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ready, mode, spin]);

  /**
   * 近すぎて重なるピンは、画面上でひとつの丸にまとめる（地球儀で日本を遠くから見るときなど）。
   * まとめた丸をたたくと、その範囲へ寄って、ばらけて見える。
   */
  const recluster = useRef(() => {});
  recluster.current = () => {
    const instance = map.current;
    if (!instance) return;
    for (const cluster of clusters.current) cluster.remove();
    clusters.current = [];

    const transform = (
      instance as unknown as { transform?: { isLocationOccluded?: (l: unknown) => boolean } }
    ).transform;
    const points = [...markers.current.entries()]
      .map(([id, entry]) => ({ id, entry, point: instance.project(entry.lngLat) }))
      .sort((a, b) => b.entry.births + b.entry.graves - (a.entry.births + a.entry.graves));
    const groups: { x: number; y: number; members: typeof points }[] = [];
    for (const item of points) {
      const hidden = transform?.isLocationOccluded?.({
        lng: item.entry.lngLat[0],
        lat: item.entry.lngLat[1],
      });
      const group = hidden
        ? undefined
        : groups.find(
            (candidate) => Math.hypot(candidate.x - item.point.x, candidate.y - item.point.y) < 30,
          );
      if (group) group.members.push(item);
      else groups.push({ x: item.point.x, y: item.point.y, members: [item] });
    }

    for (const group of groups) {
      if (group.members.length === 1) {
        group.members[0]!.entry.element.style.display = '';
        continue;
      }
      for (const member of group.members) member.entry.element.style.display = 'none';
      const births = group.members.reduce((sum, member) => sum + member.entry.births, 0);
      const graves = group.members.reduce((sum, member) => sum + member.entry.graves, 0);
      const total = births + graves;
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'family-marker family-marker--cluster';
      element.style.setProperty(
        '--size',
        `${Math.min(56, 30 + Math.round(Math.log2(total + 1) * 5))}px`,
      );
      element.style.setProperty('--share', `${Math.round((births / Math.max(1, total)) * 100)}%`);
      const dot = document.createElement('span');
      dot.className = 'family-marker__dot';
      dot.textContent = String(total);
      const badge = document.createElement('span');
      badge.className = 'family-marker__badge';
      badge.textContent = String(group.members.length);
      element.replaceChildren(dot, badge);
      element.setAttribute(
        'aria-label',
        m.map_cluster({ places: group.members.length, count: total }),
      );
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        interacting.current = Date.now();
        const bounds = new LngLatBounds();
        for (const member of group.members) bounds.extend(member.entry.lngLat);
        instance.fitBounds(bounds, {
          padding: 120,
          maxZoom: Math.max(instance.getZoom() + 2.5, 6),
          duration: prefersReducedMotion() ? 0 : 1200,
        });
      });
      clusters.current.push(
        new Marker({ element, opacityWhenCovered: '0' })
          .setLngLat(group.members[0]!.entry.lngLat)
          .addTo(instance),
      );
    }
  };

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const run = () => recluster.current();
    instance.on('moveend', run);
    return () => {
      instance.off('moveend', run);
    };
  }, [ready]);

  // ピン。場所ごとに1つ作って使い回し、中身（人数・色の割合）だけ書き換える。
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const seen = new Set<string>();
    for (const { place, births, graves } of geography.places) {
      const birthCount = layers.birth ? births.length : 0;
      const graveCount = layers.grave ? graves.length : 0;
      const total = birthCount + graveCount;
      if (total === 0) continue;
      seen.add(place.id);
      let entry = markers.current.get(place.id);
      if (!entry) {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'family-marker';
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          interacting.current = Date.now();
          latest.current.onSelect(place.id);
        });
        const marker = new Marker({ element, opacityWhenCovered: '0' })
          .setLngLat([place.lng, place.lat])
          .addTo(instance);
        entry = { marker, element, lngLat: [place.lng, place.lat], births: 0, graves: 0 };
        markers.current.set(place.id, entry);
      }
      entry.births = birthCount;
      entry.graves = graveCount;
      const size = Math.min(46, 24 + Math.round(Math.log2(total + 1) * 5));
      const share = Math.round((birthCount / total) * 100);
      entry.element.style.setProperty('--size', `${size}px`);
      entry.element.style.setProperty('--share', `${share}%`);
      // 位置は地図が transform で動かすので、見た目は内側の丸に持たせる。
      const dot = document.createElement('span');
      dot.className = 'family-marker__dot';
      dot.textContent = String(total);
      entry.element.replaceChildren(dot);
      entry.element.setAttribute(
        'aria-label',
        `${place.name}（${m.map_people_count({ count: total })}）`,
      );
      entry.element.title = place.name;
    }
    for (const [id, entry] of markers.current) {
      if (seen.has(id)) continue;
      entry.marker.remove();
      markers.current.delete(id);
    }
    recluster.current();
  }, [geography, layers, ready]);

  // ピンを作り直したあとも、選んだ印を付け直す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: ピンが作り直されたときにも当てたい
  useEffect(() => {
    for (const [id, entry] of markers.current) {
      entry.element.dataset.selected = id === selectedId ? 'true' : 'false';
    }
  }, [selectedId, geography, layers]);

  // MapLibre は入れ物に position: relative を付けるので、外側の枠で画面いっぱいに広げる。
  return (
    <div className="absolute inset-0">
      <div
        ref={container}
        className="size-full [&_.maplibregl-canvas]:outline-none"
        role="application"
        aria-label={m.map_title()}
      />
    </div>
  );
});
