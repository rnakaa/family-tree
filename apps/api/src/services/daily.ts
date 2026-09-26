import { dailyStamp, jstParts, type Season, seasonOf, stampReward } from '@family-tree/plaza';
import { and, desc, eq } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { coinDay, grantCoins } from './coins.js';
import { economyConfig } from './economy-config.js';

/**
 * 毎日のスタンプカード（rnakaa/family-tree#23）。その日に初めてひろばに入ったときに1つ押す。
 * スタンプは、コインの台帳の「daily」の行そのもの（別の表は持たない）。7つでカードがそろい、
 * スタンプ帳に入って新しいカードになる。休んだ日があっても、やり直しにはしない。
 */

export interface DailyStatus {
  /** その日（1日の区切りは coinDay）。 */
  day: string;
  /** 今日のスタンプを、もう押した。 */
  claimed: boolean;
  /** いまのカードに押してあるスタンプの数（今日のぶんを含む。7ならカードがそろった）。 */
  stamps: number;
  /** スタンプ帳に入ったカードの数。 */
  cards: number;
  /** 続けて来た日数（見せるだけ。休んでも何も減らない）。 */
  streak: number;
  /** 今日のスタンプでもらえる（もらった）コイン。7つ目は、おまけが付く。 */
  reward: number;
  /** 7つ目のスタンプのおまけ（オーナーが変えられる、#30）。 */
  bonus: number;
  /** カードの絵柄（季節）。 */
  season: Season;
}

/** 'YYYY-MM-DD' の前の日。 */
function previousDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export async function dailyStatus(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<DailyStatus> {
  const day = coinDay(now);
  // スタンプのコインは、オーナーが変えられる（#30）。
  const config = await economyConfig(db);
  const rows = await db
    .selectDistinct({ day: schema.plazaCoinLedger.day })
    .from(schema.plazaCoinLedger)
    .where(
      and(eq(schema.plazaCoinLedger.userId, userId), eq(schema.plazaCoinLedger.reason, 'daily')),
    )
    .orderBy(desc(schema.plazaCoinLedger.day));
  const days = new Set(rows.map((row) => row.day));
  const claimed = days.has(day);
  // 今日より前に押したスタンプの数。今日のスタンプは、カードの (before % 7) + 1 番目。
  const before = claimed ? days.size - 1 : days.size;
  const position = (before % dailyStamp.bonusEvery) + 1;
  let streak = 0;
  for (
    let cursor = claimed ? day : previousDay(day);
    days.has(cursor);
    cursor = previousDay(cursor)
  ) {
    streak++;
  }
  return {
    day,
    claimed,
    stamps: claimed ? position : before % dailyStamp.bonusEvery,
    cards: Math.floor((claimed ? days.size : before) / dailyStamp.bonusEvery),
    streak,
    reward: stampReward(position, config),
    bonus: config.dailyStamp.bonus,
    season: seasonOf(jstParts(now).month),
  };
}

export interface DailyClaim extends DailyStatus {
  /** 今回もらったコイン（財布がいっぱいなら少ない）。 */
  delta: number;
  /** もう押してあった（別のタブで先に押したなど）。 */
  duplicate: boolean;
}

/**
 * 今日のスタンプを押す。1日1回で、同じ日の2回目は何もしない（2つのタブで同時に開いても1回分）。
 * 日付はサーバーが決める（画面の時計は信じない）。
 */
export async function claimDaily(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<DailyClaim> {
  const status = await dailyStatus(db, userId, now);
  if (status.claimed) return { ...status, delta: 0, duplicate: true };
  const change = await grantCoins(db, userId, status.reward, 'daily', {
    key: `daily:${userId}:${status.day}`,
    ref: `stamp-${status.stamps + 1}`,
    now,
  });
  return {
    ...(await dailyStatus(db, userId, now)),
    delta: change.duplicate ? 0 : change.delta,
    duplicate: change.duplicate,
  };
}
