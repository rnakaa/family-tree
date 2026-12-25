import type { AmbiguousDate, Locale } from '@family-tree/shared';
import { asc, eq, isNull, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { placeName as nameOfPlace } from './places.js';

/**
 * 一族の出来事を年順に並べる（要件 6章「年表表示」）。
 * 人物の名前や写真は `/tree` の側が持っているので、ここでは出来事だけを返す。
 */
export const timelineKinds = [
  'birth',
  'death',
  'marriage',
  'separation',
  'education',
  'occupation',
  'residence',
  'certification',
  'other',
] as const;
export type TimelineKind = (typeof timelineKinds)[number];

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  date: AmbiguousDate;
  /** 並べ替え用（YYYYMMDD）。同じ年の中でも月日が分かるものを先に置く。 */
  sort: number;
  /** 関わった人。婚姻は2人、それ以外は1人。 */
  personIds: string[];
  /** 学歴・職歴などの見出し。 */
  title?: string | null;
  placeName?: string | null;
  /** 離婚・死別の別。 */
  reason?: string | null;
}

function sortKey(date: AmbiguousDate): number {
  return date.year * 10000 + (date.month ?? 0) * 100 + (date.day ?? 0);
}

export async function buildTimeline(db: Database, locale: Locale): Promise<TimelineEvent[]> {
  const [persons, unions, facts, places] = await Promise.all([
    db
      .select({
        id: schema.persons.id,
        birthDate: schema.persons.birthDate,
        deathDate: schema.persons.deathDate,
        birthPlaceId: schema.persons.birthPlaceId,
        deathPlaceId: schema.persons.deathPlaceId,
      })
      .from(schema.persons)
      .where(isNull(schema.persons.deletedAt)),
    db
      .select({
        id: schema.unions.id,
        partnerAId: schema.unions.partnerAId,
        partnerBId: schema.unions.partnerBId,
        startDate: schema.unions.startDate,
        endDate: schema.unions.endDate,
        endReason: schema.unions.endReason,
        ceremonyPlaceId: schema.unions.ceremonyPlaceId,
      })
      .from(schema.unions)
      .where(isNull(schema.unions.deletedAt)),
    // 消した人の出来事は年表に残さない。
    db
      .select({ fact: schema.personFacts })
      .from(schema.personFacts)
      .innerJoin(schema.persons, eq(schema.persons.id, schema.personFacts.personId))
      .where(isNull(schema.persons.deletedAt))
      .orderBy(asc(schema.personFacts.fromSort)),
    db
      .select({ id: schema.places.id, name: schema.places.name, names: schema.places.names })
      .from(schema.places),
  ]);

  const placeName = new Map(places.map((place) => [place.id, nameOfPlace(place, locale)]));
  const events: TimelineEvent[] = [];

  for (const person of persons) {
    if (person.birthDate) {
      events.push({
        id: `birth:${person.id}`,
        kind: 'birth',
        date: person.birthDate,
        sort: sortKey(person.birthDate),
        personIds: [person.id],
        placeName: person.birthPlaceId ? (placeName.get(person.birthPlaceId) ?? null) : null,
      });
    }
    if (person.deathDate) {
      events.push({
        id: `death:${person.id}`,
        kind: 'death',
        date: person.deathDate,
        sort: sortKey(person.deathDate),
        personIds: [person.id],
        placeName: person.deathPlaceId ? (placeName.get(person.deathPlaceId) ?? null) : null,
      });
    }
  }

  // 消された人は外す。残った人の出来事としては出す。
  const present = new Set(persons.map((person) => person.id));
  for (const union of unions) {
    const partners = [union.partnerAId, union.partnerBId].filter(
      (id): id is string => !!id && present.has(id),
    );
    if (partners.length === 0) continue;
    if (union.startDate) {
      events.push({
        id: `marriage:${union.id}`,
        kind: 'marriage',
        date: union.startDate,
        sort: sortKey(union.startDate),
        personIds: partners,
        placeName: union.ceremonyPlaceId ? (placeName.get(union.ceremonyPlaceId) ?? null) : null,
      });
    }
    if (union.endDate && union.endReason) {
      events.push({
        id: `separation:${union.id}`,
        kind: 'separation',
        date: union.endDate,
        sort: sortKey(union.endDate),
        personIds: partners,
        reason: union.endReason,
      });
    }
  }

  for (const { fact } of facts) {
    if (!fact.fromDate) continue;
    const kind = (timelineKinds as readonly string[]).includes(fact.kind)
      ? (fact.kind as TimelineKind)
      : 'other';
    events.push({
      id: `fact:${fact.id}`,
      kind,
      date: fact.fromDate,
      sort: sortKey(fact.fromDate),
      personIds: [fact.personId],
      title: fact.title,
      placeName: fact.placeId ? (placeName.get(fact.placeId) ?? null) : null,
    });
  }

  // 同じ年の中では、月日が分かっているものを先に。最後はIDで固定して並びをぶらさない。
  events.sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1));
  return events;
}

/** 年表の最初と最後の年。目盛りを引くのに使う。 */
export async function timelineRange(
  db: Database,
): Promise<{ from: number | null; to: number | null }> {
  const rows = await db.execute<{ from: number | null; to: number | null }>(sql`
    select
      min(y) filter (where y is not null) as from,
      max(y) filter (where y is not null) as to
    from (
      select (birth_date->>'year')::int as y from persons where deleted_at is null
      union all
      select (death_date->>'year')::int from persons where deleted_at is null
      union all
      select (start_date->>'year')::int from unions where deleted_at is null
    ) as years
  `);
  return { from: rows[0]?.from ?? null, to: rows[0]?.to ?? null };
}
