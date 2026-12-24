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
import type { Look } from '@/lib/look';
import { useReducedMotion } from '@/lib/media';
import { prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { LngLat } from './geo';
import { LightsOverlay } from './lights-overlay';
import { type FamilyGeography, homeRegion, type VisiblePlace } from './model';
import { NIGHT, paintNight, showMesh } from './night';
import {
  countryAt,
  loadNightWorld,
  NightGlobe,
  type NightWorld,
  startingRatio,
} from './night-globe';
import { buildStyle, type MapPalette, readPalette, withAlpha } from './style';

export type MapMode = 'globe' | 'flat' | 'relief';

export interface MapLayers {
  birth: boolean;
  grave: boolean;
  living: boolean;
  life: boolean;
}

export interface FamilyMapApi {
  flyToPlace: (placeId: string) => void;
  reset: () => void;
  /** 灯りがともっていく演出を、はじめから見せる。 */
  replay: () => void;
}

// MapLibre は描画の下ごしらえを Web Worker で行う。worker の場所を実行時に探す作りなので、
// Vite にまとめてもらった worker を明示的に渡す（渡さないと開発でも本番でも見つからない）。
setWorkerUrl(maplibreWorkerUrl);

interface World {
  land: FeatureCollection;
  borders: FeatureCollection;
  coast: FeatureCollection;
}

let worldCache: Promise<World> | null = null;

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
      const lines = (keep: (a: unknown, b: unknown) => boolean): FeatureCollection => ({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'MultiLineString',
              coordinates: (mesh(topology, countries, keep).coordinates as Ring[]).map(unwrapRing),
            },
          },
        ],
      });
      return {
        land: unwrapFeatures(feature(topology, countries) as unknown as FeatureCollection),
        borders: lines((a, b) => a !== b),
        coast: lines((a, b) => a === b),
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
  map.setPaintProperty('living', 'line-color', palette.accent);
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

// 前の印（map-lights-seen）は、止まった絵を見ただけでも付いてしまっていたので使わない。
const SEEN_KEY = 'family-tree.map-lights-shown';

function seenLights(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberLights() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // 覚えられなければ、次も最初から見せる。
  }
}

/** 地球のまるごとが画面に収まる拡大率（スマホの幅でも、遠い土地の灯りまで見えるように）。 */
function wholeGlobeZoom(map: MapLibreMap): number {
  const { clientWidth, clientHeight } = map.getCanvas();
  const across = Math.min(clientWidth * 0.94, clientHeight * 0.76);
  const lat = (map.getCenter().lat * Math.PI) / 180;
  return Math.min(2.2, Math.log2((across * Math.PI * Math.cos(lat)) / 512));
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
    /** 見た目。lights は夜の地球に灯りがともる演出、classic はいままでの地図。 */
    look: Look;
  }
