import {
  type BirthdayCandidate,
  decorFor,
  jstParts,
  type PlazaDecor,
  type SceneryVariant,
  sceneryLook,
} from '@family-tree/plaza';
import { displayName, type Locale } from '@family-tree/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { activeEffect } from './effects.js';

/**
 * ひろばの今日の飾り（rnakaa/family-tree#10）。季節と、生きている家族の誕生日。
 * 亡くなった方（生きていない・亡くなった日がある）は、はじめから数に入れない。
 */
export async function plazaDecor(db: Database, now: Date, locale: Locale): Promise<PlazaDecor> {
  const { month } = jstParts(now);
  const persons = schema.persons;
  const rows = await db
    .select({
      id: persons.id,
      familyName: persons.familyName,
      givenName: persons.givenName,
      familyKana: persons.familyKana,
      givenKana: persons.givenKana,
      familyRomaji: persons.familyRomaji,
      givenRomaji: persons.givenRomaji,
      nameVariants: persons.nameVariants,
      birthDate: persons.birthDate,
      deathDate: persons.deathDate,
      isLiving: persons.isLiving,
      userId: schema.user.id,
    })
    .from(persons)
    .leftJoin(schema.user, eq(schema.user.personId, persons.id))
    .where(
      and(
        isNull(persons.deletedAt),
        eq(persons.isLiving, true),
        isNull(persons.deathDate),
        sql`(${persons.birthDate}->>'month')::int = ${month}`,
      ),
    );
  const candidates: BirthdayCandidate[] = rows.map((row) => ({
    personId: row.id,
    name:
      displayName(
        {
          family: row.familyName,
          given: row.givenName,
          familyKana: row.familyKana,
          givenKana: row.givenKana,
          familyRomaji: row.familyRomaji,
          givenRomaji: row.givenRomaji,
          formerFamilyNames: [],
          aliases: [],
          variants: row.nameVariants ?? [],
        },
        { locale, givenOnly: true },
      ) || '?',
    userId: row.userId,
    birthDate: row.birthDate,
    isLiving: row.isLiving,
    deathDate: row.deathDate,
  }));
  const decor = decorFor(now, candidates);
  // ひろば全体にかかっている効き目（#28）。景色チケットなら、季節と夕方を差しかえる。
  const effect = await activeEffect(db, now);
  if (effect?.kind === 'scenery' && effect.variant in sceneryLook) {
    const look = sceneryLook[effect.variant as SceneryVariant];
    return { ...decor, season: look.season, evening: look.evening, effect };
  }
  return { ...decor, effect };
}
