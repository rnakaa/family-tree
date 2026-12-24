import type { Map as MapLibreMap } from 'maplibre-gl';
import type { NightGlobe } from './night-globe';

/** 灯りの地球（night-globe.ts）を重ねる。null なら外す。 */
export function paintNight(map: MapLibreMap, globe: NightGlobe | null) {
  if (map.getLayer('night') && !globe) map.removeLayer('night');
  if (globe && !map.getLayer('night')) map.addLayer(globe, 'columns');
  // 全員どうしの細い線は、灯りがひととおりつながってから、うっすら浮かべる（showMesh）。
  map.setPaintProperty('living', 'line-opacity-transition', { duration: 0, delay: 0 });
  map.setPaintProperty('living', 'line-opacity', 0);
}

/** 灯りの地球の絵が読めなかったとき。陸の形が分かるよう、細かい地図を遠くからも出す。 */
export function tilesFromAfar(map: MapLibreMap) {
  map.setLayerZoomRange('osm', 0, 24);
  map.setPaintProperty('osm', 'raster-opacity', 0.8);
}

/** つながりの全部の線を、うっすら浮かべる。 */
export function showMesh(map: MapLibreMap) {
  map.setPaintProperty('living', 'line-opacity-transition', { duration: 2400, delay: 0 });
  map.setPaintProperty('living', 'line-opacity', 0.07);
}
