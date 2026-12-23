import { eq, sql } from 'drizzle-orm';
import { type Executor, schema } from '../db/index.js';

/**
 * ディープライン（#61）の、アカウントごとの設定。いまは「道具を全部持つ」人の一覧だけ
 * （ひろばを見せるデモ用。`create-user` の USER_DEEP_LINE_GEAR=1 で足す）。
 * plaza_config の key = 'deep_line' の1行に、{ fullGear: [ユーザーのid] } で置く。
 * ゲームの記録そのものは、まだ端末に保存している（ひろばとつなぐのは #61 の 8）。
 */
const KEY = 'deep_line';

function fullGearOf(value: Record<string, unknown> | undefined): string[] {
  const list = value?.fullGear;
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
}

export async function deepLineSettings(
  db: Executor,
  userId: string,
): Promise<{ fullGear: boolean }> {
  const [row] = await db
    .select({ value: schema.plazaConfig.value })
    .from(schema.plazaConfig)
    .where(eq(schema.plazaConfig.key, KEY))
    .limit(1);
  return { fullGear: fullGearOf(row?.value).includes(userId) };
}

/** 道具を全部持たせる（流し直しても同じ）。 */
export async function grantFullGear(db: Executor, userId: string): Promise<void> {
  const config = schema.plazaConfig;
  await db
    .insert(config)
    .values({ key: KEY, value: { fullGear: [userId] } })
    .onConflictDoUpdate({
      target: config.key,
      set: {
        value: sql`jsonb_set(${config.value}, '{fullGear}', (
          select coalesce(jsonb_agg(distinct id), '[]'::jsonb)
          from jsonb_array_elements_text(coalesce(${config.value}->'fullGear', '[]'::jsonb) || ${JSON.stringify([userId])}::jsonb) as id
        ))`,
      },
    });
}
