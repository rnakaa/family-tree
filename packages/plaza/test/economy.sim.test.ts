import { describe, expect, it } from 'vitest';
import {
  amountIn,
  BOARD_GAMES_PER_DAY,
  boardGameReward,
  capped,
  DAILY_GAME_CAP,
  dailyStamp,
  type FishRarity,
  fishingRewards,
  pickPrize,
  prices,
  prizeCoins,
  stampReward,
  trolleyReward,
  trolleyRewards,
  wearPriceRange,
} from '../src/economy.js';
import { seededRandom } from '../src/random.js';

/**
 * コインのシミュレーション（rnakaa/family-tree#21）。3人を90日動かし、何日目に何が買えるかを見る。
 * 値段や報酬（src/economy.ts）を変えたら回し直し、出てきた表を docs/plaza-economy.md に貼る。
 *
 *   pnpm --filter @family-tree/plaza test economy.sim
 *
 * 使わずに貯めた場合の日数を見る（お店で使う人は、もっとかかる）。
 */

const DAYS = 90;

interface Day {
  /** スタンプ・実績など、ゲームの上限に数えないもの。 */
  free: number;
  /** ゲーム（上限で削る前）。 */
  game: number;
}

type Persona = (day: number, random: () => number) => Day;

/** 毎日来て、スタンプを押すだけ。 */
const visitor: Persona = (day) => ({ free: stampReward(day), game: 0 });

/** 対局1局。チェスかチェッカーを半々、勝ち4割・引き分け2割・負け4割。 */
function boardGame(random: () => number): number {
  const game = random() < 0.5 ? 'chess' : 'checkers';
  const roll = random();
  const result = roll < 0.4 ? 'win' : roll < 0.6 ? 'draw' : 'loss';
  return boardGameReward(game, result, 30);
}

/** トロッコ1回。1問ごとに8割で正解し、間違えたらそこで終わる。ゴールしたら宝箱を開ける。 */
function trolleyRun(random: () => number): number {
  let correct = 0;
  while (correct < 5 && random() < 0.8) correct++;
  let coins = trolleyReward(correct, 5);
  if (correct === 5 && pickPrize(random) === 'coins') coins += amountIn(prizeCoins, random);
  return coins;
}

/** 毎日3局指し、トロッコに2回乗る。 */
const player: Persona = (day, random) => {
  let game = 0;
  for (let i = 0; i < Math.min(3, BOARD_GAMES_PER_DAY); i++) game += boardGame(random);
  for (let i = 0; i < Math.min(2, trolleyRewards.runsPerDay); i++) game += trolleyRun(random);
  return { free: stampReward(day), game };
};

/**
 * 釣りの種類のたたき台（#35 で決める）：ふつう20・めずらしい12・レア8・エピック4・伝説1。
 * 1日に15匹釣り、釣れる割合は ふつう60%・めずらしい25%・レア10%・エピック4%・伝説1%。
 */
const species: Record<FishRarity, number> = {
  common: 20,
  uncommon: 12,
  rare: 8,
  epic: 4,
  legendary: 1,
};
const catchOdds: [FishRarity, number][] = [
  ['common', 0.6],
  ['uncommon', 0.25],
  ['rare', 0.1],
  ['epic', 0.04],
  ['legendary', 0.01],
];

/** 釣りばかりする人（スタンプも押す）。 */
function angler(): Persona {
  const caught = new Set<string>();
  return (day, random) => {
    let game = fishingRewards.dailyTarget;
    for (let i = 0; i < 15; i++) {
      let roll = random();
      let rarity: FishRarity = 'common';
      for (const [candidate, odds] of catchOdds) {
        rarity = candidate;
        roll -= odds;
        if (roll < 0) break;
      }
      const id = `${rarity}-${Math.floor(random() * species[rarity])}`;
      if (!caught.has(id)) {
        caught.add(id);
        game += fishingRewards.firstCatch[rarity];
      }
    }
    // 宝箱は、20日に1回くらい。
    if (random() < 0.05) game += amountIn(fishingRewards.treasure, random);
    return { free: stampReward(day), game };
  };
}

