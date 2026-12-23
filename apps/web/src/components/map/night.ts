import type { Feature, FeatureCollection, Point } from 'geojson';
import type {
  ExpressionSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
} from 'maplibre-gl';
import { angularDistance, emptyCollection, type LngLat } from './geo';
import type { MapPalette } from './style';

/**
 * 灯りの地球。陸地と国境を、小さな灯りの粒で描く。
 * 粒は家族の多い土地からの近さで組に分け、近い組から順に灯す
 * （組ごとに不透明度を1回変えるだけなので、毎コマの計算がいらない）。
 */
const RINGS = 7;
/** 粒を細かくする範囲（家族の多い土地からの角度）。 */
const NEAR = 16;

export const NIGHT: MapPalette = {
  space: '#050404',
  ocean: '#04060b',
  land: '#120a07',
  border: '#7a3a10',
  coast: '#3a1c0c',
  grid: 'rgba(120,150,220,0.05)',
  accent: '#ffb454',
  grave: '#a8c4ff',
  sky: {
    'sky-color': '#0a1c4a',
    'horizon-color': '#1f4fb0',
    'fog-color': '#050404',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.2,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.55, 5, 0.3, 8, 0],
  },
};

const fadeIn: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 5, 1, 7.5, 0.25];

function ringFilter(kind: string, ring: number): ExpressionSpecification {
  return ['all', ['==', ['get', 'k'], kind], ['==', ['get', 'r'], ring]];
}

/** 灯りの層の一覧。1つ目から順に、陸地の粒・国境のにじみ・国境の粒。 */
function layers(): LayerSpecification[] {
  const rings = Array.from({ length: RINGS }, (_, ring) => ring);
  return [
    {
      id: 'night-home',
      type: 'fill',
      source: 'land',
      paint: {
        'fill-color': '#ff7a1c',
        // 灯りがともった国は、一度ぱっと明るくなってから、うすい残り火になる。
        'fill-opacity': ['*', 0.5, ['coalesce', ['feature-state', 'glow'], 0]],
        'fill-antialias': false,
      },
    },
    {
      id: 'night-halo',
      type: 'line',
      source: 'borders',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ff6a14',
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 3, 6, 9],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 1, 3, 6, 9],
        'line-opacity': 0,
      },
    },
    ...rings.flatMap((ring): LayerSpecification[] => [
      {
        id: `night-land-${ring}`,
        type: 'circle',
        source: 'night-dots',
        filter: ringFilter('land', ring),
        paint: {
          'circle-color': '#d2611a',
          'circle-radius': [
            'interpolate',
            ['exponential', 1.6],
            ['zoom'],
            0,
            0.6,
            2,
            1,
            4,
            2,
            7,
            5,
          ],
          'circle-opacity': 0,
          'circle-pitch-alignment': 'map',
        },
      },
      {
        id: `night-edge-${ring}`,
        type: 'circle',
        source: 'night-dots',
        filter: ringFilter('edge', ring),
        paint: {
          'circle-color': ['interpolate', ['linear'], ['get', 'v'], 0, '#f07a22', 1, '#ffce7e'],
          'circle-radius': [
            'interpolate',
            ['exponential', 1.6],
            ['zoom'],
            0,
            0.55,
            2,
            0.95,
            4,
            1.8,
            7,
            3.4,
          ],
          'circle-opacity': 0,
          'circle-pitch-alignment': 'map',
        },
      },
    ]),
  ];
}

const layerIds = () => layers().map((layer) => layer.id);

/** 灯りの層を、国境のすぐ上に足す（最初は消えている）。 */
export function addNight(map: MapLibreMap) {
  if (map.getSource('night-dots')) return;
  map.addSource('night-dots', { type: 'geojson', data: emptyCollection });
  for (const layer of layers()) map.addLayer(layer, 'columns');
}

/** いままでの見た目と灯りの見た目で変わる、線と細かい地図の描き方。 */
export function paintNight(map: MapLibreMap, on: boolean) {
  for (const id of layerIds()) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  map.setLayoutProperty('borders', 'visibility', on ? 'none' : 'visible');
  // OpenStreetMap の明るい地図は、明暗をひっくり返して夜の地図にする。
  map.setPaintProperty('osm', 'raster-brightness-min', on ? 0.62 : 0);
  map.setPaintProperty('osm', 'raster-brightness-max', on ? 0.03 : 1);
  map.setPaintProperty('osm', 'raster-saturation', on ? -1 : -0.45);
  map.setPaintProperty('osm', 'raster-opacity', [
    'interpolate',
    ['linear'],
    ['zoom'],
    on ? 5 : 3.5,
    0,
    on ? 7.5 : 6,
    on ? 0.8 : 0.92,
  ]);
  // 全員どうしの細い線は、灯りがひととおりつながってから、うっすら浮かべる（showMesh）。
  map.setPaintProperty('living', 'line-opacity-transition', { duration: 0, delay: 0 });
  map.setPaintProperty('living', 'line-opacity', on ? 0 : 0.4);
}

/** つながりの全部の線を、うっすら浮かべる。 */
export function showMesh(map: MapLibreMap) {
  map.setPaintProperty('living', 'line-opacity-transition', { duration: 2400, delay: 0 });
  map.setPaintProperty('living', 'line-opacity', 0.07);
}

