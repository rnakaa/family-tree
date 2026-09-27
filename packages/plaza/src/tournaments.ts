import type { DuelGame } from './duels.js';

/**
 * トーナメント（rnakaa/family-tree#42）。ひろばの掲示板で参加者を集め、人数がそろったら開催が決まる。
 * 勝ち抜き戦。組み合わせはくじで決め、人数が2・4・8…でなければ、不戦勝の枠を作る。
 * ここには、画面とサーバーが同じ答えを出す決めごと（人数・組み合わせ・勝ち上がり）を置く。
 */

/** 開けるゲーム（対決と同じ：チェッカー・チェス・釣りの勝負）。 */
export type TournamentGame = DuelGame;

/** 決まる人数（2人なら、決勝だけ）。 */
export const TOURNAMENT_MIN_SIZE = 2;
export const TOURNAMENT_MAX_SIZE = 8;
/** 開く日時の候補は、3つまで。 */
export const TOURNAMENT_MAX_CANDIDATES = 3;
/** 人数が集まらなければ、14日で消える。 */
export const TOURNAMENT_RECRUIT_MS = 14 * 24 * 60 * 60_000;
/** ひとことの長さ。 */
export const TOURNAMENT_NOTE_MAX = 200;

/**
 * 試合の進め方：
 * - gathering：決めた日時に、みんなで集まって遊ぶ（来なければ15分で、来た方の勝ち）
 * - deadline：各回戦を期限までに、それぞれ遊ぶ（期限までに遊ばなければ、来た方の勝ち）
 */
export const tournamentModes = ['gathering', 'deadline'] as const;
export type TournamentMode = (typeof tournamentModes)[number];
/** みんなで集まるとき、来ない人を待つ時間。 */
export const GATHERING_WAIT_MS = 15 * 60_000;
/** それぞれ遊ぶときの、1回戦ごとの期限（時間）。 */
export const deadlineHours = [24, 48, 72] as const;

/** 募集中・開催決定・開催中・終わった・取り消した・集まらずに消えた。 */
export type TournamentState =
  | 'recruiting'
  | 'decided'
  | 'running'
  | 'finished'
  | 'cancelled'
  | 'expired';

/** 組み合わせの表の、1試合。 */
export interface BracketMatch {
  round: number;
  slot: number;
  /** 2人（まだ決まっていない・不戦勝の枠は null）。 */
  players: [string | null, string | null];
  winner: string | null;
  /** まだ・遊べる・終わった・不戦勝。 */
  state: 'waiting' | 'open' | 'done' | 'bye';
  /** 遊べる期限（遊べるようになってから）。 */
  deadline: string | null;
  /** 試合の部屋に来た人（期限が来たとき、来た方の勝ちにする）。 */
  came: string[];
}

/** 人数に合う、組み合わせの表の大きさ（2・4・8）。 */
export function bracketSize(entrants: number): number {
  let size = 2;
  while (size < entrants) size *= 2;
  return size;
}

/** 回戦の数。 */
export function roundCount(entrants: number): number {
  return Math.log2(bracketSize(entrants));
}

/**
 * シードの並び（1回戦の上から）。1位と最下位、2位と下から2番目…が当たるように並べる。
 * 不戦勝の枠（人数より大きいシード）は、上のシードの相手になるので、枠どうしは当たらない。
 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, next - seed]);
  }
  return order;
}

/**
 * くじで組み合わせを作る。1回戦の2人ずつの組（不戦勝の枠は null）を返す。
 * random は画面とサーバーで同じ答えにしたいときに渡す（テスト）。
 */
export function drawBracket(
  entrants: readonly string[],
  random: () => number = Math.random,
): [string | null, string | null][] {
  const shuffled = [...entrants];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const pick = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[pick]] = [shuffled[pick]!, shuffled[index]!];
  }
  const size = bracketSize(entrants.length);
  const order = seedOrder(size);
  const pairs: [string | null, string | null][] = [];
  for (let index = 0; index < size; index += 2) {
    pairs.push([shuffled[order[index]! - 1] ?? null, shuffled[order[index + 1]! - 1] ?? null]);
  }
  return pairs;
}

/** その試合の勝者が、次に入る試合（回戦・位置・上下のどちらか）。決勝なら null。 */
export function nextSlot(
  match: { round: number; slot: number },
  rounds: number,
): { round: number; slot: number; side: 0 | 1 } | null {
  if (match.round >= rounds) return null;
  return {
    round: match.round + 1,
    slot: Math.floor(match.slot / 2),
    side: (match.slot % 2) as 0 | 1,
  };
}

/**
 * 候補の日時のうち、来られる人がいちばん多いもの（同じなら早い方）の番号。
 * available は、参加者ごとの「来られる候補の番号」。
 */
export function bestCandidate(
  candidates: number,
  available: readonly (readonly number[])[],
): number {
  let best = 0;
  let bestCount = -1;
  for (let index = 0; index < candidates; index++) {
    const count = available.filter((list) => list.includes(index)).length;
    if (count > bestCount) {
      best = index;
      bestCount = count;
    }
  }
  return best;
}

/** 掲示板に出す、トーナメント1つ。 */
export interface TournamentView {
  id: string;
  game: TournamentGame;
  /** 決まる人数。 */
  size: number;
  mode: TournamentMode;
  /** それぞれ遊ぶときの、1回戦ごとの期限（時間）。 */
  roundHours: number;
  note: string;
  organizer: { id: string; name: string };
  /** 開く日時の候補（ISO）。 */
  candidates: string[];
  state: TournamentState;
  /** 決まった日時（開催決定のあと）。 */
  startsAt: string | null;
  createdAt: string;
  /** 人数が集まらなければ消える時刻。 */
  expiresAt: string;
  entrants: { id: string; name: string; available: number[] }[];
  /** 組み合わせの表（開催決定のあと）。 */
  matches: (BracketMatch & { id: string })[];
  winner: { id: string; name: string } | null;
}

/** 貼り出すときに決めること。 */
export interface TournamentInput {
  game: TournamentGame;
  size: number;
  mode: TournamentMode;
  roundHours: number;
  note: string;
  /** 開く日時の候補（ISO、1〜3個）。 */
  candidates: string[];
}
