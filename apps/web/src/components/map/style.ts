import type { SkySpecification, StyleSpecification } from 'maplibre-gl';
import * as m from '@/paraglide/messages.js';
import { emptyCollection, graticule } from './geo';

/**
 * 地図のタイル。既定は OpenStreetMap（無料・OSS、要件 12章）。
 * 一族で自前のタイルサーバーを立てる場合は `VITE_MAP_TILES` で差し替える。
 */
export const tileUrl =
  import.meta.env.VITE_MAP_TILES ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export interface MapPalette {
  space: string;
  ocean: string;
  land: string;
  border: string;
  coast: string;
  grid: string;
  accent: string;
  grave: string;
  sky: SkySpecification;
}

/** いまのテーマの色を、地図の描画に使える具体的な色で返す（地図にはCSS変数が渡せない）。 */
export function readPalette(): MapPalette {
  const root = document.documentElement;
  const dark = root.dataset.theme === 'dark';
  const accent = getComputedStyle(root).getPropertyValue('--accent').trim() || '#0e7a5a';
  return dark
    ? {
        space: '#07090c',
        ocean: '#0e1822',
        land: '#1d232b',
        border: '#343c47',
        coast: '#2b333d',
        grid: 'rgba(255,255,255,0.05)',
        accent,
        grave: '#d7dde5',
        sky: {
          'sky-color': '#0b1320',
          'horizon-color': '#1b2a3d',
          'fog-color': '#0b1320',
          'sky-horizon-blend': 0.6,
          'horizon-fog-blend': 0.6,
          'fog-ground-blend': 0.2,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 5, 0.6, 8, 0],
        },
      }
    : {
        space: '#eef1f3',
        ocean: '#dbe5ec',
        land: '#fbfaf6',
        border: '#cdd3d9',
        coast: '#c3ccd4',
        grid: 'rgba(30,50,70,0.07)',
        accent,
        grave: '#394150',
        sky: {
          'sky-color': '#e6eef4',
          'horizon-color': '#ffffff',
          'fog-color': '#eef3f7',
          'sky-horizon-blend': 0.7,
          'horizon-fog-blend': 0.7,
          'fog-ground-blend': 0.25,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.7, 8, 0],
        },
      };
}

/**
 * 紙のような地図。遠くから見るときは同梱の国境データ（Natural Earth）だけで描くので、
 * タイルが読めなくても地球儀は出る。寄っていくと OpenStreetMap の細かい地図が浮かんでくる。
 */
export function buildStyle(palette: MapPalette, globe: boolean): StyleSpecification {
  return {
    version: 8,
    projection: { type: globe ? 'globe' : 'mercator' },
    sky: palette.sky,
    sources: {
      land: { type: 'geojson', data: emptyCollection },
      borders: { type: 'geojson', data: emptyCollection },
      grid: { type: 'geojson', data: graticule() },
      osm: {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 19,
        attribution: m.map_attribution(),
      },
      lineage: { type: 'geojson', data: emptyCollection, lineMetrics: true },
      life: { type: 'geojson', data: emptyCollection, lineMetrics: true },
      columns: { type: 'geojson', data: emptyCollection },
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': palette.ocean } },
      {
        id: 'grid',
        type: 'line',
        source: 'grid',
        paint: {
          'line-color': palette.grid,
          'line-width': 1,
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 0],
        },
      },
      {
        id: 'land',
        type: 'fill',
        source: 'land',
        paint: { 'fill-color': palette.land, 'fill-outline-color': palette.coast },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'borders',
        paint: {
          'line-color': palette.border,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 6, 1],
        },
      },
      {
        id: 'osm',
        type: 'raster',
        source: 'osm',
        minzoom: 3.5,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0, 6, 0.92],
          'raster-saturation': -0.45,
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
          'fill-extrusion-color': [
            'match',
            ['get', 'kind'],
            'birth',
            palette.accent,
            palette.grave,
          ],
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
            withAlpha(palette.accent, 0.15),
            1,
            palette.grave,
          ],
        },
      },
      {
        id: 'lineage',
        type: 'line',
        source: 'lineage',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': ['interpolate', ['linear'], ['get', 'count'], 1, 1.2, 6, 3.5],
          'line-opacity': 0.75,
          'line-gradient': [
            'interpolate',
            ['linear'],
            ['line-progress'],
            0,
            withAlpha(palette.accent, 0.1),
            0.6,
            withAlpha(palette.accent, 0.7),
            1,
            palette.accent,
          ],
        },
      },
      {
        id: 'lineage-flow',
        type: 'line',
        source: 'lineage',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-opacity': 0.5,
          'line-width': ['interpolate', ['linear'], ['get', 'count'], 1, 1, 6, 2.2],
          'line-dasharray': [0, 4, 3],
        },
      },
    ],
  };
}

/** `#rrggbb` に透明度を足す。 */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return hex;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