/** 家族の多い土地から外へ、順に灯していく。immediate なら最初から全部灯す。 */
export function lightNight(map: MapLibreMap, immediate: boolean, brief: boolean) {
  const fade = (ring: number) => ({
    duration: immediate ? 0 : brief ? 700 : 1100,
    delay: immediate ? 0 : brief ? ring * 70 : 150 + ring * 260,
  });
  for (let ring = 0; ring < RINGS; ring++) {
    map.setPaintProperty(`night-land-${ring}`, 'circle-opacity-transition', fade(ring));
    map.setPaintProperty(`night-edge-${ring}`, 'circle-opacity-transition', fade(ring));
    map.setPaintProperty(`night-land-${ring}`, 'circle-opacity', scaled(0.42));
    map.setPaintProperty(`night-edge-${ring}`, 'circle-opacity', scaled(0.92));
  }
  map.setPaintProperty('night-halo', 'line-opacity-transition', fade(RINGS - 2));
  map.setPaintProperty('night-halo', 'line-opacity', scaled(0.22));
}

function scaled(value: number): ExpressionSpecification {
  const [head, type, zoom, z1, v1, z2, v2] = fadeIn as unknown as [
    'interpolate',
    ['linear'],
    ['zoom'],
    number,
    number,
    number,
    number,
  ];
  return [head, type, zoom, z1, v1 * value, z2, v2 * value];
}

type Ring = number[][];

function polygonsOf(feature: Feature): Ring[][] {
  if (feature.geometry.type === 'Polygon') return [feature.geometry.coordinates];
  if (feature.geometry.type === 'MultiPolygon') return feature.geometry.coordinates;
  return [];
}

/** その場所を含む国の番号（世界の国の並び順）。海の上なら null。 */
export function countryAt(world: FeatureCollection, [lng, lat]: LngLat): number | null {
  const inside = (ring: Ring, x: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as [number, number];
      const [xj, yj] = ring[j] as [number, number];
      if (yi > lat !== yj > lat && x < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  for (const [index, country] of world.features.entries())
    for (const [outer] of polygonsOf(country))
      if (outer && (inside(outer, lng) || inside(outer, lng + 360))) return index;
  return null;
}

/** 陸地を等しい間隔の格子で、国境と海岸を線に沿って、粒の列にする。 */
export function buildDots(
  world: { land: FeatureCollection; borders: FeatureCollection; coast: FeatureCollection },
  home: LngLat,
  coarse: boolean,
): FeatureCollection<Point> {
  const features: Feature<Point>[] = [];
  const add = (k: 'land' | 'edge', point: LngLat, v: number) => {
    const r = Math.min(RINGS - 1, Math.floor((angularDistance(home, point) / 150) * RINGS));
    features.push({
      type: 'Feature',
      properties: { k, r, v },
      geometry: { type: 'Point', coordinates: point },
    });
  };

  // 陸かどうかは、世界を1枚の絵に塗ってから画素で調べる（点ごとに国の形と比べるより速い）。
  const SCALE = 6;
  const canvas = document.createElement('canvas');
  canvas.width = 360 * SCALE;
  canvas.height = 180 * SCALE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    for (const shift of [0, -360]) {
      ctx.beginPath();
      for (const country of world.land.features)
        for (const polygon of polygonsOf(country))
          for (const ring of polygon)
            for (const [index, [lng, lat]] of ring.entries()) {
              const x = (lng! + 180 + shift) * SCALE;
              const y = (90 - lat!) * SCALE;
              if (index === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
      ctx.fill('evenodd');
    }
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const fill = (step: number, wanted: (point: LngLat) => boolean) => {
      let row = 0;
      for (let lat = -56; lat < 80; lat += step, row++) {
        const across = step / Math.cos((lat * Math.PI) / 180);
        for (let lng = -180 + (row % 2) * across * 0.5; lng < 180; lng += across) {
          const x = Math.floor((lng + 180) * SCALE);
          const y = Math.floor((90 - lat) * SCALE);
          if (data[(y * canvas.width + x) * 4 + 3]! > 127 && wanted([lng, lat]))
            add('land', [lng, lat], 0);
        }
      }
    };
    // はじめに寄る土地のまわりだけ、粒を細かくする（寄ったときにまばらに見えないように）。
    fill(coarse ? 2 : 1.35, (point) => angularDistance(home, point) >= NEAR);
    fill(coarse ? 0.8 : 0.55, (point) => angularDistance(home, point) < NEAR);
  }

  const wide = coarse ? 0.95 : 0.6;
  const fine = coarse ? 0.38 : 0.26;
  for (const [collection, bright] of [
    [world.borders, 0.25],
    [world.coast, 0.75],
  ] as const)
    for (const item of collection.features) {
      if (item.geometry.type !== 'MultiLineString') continue;
      for (const line of item.geometry.coordinates) {
        let left = wide * 0.5;
        for (let i = 1; i < line.length; i++) {
          const [x1, y1] = line[i - 1] as LngLat;
          const [rawX, y2] = line[i] as LngLat;
          // 経度0度と日付変更線の両方をまたぐ海岸線は、途中で360度とぶので、近いほうへ直す。
          const x2 = rawX - Math.round((rawX - x1) / 360) * 360;
          if (y1 < -58) continue;
          const squeeze = Math.cos((y1 * Math.PI) / 180);
          const spacing = angularDistance(home, [x1, y1]) < NEAR ? fine : wide;
          left = Math.min(left, spacing);
          const length = Math.hypot((x2 - x1) * squeeze, y2 - y1);
          while (left <= length) {
            const f = left / length;
            // 同じ明るさで並べると印刷の網点に見えるので、少しだけ不ぞろいにする。
            const v = bright + Math.sin(features.length * 12.9898) * 0.5 * 0.5;
            add('edge', [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f], Math.min(1, Math.max(0, v)));
            left += spacing;
          }
          left -= length;
        }
      }
    }
  return { type: 'FeatureCollection', features };
}

export function setDots(map: MapLibreMap, dots: FeatureCollection<Point>) {
  (map.getSource('night-dots') as GeoJSONSource | undefined)?.setData(dots);
}
