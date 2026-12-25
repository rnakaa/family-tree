import type { StyleSpecification } from 'maplibre-gl';
import * as m from '@/paraglide/messages.js';
import { emptyCollection } from './geo';

/**
 * 地図のタイル。既定は OpenStreetMap（無料・OSS、要件 12章）。
 * 一族で自前のタイルサーバーを立てる場合は `VITE_MAP_TILES` で差し替える。
 */
export const tileUrl =
  import.meta.env.VITE_MAP_TILES ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** 出身地と墓地の色。灯りの地球（night-globe.ts）と、地名（place-name.ts）に合わせてある。 */
const BIRTH = '#ffb454';
const GRAVE = '#a8c4ff';

/**
 * 夜の地図の土台。遠くから見る陸は、灯りの地球（night-globe.ts）が描く。
 * 寄っていくと OpenStreetMap の細かい地図が、明暗をひっくり返した夜の地図として浮かんでくる。
 */
export function buildStyle(globe: boolean): StyleSpecification {
  return {
    version: 8,
    projection: { type: globe ? 'globe' : 'mercator' },
    // 立体で見上げたときの空。大気の層は青く光るので使わず、球のふちの光は灯りの側で描く。
    sky: {
      'sky-color': '#060404',
      'horizon-color': '#3a1c0a',
      'fog-color': '#050404',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.2,
      'atmosphere-blend': 0,
    },
    sources: {
      osm: {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 19,
        attribution: m.map_attribution(),
      },
      living: { type: 'geojson', data: emptyCollection },
      life: { type: 'geojson', data: emptyCollection, lineMetrics: true },
      columns: { type: 'geojson', data: emptyCollection },
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': '#040303' } },
      {
        id: 'osm',
        type: 'raster',
        source: 'osm',
        // 見えない遠さでは、タイルを取りにいかない。
        minzoom: 5,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 7.5, 0.8],
          'raster-brightness-min': 0.62,
          'raster-brightness-max': 0.03,
          'raster-saturation': -1,
          'raster-contrast': -0.05,
          'raster-fade-duration': 200,
        },
      },
      {
        id: 'columns',
        type: 'fill-extrusion',
        source: 'columns',
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': ['match', ['get', 'kind'], 'birth', BIRTH, GRAVE],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.88,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'life',
        type: 'line',
        source: 'life',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': ['interpolate', ['linear'], ['get', 'count'], 1, 1.4, 6, 3.5],
          'line-opacity': 0.85,
          'line-gradient': [
            'interpolate',
            ['linear'],
            ['line-progress'],
            0,
            'rgba(255, 180, 84, 0.15)',
            1,
            GRAVE,
          ],
        },
      },
      {
        // いま生きている家族どうしのつながり。向きはないので、同じ色の細い線でやわらかく結ぶ。
        // 組の数（count）は大きくなるので、太さは対数に近い形で増やす。
        id: 'living',
        type: 'line',
        source: 'living',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': BIRTH,
          'line-width': [
            'interpolate',
            ['linear'],
            ['get', 'count'],
            1,
            1,
            4,
            1.6,
            16,
            2.4,
            64,
            3.4,
          ],
          'line-opacity': 0,
          'line-blur': 0.4,
        },
      },
    ],
  };
}
