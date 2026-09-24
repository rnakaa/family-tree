import type { TreePayload } from '@family-tree/shared/pure';
import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson';
import type { MappedPlace } from '@/lib/api';
import { angularDistance, arcBetween, circlePolygon, type LngLat } from './geo';

export interface VisiblePlace {
  place: MappedPlace;
  births: string[];
  graves: string[];
}

export interface FamilyGeography {
  places: VisiblePlace[];
  /** 親の出身地 → 子の出身地（世代をまたいだ移り住み）。 */
  lineage: FeatureCollection<LineString>;
  /** 出身地 → 墓地（ひとりの一生の移動）。 */
  life: FeatureCollection<LineString>;
  columns: FeatureCollection<Polygon>;
  /** 年表の端（生まれた年の最小と今年）。 */
  yearRange: [number, number];
  /** 最も遠くまで移った距離（km）。 */
  farthestKm: number;
}

const EARTH_KM_PER_DEGREE = 111.2;

/**
 * 地図に出すものを、年で絞りながら組み立てる。
 * 年を動かすと「その年までに生まれた人・眠った人」だけが出てくるので、
 * 一族が土地に広がっていく様子が見える。
 */
export function buildGeography(
  places: MappedPlace[],
  payload: TreePayload | undefined,
  year: number,
): FamilyGeography {
  const now = new Date().getFullYear();
  const atEnd = year >= now;
  const personById = new Map((payload?.persons ?? []).map((person) => [person.id, person]));

  const bornBy = (personId: string) => {
    const birthYear = personById.get(personId)?.birthYear;
    return birthYear ? birthYear <= year : atEnd;
  };
  const buriedBy = (personId: string) => {
    const person = personById.get(personId);
    if (!person) return atEnd;
    return person.deathYear ? person.deathYear <= year : atEnd;
  };

  const birthPlaceOf = new Map<string, MappedPlace>();
  const gravePlaceOf = new Map<string, MappedPlace>();
  for (const place of places) {
    for (const marker of place.markers) {
      for (const personId of marker.personIds) {
        if (marker.kind === 'birth') birthPlaceOf.set(personId, place);
        else gravePlaceOf.set(personId, place);
      }
    }
  }

  const visible: VisiblePlace[] = [];
  for (const place of places) {
    const births = place.markers
      .filter((marker) => marker.kind === 'birth')
      .flatMap((marker) => marker.personIds)
      .filter(bornBy);
    const graves = place.markers
      .filter((marker) => marker.kind === 'grave')
      .flatMap((marker) => marker.personIds)
      .filter(buriedBy);
    if (births.length + graves.length > 0) visible.push({ place, births, graves });
  }

  const at = (place: MappedPlace): LngLat => [place.lng, place.lat];
  let farthest = 0;

  // 親 → 子。同じ道筋はまとめて太くする。
  const lineageRoutes = new Map<
    string,
    { from: MappedPlace; to: MappedPlace; count: number; year: number }
  >();
  for (const union of payload?.unions ?? []) {
    const parents = [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
    for (const child of union.children) {
      const to = birthPlaceOf.get(child.personId);
      const childYear = personById.get(child.personId)?.birthYear ?? now;
      if (!to || !bornBy(child.personId)) continue;
      for (const parent of parents) {
        const from = birthPlaceOf.get(parent);
        if (!from || from.id === to.id) continue;
        const key = `${from.id}>${to.id}`;
        const route = lineageRoutes.get(key);
        if (route) {
          route.count += 1;
          route.year = Math.min(route.year, childYear);
        } else lineageRoutes.set(key, { from, to, count: 1, year: childYear });
      }
    }
  }
  const lineage: Feature<LineString>[] = [...lineageRoutes.values()].map((route) => {
    farthest = Math.max(farthest, angularDistance(at(route.from), at(route.to)));
    return {
      type: 'Feature',
      properties: { count: route.count, year: route.year, kind: 'lineage' },
      geometry: { type: 'LineString', coordinates: arcBetween(at(route.from), at(route.to)) },
    };
  });

  const lifeRoutes = new Map<string, { from: MappedPlace; to: MappedPlace; count: number }>();
  for (const [personId, to] of gravePlaceOf) {
    const from = birthPlaceOf.get(personId);
    if (!from || from.id === to.id || !buriedBy(personId)) continue;
    const key = `${from.id}>${to.id}`;
    const route = lifeRoutes.get(key);
    if (route) route.count += 1;
    else lifeRoutes.set(key, { from, to, count: 1 });
  }
  const life: Feature<LineString>[] = [...lifeRoutes.values()].map((route) => {
    farthest = Math.max(farthest, angularDistance(at(route.from), at(route.to)));
    return {
      type: 'Feature',
      properties: { count: route.count, kind: 'life' },
      geometry: { type: 'LineString', coordinates: arcBetween(at(route.from), at(route.to)) },
    };
  });

  // 立体表示の柱。下に出身地（アクセント色）、その上に墓地（墨色）を積む。
  const PER_PERSON = 22_000;
  const columns: Feature<Polygon>[] = [];
  for (const { place, births, graves } of visible) {
    const total = births.length + graves.length;
    const radius = 14 + Math.sqrt(total) * 6;
    const shape = circlePolygon(at(place), radius);
    if (births.length > 0)
      columns.push({
        type: 'Feature',
        properties: { kind: 'birth', base: 0, height: births.length * PER_PERSON, id: place.id },
        geometry: shape,
      });
    if (graves.length > 0)
      columns.push({
        type: 'Feature',
        properties: {
          kind: 'grave',
          base: births.length * PER_PERSON,
          height: total * PER_PERSON,
          id: place.id,
        },
        geometry: shape,
      });
  }

  const birthYears = (payload?.persons ?? [])
    .map((person) => person.birthYear)
    .filter((value): value is number => typeof value === 'number');

  return {
    places: visible,
    lineage: { type: 'FeatureCollection', features: lineage },
    life: { type: 'FeatureCollection', features: life },
    columns: { type: 'FeatureCollection', features: columns },
    yearRange: [birthYears.length > 0 ? Math.min(...birthYears) : now - 100, now],
    farthestKm: Math.round(farthest * EARTH_KM_PER_DEGREE),
  };
}

/**
 * 一族の「本拠地」のまわり。いちばん人の多い場所から2,000km以内の場所だけで
 * 立体表示の視点を決める（海外の1点に引っぱられて、国内が小さくならないように）。
 */
export function homeRegion(places: VisiblePlace[]): LngLat[] {
  if (places.length === 0) return [];
  const heaviest = [...places].sort(
    (a, b) => b.births.length + b.graves.length - (a.births.length + a.graves.length),
  )[0]!;
  const home: LngLat = [heaviest.place.lng, heaviest.place.lat];
  return places
    .map((entry) => [entry.place.lng, entry.place.lat] as LngLat)
    .filter((point) => angularDistance(home, point) * EARTH_KM_PER_DEGREE < 2000);
}
