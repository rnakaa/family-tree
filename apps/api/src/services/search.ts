import {
  displayName,
  type Locale,
  normalizeForSearch,
  type SearchResult,
} from '@family-tree/shared';
import { and, desc, isNull, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { unnamed } from '../i18n/text.js';
import { mediaUrl } from './storage.js';

/**
 * 名前検索（要件 6章）。ひらがな・カタカナ・ローマ字・旧姓・呼ばれ方のどれでもヒットする。
 * 正規化した検索文字列に対して pg_trgm のあいまい一致をかける。
 */
export async function searchPersons(
  db: Database,
  query: string,
  locale: Locale,
  limit = 20,
): Promise<SearchResult[]> {
  const needle = normalizeForSearch(query);
  if (!needle) return [];
  // 前方・部分一致は 0.95 固定、それ以外は trigram の類似度で並べる。
  const score = sql<number>`greatest(
    similarity(${schema.persons.searchText}, ${needle}),
    case when position(${needle} in ${schema.persons.searchText}) > 0 then 0.95 else 0 end
  )`;
  const rows = await db
    .select({
      id: schema.persons.id,
      familyName: schema.persons.familyName,
      givenName: schema.persons.givenName,
      familyKana: schema.persons.familyKana,
      givenKana: schema.persons.givenKana,
      familyRomaji: schema.persons.familyRomaji,
      givenRomaji: schema.persons.givenRomaji,
      calledBy: schema.persons.calledBy,
      nameVariants: schema.persons.nameVariants,
      birthDate: schema.persons.birthDate,
      deathDate: schema.persons.deathDate,
      isLiving: schema.persons.isLiving,
      storageKey: schema.photos.storageKey,
      score,
    })
    .from(schema.persons)
    .leftJoin(schema.photos, sql`${schema.photos.id} = ${schema.persons.avatarPhotoId}`)
    .where(
      and(
        isNull(schema.persons.deletedAt),
        sql`(
          ${schema.persons.searchText} % ${needle}
          or position(${needle} in ${schema.persons.searchText}) > 0
        )`,
      ),
    )
    .orderBy(desc(score))
    .limit(limit);

  return rows.map((row) => {
    const names = {
      family: row.familyName,
      given: row.givenName,
      familyKana: row.familyKana,
      givenKana: row.givenKana,
      familyRomaji: row.familyRomaji,
      givenRomaji: row.givenRomaji,
      calledBy: row.calledBy,
      variants: row.nameVariants ?? [],
    };
    const years = [row.birthDate?.year, row.deathDate?.year];
    const secondary =
      years[0] || years[1] ? `${years[0] ?? ''}–${row.isLiving ? '' : (years[1] ?? '')}` : null;
    return {
      personId: row.id,
      display: displayName(names, { locale }) || unnamed(locale),
      secondary,
      avatarUrl: row.storageKey ? mediaUrl(row.storageKey, { width: 96, fill: true }) : null,
      score: Number(row.score ?? 0),
    };
  });
}
