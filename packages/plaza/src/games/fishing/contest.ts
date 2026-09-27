/**
 * 釣りの勝負（rnakaa/family-tree#41）。決めた時間のあいだに釣った魚の、重さの合計で勝ち負けを決める。
 * はずれ（長靴など）と宝箱は数えない。重さが同じなら、いちばん長い魚で決め、それも同じなら引き分け。
 */

/** 勝負の長さ。 */
export const CONTEST_MS = 3 * 60_000;

export interface ContestScore {
  /** 釣った魚の重さの合計（g）。 */
  weight: number;
  /** 釣った魚の数。 */
  count: number;
  /** いちばん長い魚（cm）。 */
  biggest: number;
}

export interface FishingContest {
  /** 終わる時刻（ミリ秒）。 */
  endsAt: number;
  scores: Record<string, ContestScore>;
  over: boolean;
  /** 勝った人。引き分けと、終わる前は null。 */
  winner: string | null;
}

export function emptyScore(): ContestScore {
  return { weight: 0, count: 0, biggest: 0 };
}

/** 魚を1匹足した点数。 */
export function addCatch(
  score: ContestScore,
  fish: { weight: number; length: number },
): ContestScore {
  return {
    weight: score.weight + fish.weight,
    count: score.count + 1,
    biggest: Math.max(score.biggest, fish.length),
  };
}

/** 勝った人（重さの合計 → いちばん長い魚）。並んだら null（引き分け）。 */
export function contestWinner(scores: Record<string, ContestScore>): string | null {
  const ranked = Object.entries(scores).sort(
    ([, a], [, b]) => b.weight - a.weight || b.biggest - a.biggest,
  );
  const [first, second] = ranked;
  if (!first) return null;
  if (second && second[1].weight === first[1].weight && second[1].biggest === first[1].biggest) {
    return null;
  }
  return first[0];
}