>(function FamilyMap({ mode, geography, layers, selectedId, onSelect, onStatus, spin, look }, ref) {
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
  const reduced = useReducedMotion();
  const interacting = useRef(0);
  const latest = useRef({ geography, mode, onSelect, look, layers });
  latest.current = { geography, mode, onSelect, look, layers };
  const overlay = useRef<LightsOverlay | null>(null);
  const nightGlobe = useRef<NightGlobe | null>(null);
  /** 灯りの地球のもとになる絵。読めなかったときは、灯りだけを紙の地図の上に出す。 */
  const [night, setNight] = useState<NightWorld | 'failed' | null>(null);
  /** 演出をはじめから見せる回数。0 なら、初めての端末でだけ長く見せる。 */
  const [run, setRun] = useState(0);

  const frame = (target: MapMode, animate: boolean) => {
    const instance = map.current;
    if (!instance) return;
    const places = latest.current.geography.places;
    const duration = animate && !prefersReducedMotion() ? 1400 : 0;
    if (target === 'globe') {
      const zoom = latest.current.look === 'lights' ? wholeGlobeZoom(instance) : 1.7;
      instance.easeTo({ center: centerOf(places), zoom, pitch: 0, bearing: 0, duration });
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
    replay: () => setRun((value) => value + 1),
  }));

  // 地図そのものは一度だけ作る。見え方の切り替えは下の effect で行う（作り直すと点滅する）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 地図は最初に1回だけ作る
  useEffect(() => {
    if (!container.current || map.current) return;
    onStatus('loading');
    try {
      const instance = new MapLibre({
        container: container.current,
        style: buildStyle(look === 'lights' ? NIGHT : readPalette(), mode === 'globe'),
        center: [137.5, 36.5],
        zoom: 1.6,
        attributionControl: { compact: true },
        // 地図のボタンの文言も、画面の言語にそろえる（MapLibre の既定は英語）。
        locale: {
          'NavigationControl.ZoomIn': m.map_zoom_in(),
          'NavigationControl.ZoomOut': m.map_zoom_out(),
          'NavigationControl.ResetBearing': m.map_reset_north(),
          'AttributionControl.ToggleAttribution': m.map_toggle_attribution(),
          'AttributionControl.MapFeedback': m.map_feedback(),
          'Map.Title': m.map_canvas_label(),
          'Marker.Title': m.map_marker_default(),
        },
        maxPitch: 70,
        renderWorldCopies: false,
      });
      instance.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');
      instance.on('load', () => {
        setReady(true);
        onStatus('ready');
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
      if (map.current)
        applyPalette(map.current, latest.current.look === 'lights' ? NIGHT : readPalette());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'style'],
    });
    return () => observer.disconnect();
  }, [ready]);

  // 紙の地図の陸と国境は、その見た目のときだけ読む（灯りの地球では使わない）。
  const paper = look !== 'lights' || night === 'failed';
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !paper) return;
    let gone = false;
    void loadWorld()
      .then((world) => {
        if (gone) return;
        (instance.getSource('land') as GeoJSONSource | undefined)?.setData(world.land);
        (instance.getSource('borders') as GeoJSONSource | undefined)?.setData(world.borders);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [ready, paper]);

  // 灯りの地球の絵は、地図の準備を待たずに読みはじめる。
  useEffect(() => {
    if (look !== 'lights') return;
    let gone = false;
    loadNightWorld().then(
      (loaded) => !gone && setNight(loaded),
      () => !gone && setNight('failed'),
    );
    return () => {
      gone = true;
    };
  }, [look]);

  // 灯りの見た目。地球に灯りを広げ、家族のいる場所をつないでいく。
  // biome-ignore lint/correctness/useExhaustiveDependencies: frame は最新の場所を参照するだけ
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const lights = look === 'lights';
    applyPalette(instance, lights ? NIGHT : readPalette());
    container.current?.classList.toggle('map-lights', lights);
    if (!lights || !night) {
      paintNight(instance, null);
      return;
    }

    const still = reduced;
    const light = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const places = latest.current.geography.places;
    // 長い演出は、この端末で初めて見るときだけ。次からは短くする（「はじめから見る」で、また長く見せる）。
    const brief = run === 0 && seenLights();
    const globe = night === 'failed' ? null : new NightGlobe(night);
    paintNight(instance, globe);
    if (globe) instance.setPixelRatio(startingRatio());
    nightGlobe.current = globe;
    globe?.setHome(centerOf(places));

    // 灯りのともった国を、一度明るくしてから残り火にする。
    const glows = new Map<number, number>();
    if (globe && still) {
      globe.front = 220;
      for (const { place } of places) globe.setGlow(countryOf([place.lng, place.lat]), 0.3);
    }
    function countryOf(at: LngLat): number {
      return night && night !== 'failed' ? countryAt(night, at) : 0;
    }
    // はじめに人の多い土地へ寄り、近くがつながったら地球全体へ引く。途中で触ったら、何もしない。
    const begun = Date.now();
    const untouched = () => interacting.current < begun && latest.current.mode === 'globe';
    const element = container.current;
    if (!still) element?.classList.add('map-lights-intro');
    if (run > 0 && latest.current.mode === 'globe') frame('globe', false);
    const made = new LightsOverlay(instance, {
      still,
      light,
      brief,
      onStep: (clock, step, eye) => {
        if (!globe) return;
        globe.eye = eye;
        const busy = globe.busy();
        if (still || step === 0) return;
        // 地球の灯りも演出の時計で進める。読み込みで詰まっても、そのぶん待って最初から見せる。
        const front = brief ? clock * 190 - 10 : clock ** 1.35 * 34 - 6;
        const spreading = globe.front < 210;
        if (spreading) globe.front = Math.min(210, front);
        let warm = false;
        for (const [id, glow] of glows) {
          const next = 0.3 + (glow - 0.3) * Math.exp(-step * 1.7);
          if (glow - next < 0.0004) continue;
          warm = true;
          glows.set(id, next);
          globe.setGlow(id, next);
        }
        if ((spreading || warm) && !busy) instance.triggerRepaint();
      },
      onBegin: (home) => {
        if (!still && untouched())
          instance.easeTo({ center: home, zoom: light ? 3.5 : 3.9, duration: 2200 });
      },
      onFar: () => {
        if (!still && untouched()) {
          const center = centerOf(latest.current.geography.places);
          instance.easeTo({ center, zoom: wholeGlobeZoom(instance), duration: 3200 });
        }
      },
      onComplete: () => {
        showMesh(instance);
        // 止まった絵を見ただけでは「見た」ことにしない。
        if (!still) rememberLights();
        element?.classList.remove('map-lights-intro');
      },
      onLit: (at) => {
        const id = countryOf(at);
        if (id === 0) return;
        const next = Math.min(1, (glows.get(id) ?? 0) + 0.7);
        glows.set(id, next);
        globe?.setGlow(id, next);
      },
    });
    overlay.current = made;
    made.setKinds(latest.current.layers);
    made.setGlobe(latest.current.mode === 'globe');
    return () => {
      made.destroy();
      element?.classList.remove('map-lights-intro');
      overlay.current = null;
      nightGlobe.current = null;
      // 画面を離れるときは、地図が先に片付いている。
      if (map.current === instance) {
        paintNight(instance, null);
        instance.setPixelRatio(window.devicePixelRatio || 1);
      }
    };
  }, [look, ready, night, reduced, run]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 灯りを作り直したときにも渡す
  useEffect(() => {
    // 場所の読み込みが終わる前に始めると、灯る順番が決まらない。
    if (geography.places.length > 0) overlay.current?.setGeography(geography);
  }, [geography, look, ready, night, reduced, run]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 灯りを作り直したときにも渡す
  useEffect(() => {
    overlay.current?.setShowLinks(layers.living);
    overlay.current?.setKinds(layers);
  }, [layers, look, ready, night, reduced, run]);

  useEffect(() => {
    if (selectedId) overlay.current?.send(selectedId);
  }, [selectedId]);

  // 見え方（地球儀・平面・立体）の切り替え。frame は最新の場所を参照するだけなので依存に入れない。
  const framed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 見え方が変わったときだけ動かす
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    overlay.current?.setGlobe(mode === 'globe');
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
    (instance.getSource('living') as GeoJSONSource | undefined)?.setData(geography.living);
    (instance.getSource('life') as GeoJSONSource | undefined)?.setData(geography.life);
    (instance.getSource('columns') as GeoJSONSource | undefined)?.setData(geography.columns);
  }, [geography, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const show = (id: string, visible: boolean) =>
      instance.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    show('living', layers.living);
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

  // 地球儀はゆっくり回す。触ってから4秒は止めておく。
  // ゆっくりなので毎秒30コマで足りる（眺めているあいだの、電池と熱を半分にする）。
  const spinning = useRef(false);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || mode !== 'globe' || !spin || reduced) return;
    let last = 0;
    let gathered = 0;
    let raf = requestAnimationFrame(function turn(now) {
      raf = requestAnimationFrame(turn);
      if (now - last < 31 || nightGlobe.current?.busy()) return;
      const step = Math.min(50, now - last) / 1000;
      last = now;
      if (Date.now() - interacting.current < 4000) return;
      if (instance.getZoom() >= 3.2 || instance.isMoving()) return;
      const center = instance.getCenter();
      spinning.current = true;
      instance.jumpTo({ center: [center.lng + 4 * step, center.lat] });
      spinning.current = false;
      if (now - gathered > 1000) {
        gathered = now;
        recluster.current();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [ready, mode, spin, reduced]);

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
    // 回しているあいだは毎コマ終わりの合図が来るので、まとめ直しは回す側が1秒に1回する。
    const run = () => !spinning.current && recluster.current();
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
        m.map_marker_label({ place: place.name, people: m.map_people_count({ count: total }) }),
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