const goals = [
  { name: 'ふつうの服（いちばん安い）', price: wearPriceRange.common[0] },
  { name: 'ふつうの服（まん中）', price: 150 },
  { name: 'めずらしい服（いちばん安い）', price: wearPriceRange.uncommon[0] },
  { name: 'めずらしい服（まん中）', price: 450 },
  { name: '竿の2段目', price: prices.tackleTiers[1] },
  { name: '期間限定の品（まん中）', price: 1500 },
  { name: '景色チケット', price: prices.sceneryTicket },
  { name: '竿の4段目', price: prices.tackleTiers[3] },
  { name: '水槽の拡張（1回目）', price: prices.tankExpansions[0] },
];

interface Result {
  /** 日ごとの、その日にもらった量。 */
  daily: number[];
  /** 日ごとの、ゲームでもらった量（上限で削ったあと）。 */
  games: number[];
  /** 貯めた量（日の終わり）。 */
  saved: number[];
}

function simulate(persona: Persona, seed: number): Result {
  const random = seededRandom(seed);
  const result: Result = { daily: [], games: [], saved: [] };
  let saved = 0;
  for (let day = 1; day <= DAYS; day++) {
    const { free, game } = persona(day, random);
    const fromGames = capped(game, 0, DAILY_GAME_CAP);
    saved += free + fromGames;
    result.daily.push(free + fromGames);
    result.games.push(fromGames);
    result.saved.push(saved);
  }
  return result;
}

/** 貯めた量が price に届いた日（届かなければ null）。 */
function dayOf(result: Result, price: number): number | null {
  const index = result.saved.findIndex((amount) => amount >= price);
  return index < 0 ? null : index + 1;
}

const people = [
  { name: '毎日来るだけ', result: simulate(visitor, 1) },
  { name: '毎日3局とトロッコ2回', result: simulate(player, 2) },
  { name: '釣りばかり', result: simulate(angler(), 3) },
];

describe('コインのシミュレーション（90日）', () => {
  it('表を出す（docs/plaza-economy.md に貼る）', () => {
    const header = `| 品（値段） | ${people.map((person) => person.name).join(' | ')} |`;
    const line = `| --- | ${people.map(() => '---').join(' | ')} |`;
    const rows = goals.map(
      (goal) =>
        `| ${goal.name}（${goal.price.toLocaleString('en-US')}） | ${people
          .map((person) => {
            const day = dayOf(person.result, goal.price);
            return day === null ? '90日では届かない' : `${day}日目`;
          })
          .join(' | ')} |`,
    );
    const average = `| 1日の平均 | ${people
      .map((person) => Math.round(person.result.saved.at(-1)! / DAYS))
      .join(' | ')} |`;
    const most = `| いちばん多かった日 | ${people
      .map((person) => Math.max(...person.result.daily))
      .join(' | ')} |`;
    const total = `| 90日の合計 | ${people
      .map((person) => person.result.saved.at(-1)!.toLocaleString('en-US'))
      .join(' | ')} |`;
    console.log(['', header, line, ...rows, average, most, total, ''].join('\n'));
    expect(rows).toHaveLength(goals.length);
  });

  it('毎日来るだけの人は、1週間で約190もらえる', () => {
    const visitorResult = people[0]!.result;
    expect(visitorResult.saved[6]).toBe(dailyStamp.coins * 7 + dailyStamp.bonus);
  });

  it('毎日来るだけでも、ふつうの服は1週間、めずらしい服は2週間ほどで買える', () => {
    const visitorResult = people[0]!.result;
    expect(dayOf(visitorResult, 150)).toBeLessThanOrEqual(7);
    expect(dayOf(visitorResult, wearPriceRange.uncommon[0])).toBeLessThanOrEqual(14);
    expect(dayOf(visitorResult, 450)).toBeLessThanOrEqual(21);
  });

  it('水槽の拡張は、よく遊ぶ人でも2〜3か月かかる（「高い」感じを保つ）', () => {
    const day = dayOf(people[1]!.result, prices.tankExpansions[0]);
    expect(day).not.toBeNull();
    expect(day!).toBeGreaterThanOrEqual(50);
    expect(day!).toBeLessThanOrEqual(90);
  });

  it('ゲームでもらえるのは1日200まで。どんな日でも、合計は1日270を超えない', () => {
    for (const person of people) {
      expect(Math.max(...person.result.games)).toBeLessThanOrEqual(DAILY_GAME_CAP);
      expect(Math.max(...person.result.daily)).toBeLessThanOrEqual(
        DAILY_GAME_CAP + dailyStamp.coins + dailyStamp.bonus,
      );
    }
  });
});
