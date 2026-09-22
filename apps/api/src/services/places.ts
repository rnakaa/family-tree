import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';

/**
 * 地図に出す場所（要件 6章「地図表示（出生地・居住地・墓所をピンで表示）」）。
 * 人物の名前や写真は `/tree` の側が持っているので、ここでは場所と紐づけだけを返す。
 */
export const markerKinds = ['birth', 'death', 'residence', 'grave', 'ceremony'] as const;
export type MarkerKind = (typeof markerKinds)[number];

export interface PlaceMarker {
  kind: MarkerKind;
  personIds: string[];
  /** 寺社名や期間など、ピンを開いたときに出す補足。 */
  detail?: string | null;
  fromYear?: number | null;
  toYear?: number | null;
}

export interface MappedPlace {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  markers: PlaceMarker[];
}

export async function buildPlaceMap(db: Database): Promise<MappedPlace[]> {
  // 緯度経度が入っている場所だけが地図に出せる。
  const places = await db
    .select()
    .from(schema.places)
    .where(and(isNotNull(schema.places.lat), isNotNull(schema.places.lng)));
  if (places.length === 0) return [];

  const [persons, residences, burials, unions] = await Promise.all([
    db
      .select({
        id: schema.persons.id,
        birthPlaceId: schema.persons.birthPlaceId,
        deathPlaceId: schema.persons.deathPlaceId,
      })
      .from(schema.persons)
      .where(isNull(schema.persons.deletedAt)),
    // 消した人の住まいや墓所は地図に出さない。
    db
      .select({
        personId: schema.personFacts.personId,
        placeId: schema.personFacts.placeId,
        title: schema.personFacts.title,
        fromDate: schema.personFacts.fromDate,
        toDate: schema.personFacts.toDate,
      })
      .from(schema.personFacts)
      .innerJoin(schema.persons, eq(schema.persons.id, schema.personFacts.personId))
      .where(
        and(
          eq(schema.personFacts.kind, 'residence'),
          isNotNull(schema.personFacts.placeId),
          isNull(schema.persons.deletedAt),
        ),
      ),
    db
      .select({ burial: schema.burials })
      .from(schema.burials)
      .innerJoin(schema.persons, eq(schema.persons.id, schema.burials.personId))
      .where(and(isNotNull(schema.burials.placeId), isNull(schema.persons.deletedAt))),
    db
      .select({
        id: schema.unions.id,
        partnerAId: schema.unions.partnerAId,
        partnerBId: schema.unions.partnerBId,
        ceremonyPlaceId: schema.unions.ceremonyPlaceId,
      })
      .from(schema.unions)
      .where(and(isNull(schema.unions.deletedAt), isNotNull(schema.unions.ceremonyPlaceId))),
  ]);

  const byPlace = new Map<string, PlaceMarker[]>();
  const add = (placeId: string | null | undefined, marker: PlaceMarker) => {
    if (!placeId) return;
    const list = byPlace.get(placeId);
    if (list) list.push(marker);
    else byPlace.set(placeId, [marker]);
  };

  for (const person of persons) {
    add(person.birthPlaceId, { kind: 'birth', personIds: [person.id] });
    add(person.deathPlaceId, { kind: 'death', personIds: [person.id] });
  }
  for (const residence of residences) {
    add(residence.placeId, {
      kind: 'residence',
      personIds: [residence.personId],
      detail: residence.title,
      fromYear: residence.fromDate?.year ?? null,
      toYear: residence.toDate?.year ?? null,
    });
  }
  for (const { burial } of burials) {
    add(burial.placeId, {
      kind: 'grave',
      personIds: [burial.personId],
      detail: [burial.templeName, burial.section].filter(Boolean).join(' ') || null,
    });
  }
  for (const union of unions) {
    const partners = [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
    if (partners.length > 0) add(union.ceremonyPlaceId, { kind: 'ceremony', personIds: partners });
  }

  return places
    .filter((place) => byPlace.has(place.id))
    .map((place) => ({
      id: place.id,
      name: place.name,
      address: place.address,
      lat: place.lat!,
      lng: place.lng!,
      markers: byPlace.get(place.id) ?? [],
    }))
    .sort((a, b) => b.markers.length - a.markers.length || (a.id < b.id ? -1 : 1));
}
