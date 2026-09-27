import { defaultEconomyConfig, type EconomyConfig, economyConfigLimits } from '@family-tree/plaza';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthUser } from '../auth.js';
import { type Database, type Executor, getDb, schema } from '../db/index.js';
import { recordAudit } from './audit.js';

/**
 * ひろばの経済の設定（rnakaa/family-tree#30）。オーナーが画面から変えた報酬・1日の上限・値段の倍率。
 * 保存したものを economy.ts の既定の値に重ねて使う。何度も読むので、少しのあいだ覚えておく。
 */

const CONFIG_KEY = 'economy';
/** 覚えておく時間（別のプロセスで変えても、これだけたてば効く）。 */
const CACHE_MS = 5000;

const [rewardMin, rewardMax] = economyConfigLimits.reward;
const [dailyMin, dailyMax] = economyConfigLimits.dailyGame;
const [perDayMin, perDayMax] = economyConfigLimits.perDay;
const [scaleMin, scaleMax] = economyConfigLimits.priceScale;

const reward = z.int().min(rewardMin).max(rewardMax);
const perDay = z.int().min(perDayMin).max(perDayMax);
const scale = z.int().min(scaleMin).max(scaleMax);
const results = z.object({ win: reward, draw: reward, loss: reward });

/** 画面から変える設定の形と範囲。 */
export const economyConfigSchema = z.object({
  dailyStamp: z.object({ coins: reward, bonus: reward }),
  board: z.object({ chess: results, checkers: results }),
  trolley: z.object({ perCorrect: reward, allCorrectBonus: reward }),
  caps: z.object({
    dailyGame: z.int().min(dailyMin).max(dailyMax),
    boardGamesPerDay: perDay,
    sameOpponentPerDay: perDay,
    trolleyRunsPerDay: perDay,
  }),
  // 釣り道具（#35）の倍率は、あとから足した。前に保存した設定には無いので、無ければ 100。
  priceScale: z.object({ wear: scale, bait: scale, tackle: scale.default(100), special: scale }),
}) satisfies z.ZodType<EconomyConfig>;

let cache: { value: EconomyConfig; at: number } | null = null;

/**
 * 保存してあるものを、既定の値に重ねる。形の合わないまとまり（古い形など）は既定の値のまま。
 */
function merge(stored: unknown): EconomyConfig {
  if (!stored || typeof stored !== 'object') return defaultEconomyConfig;
  const saved = stored as Record<string, unknown>;
  const sections = economyConfigSchema.shape;
  const result = { ...defaultEconomyConfig } as Record<keyof EconomyConfig, unknown>;
  for (const key of Object.keys(sections) as (keyof EconomyConfig)[]) {
    const parsed = sections[key].safeParse(saved[key]);
    if (parsed.success) result[key] = parsed.data;
  }
  return result as EconomyConfig;
}

/** いまの経済の設定（変えていなければ既定の値）。 */
export async function economyConfig(db: Executor = getDb()): Promise<EconomyConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const [row] = await db
    .select({ value: schema.plazaConfig.value })
    .from(schema.plazaConfig)
    .where(eq(schema.plazaConfig.key, CONFIG_KEY));
  const value = merge(row?.value);
  cache = { value, at: Date.now() };
  return value;
}

/** 覚えていた設定を捨てる（変えた直後・テスト）。 */
export function forgetEconomyConfig(): void {
  cache = null;
}

/** 経済の設定を変える。前と後を監査ログに残す。 */
export async function saveEconomyConfig(
  db: Database,
  actor: Pick<AuthUser, 'id' | 'name'>,
  input: EconomyConfig,
): Promise<EconomyConfig> {
  forgetEconomyConfig();
  const before = await economyConfig(db);
  await db
    .insert(schema.plazaConfig)
    .values({ key: CONFIG_KEY, value: { ...input }, updatedBy: actor.id })
    .onConflictDoUpdate({
      target: schema.plazaConfig.key,
      set: { value: { ...input }, updatedBy: actor.id, updatedAt: new Date() },
    });
  forgetEconomyConfig();
  const after = await economyConfig(db);
  await recordAudit(db, actor, {
    action: 'update',
    entityType: 'plaza_config',
    entityId: CONFIG_KEY,
    before,
    after,
  });
  return after;
}
