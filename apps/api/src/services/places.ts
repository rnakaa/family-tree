import type { Locale, PlaceNames } from '@family-tree/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';

/**
 * 画面に出す地名（rnakaa/family-tree#16）。画面の言語の名前があればそれ、なければ登録したときの名前。
 */
export function placeName(
  place: { name: string; names?: PlaceNames | null },
  locale: Locale,
): string {
  return place.names?.[locale]?.trim() || place.name;
}

/** 場所の行の name を、画面の言語の名前にする。 */
export function localizePlace<T extends { name: string; names?: PlaceNames | null }>(
  place: T,
  locale: Locale,
): T {
  return { ...place, name: placeName(place, locale) };
}

/**
 * 地図に出す場所（要件 6章「地図表示」）。
 * 登録する場所は「出身地」と、あれば「墓地」の2つに絞っている。
 * 亡くなった場所・住まい・挙式の場所は、以前に入れた記録がDBに残っていても地図には出さない。
 * 人物の名前や写真は `/tree` の側が持っているので、ここでは場所と紐づけだけを返す。
 */
export const markerKinds = ['birth', 'grave'] as const;
export type MarkerKind = (typeof markerKinds)[number];

export interface PlaceMarker {
  kind: MarkerKind;
  personIds: string[];
  /** 寺社名や区画など、ピンを開いたときに出す補足。 */
  detail?: string | null;
}

export interface MappedPlace {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  markers: PlaceMarker[];
}

export async function buildPlaceMap(db: Database, locale: Locale): Promise<MappedPlace[]> {
  // 緯度経度が入っている場所だけが地図に出せる。
  const places = await db
    .select()
    .from(schema.places)
    .where(and(isNotNull(schema.places.lat), isNotNull(schema.places.lng)));
  if (places.length === 0) return [];

  const [persons, burials] = await Promise.all([
    db
      .select({ id: schema.persons.id, birthPlaceId: schema.persons.birthPlaceId })
      .from(schema.persons)
      .where(and(isNull(schema.persons.deletedAt), isNotNull(schema.persons.birthPlaceId))),
    // 消した人の墓所は地図に出さない。
    db
      .select({ burial: schema.burials })
      .from(schema.burials)
      .innerJoin(schema.persons, eq(schema.persons.id, schema.burials.personId))
      .where(and(isNotNull(schema.burials.placeId), isNull(schema.persons.deletedAt))),
  ]);

  const byPlace = new Map<string, PlaceMarker[]>();
  const add = (placeId: string | null | undefined, marker: PlaceMarker) => {
    if (!placeId) return;
    const list = byPlace.get(placeId);
    if (list) list.push(marker);
    else byPlace.set(placeId, [marker]);
  };

  for (const person of persons) add(person.birthPlaceId, { kind: 'birth', personIds: [person.id] });
  for (const { burial } of burials) {
    add(burial.placeId, {
      kind: 'grave',
      personIds: [burial.personId],
      detail: [burial.templeName, burial.section].filter(Boolean).join(' ') || null,
    });
  }

  return places
    .filter((place) => byPlace.has(place.id))
    .map((place) => ({
      id: place.id,
      name: placeName(place, locale),
      address: place.address,
      lat: place.lat!,
      lng: place.lng!,
      markers: byPlace.get(place.id) ?? [],
    }))
    .sort((a, b) => b.markers.length - a.markers.length || (a.id < b.id ? -1 : 1));
}
