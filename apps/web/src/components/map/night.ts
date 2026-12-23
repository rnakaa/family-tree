import type { Map as MapLibreMap } from 'maplibre-gl';
import type { NightGlobe } from './night-globe';
import type { MapPalette } from './style';

export const NIGHT: MapPalette = {
  space: '#050404',
  ocean: '#030306',
  land: '#1a0b07',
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

/** 灯りの見た目では、紙の地図の層（陸・国境・経緯線）を隠し、代わりに灯りの地球（night-globe.ts）を描く。 */
export function paintNight(map: MapLibreMap, globe: NightGlobe | null) {
  const on = globe !== null;
  if (map.getLayer('night') && !on) map.removeLayer('night');
  if (globe && !map.getLayer('night')) map.addLayer(globe, 'columns');
  for (const id of ['grid', 'land', 'borders'])
    map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
  // OpenStreetMap の明るい地図は、明暗をひっくり返して夜の地図にする。
  map.setPaintProperty('osm', 'raster-brightness-min', on ? 0.62 : 0);
  map.setPaintProperty('osm', 'raster-brightness-max', on ? 0.03 : 1);
  map.setPaintProperty('osm', 'raster-saturation', on ? -1 : -0.45);
  // 見えない遠さでは、タイルを取りにいかない。
  map.setLayerZoomRange('osm', on ? 5 : 3.5, 24);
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
