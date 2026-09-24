import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson';

export type LngLat = [number, number];

const toRad = (degrees: number) => (degrees * Math.PI) / 180;
const toDeg = (radians: number) => (radians * 180) / Math.PI;

/** 2点の間の角距離（度）。 */
export function angularDistance(a: LngLat, b: LngLat): number {
  const [lng1, lat1] = [toRad(a[0]), toRad(a[1])];
  const [lng2, lat2] = [toRad(b[0]), toRad(b[1])];
  const h =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2;
  return toDeg(2 * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** 地球上の2点を結ぶ大円（最短の道）を、細かい点の列にする。 */
function greatCircle(a: LngLat, b: LngLat, steps: number): LngLat[] {
  const [lng1, lat1] = [toRad(a[0]), toRad(a[1])];
  const [lng2, lat2] = [toRad(b[0]), toRad(b[1])];
  const d = toRad(angularDistance(a, b));
  if (d === 0) return [a, b];
  const points: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lng1) + B * Math.cos(lat2) * Math.cos(lng2);
    const y = A * Math.cos(lat1) * Math.sin(lng1) + B * Math.cos(lat2) * Math.sin(lng2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    points.push([toDeg(Math.atan2(y, x)), toDeg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  // 日付変更線をまたぐとき、線が地球を一周して見えないよう経度をつなげる。
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]![0];
    let lng = points[i]![0];
    while (lng - previous > 180) lng -= 360;
    while (lng - previous < -180) lng += 360;
    points[i]![0] = lng;
  }
  return points;
}

/**
 * 移動を表す弧。遠い2点は大円で、近い2点は少しふくらませた曲線で結ぶ
 * （直線だと、国内の移動が地図の上で目立たないため）。
 */
export function arcBetween(a: LngLat, b: LngLat, steps = 48): LngLat[] {
  const distance = angularDistance(a, b);
  if (distance > 18) return greatCircle(a, b, steps);
  const [x1, y1] = a;
  let [x2, y2] = b;
  if (x2 - x1 > 180) x2 -= 360;
  if (x2 - x1 < -180) x2 += 360;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  // 進む向きに対して左へふくらませる。
  const bulge = 0.22;
  const cx = mx - dy * bulge;
  const cy = my + dx * bulge;
  const points: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push([
      u * u * x1 + 2 * u * t * cx + t * t * x2,
      u * u * y1 + 2 * u * t * cy + t * t * y2,
    ]);
  }
  return points;
}

/** 地図上の円（柱の断面）。半径はキロメートル。 */
export function circlePolygon(center: LngLat, radiusKm: number, sides = 28): Polygon {
  const [lng, lat] = center;
  const ring: LngLat[] = [];
  const latRadius = radiusKm / 110.574;
  const lngRadius = radiusKm / (111.32 * Math.cos(toRad(lat)));
  for (let i = 0; i <= sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    ring.push([lng + lngRadius * Math.cos(angle), lat + latRadius * Math.sin(angle)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** 経線と緯線（地球儀らしさを出す、ごく薄い格子）。 */
export function graticule(step = 20): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [];
  for (let lng = -180; lng < 180; lng += step) {
    const coordinates: LngLat[] = [];
    for (let lat = -80; lat <= 80; lat += 2) coordinates.push([lng, lat]);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    });
  }
  for (let lat = -60; lat <= 60; lat += step) {
    const coordinates: LngLat[] = [];
    for (let lng = -180; lng <= 180; lng += 2) coordinates.push([lng, lat]);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    });
  }
  return { type: 'FeatureCollection', features };
}

export const emptyCollection: FeatureCollection = { type: 'FeatureCollection', features: [] };
