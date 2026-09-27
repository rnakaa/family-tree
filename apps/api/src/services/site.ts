import { DEFAULT_FAMILY_NAME, familyNameFor, type Locale } from '@family-tree/shared';
import { type Database, getDb, schema } from '../db/index.js';
import { env } from '../env.js';

/**
 * メールや招待の画面に出す一族の名前（rnakaa/family-tree#16）。
 * オーナーが設定で決めた名前を使う。まだ決めていなければ環境変数 FAMILY_NAME、
 * それも既定のままなら、受け取る人の言語の既定の名前にする。
 */
export async function siteFamilyName(locale: Locale, db: Database = getDb()): Promise<string> {
  const [row] = await db
    .select({ familyName: schema.appSettings.familyName })
    .from(schema.appSettings)
    .limit(1);
  const chosen =
    row?.familyName && row.familyName !== DEFAULT_FAMILY_NAME ? row.familyName : env().FAMILY_NAME;
  return familyNameFor(chosen, locale);
}
