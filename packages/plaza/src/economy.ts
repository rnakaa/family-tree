/**
 * ひろばのコインの決めごと（rnakaa/family-tree#21）。値段・報酬・上限・当たり方は、すべてここで決める。
 * 考え方と、数字を決めたわけは docs/plaza-economy.md にある。
 * 数字を変えたら、シミュレーション（test/economy.sim.test.ts）を回し直し、文書の表も貼りかえる。
 *
 * 基本の考え：
 * 1. コインは人から人へ渡せない（贈れるのは品物だけ）
 * 2. 入る道には上限を付け、出ていく道をいつも用意する
 * 3. ゲームの報酬は、難しさと遊んだ長さで決め、1日の上限を付ける
 * 4. いちばんレアな品（エピック）は売らない
 * 5. 消えもの（エサ・花火・景色チケット・おみくじ）で、たまったコインがゆっくり出ていく
 */

/** 財布に入る上限。 */
export const WALLET_MAX = 99_999;

/** 品物のレア度（低い順）。期間限定（limited）は、これとは別の印。 */
export const itemRarities = ['common', 'uncommon', 'rare', 'epic'] as const;
export type ItemRarity = (typeof itemRarities)[number];

/** 魚のレア度（エピックの上に、伝説がある）。 */
export const fishRarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export type FishRarity = (typeof fishRarities)[number];

/* 入る道 ------------------------------------------------------------------ */

/** 毎日のスタンプ（#23）。7個目のスタンプで、おまけが付く。 */
export const dailyStamp = { coins: 20, bonusEvery: 7, bonus: 50 } as const;

/** 対局の報酬（勝ち・引き分け・負け）。すぐ終わった対局（投げ出しなど）には出さない。 */
export const boardGameRewards = {
  chess: { win: 40, draw: 20, loss: 10, minMoves: 10 },
  checkers: { win: 30, draw: 15, loss: 8, minMoves: 8 },
} as const;
export type BoardGame = keyof typeof boardGameRewards;
export type GameResult = 'win' | 'draw' | 'loss';

/** 報酬が出る対局は1日にこれだけ。同じ相手とは、これだけ（なれあいを防ぐ）。 */
export const BOARD_GAMES_PER_DAY = 5;
export const SAME_OPPONENT_PER_DAY = 2;

/** トロッコ：正解1問ごとに少し、全問正解でおまけ。 */
export const trolleyRewards = { perCorrect: 3, allCorrectBonus: 10, runsPerDay: 5 } as const;

/** 釣り（#35）。初めて釣った種類は一度きり。お題と宝箱は1日1回。 */
export const fishingRewards = {
  firstCatch: { common: 10, uncommon: 25, rare: 60, epic: 150, legendary: 400 },
  dailyTarget: 30,
  treasure: { min: 50, max: 200, perDay: 1 },
  /** 大物を釣り上げるのを手伝った人へのおまけ（#36）。 */
  helpBonus: 10,
} as const satisfies {
  firstCatch: Record<FishRarity, number>;
  dailyTarget: number;
  treasure: { min: number; max: number; perDay: number };
  helpBonus: number;
};

/** 対決（#41）：申し込みを受けた側に、少しだけおまけ。報酬そのものは対局と同じ。 */
export const DUEL_ACCEPT_BONUS = 5;

/** トーナメント（#42）。報酬が出るのは月2回まで。 */
export const tournamentRewards = {
  winner: 300,
  runnerUp: 150,
  semifinal: 75,
  entry: 20,
  perMonth: 2,
} as const;

/** 実績（#29）の段階ごとの報酬。どれも一度きり（銅・銀・金・虹）。 */
export const achievementReward = { bronze: 10, silver: 50, gold: 150, rainbow: 500 } as const;

/** 宝探しなど（#47）。1日1回。 */
export const treasureHunt = { min: 5, max: 20, perDay: 1 } as const;

/**
 * ゲーム（対局・トロッコ・釣り・対決・宝探し）でもらえる、1日の合計の上限。
 * 超えても、実績の進み具合は数える。スタンプ・実績・トーナメントは、この上限に数えない。
 */
export const DAILY_GAME_CAP = 200;

/** 上限の組。`game` は DAILY_GAME_CAP に数える。 */
export type CapGroup = 'game' | 'none';

/** 今日もらった量から、上限を超えないように削った量。 */
export function capped(amount: number, earnedToday: number, cap: number = DAILY_GAME_CAP): number {
  return Math.max(0, Math.min(Math.floor(amount), cap - earnedToday));
}

/* オーナーが変えられる数（#30） ------------------------------------------- */

/**
 * 報酬・1日の上限・値段の倍率のうち、オーナーが画面から変えられるもの（#30）。
 * 変えていなければ、この上の決めごとの値（defaultEconomyConfig）になる。
 * 出回りすぎに気づいたら、報酬や上限を下げたり、値段を上げたりする。
 */
export interface EconomyConfig {
  dailyStamp: { coins: number; bonus: number };
  board: Record<BoardGame, Record<GameResult, number>>;
  trolley: { perCorrect: number; allCorrectBonus: number };
  caps: {
    dailyGame: number;
    boardGamesPerDay: number;
    sameOpponentPerDay: number;
    trolleyRunsPerDay: number;
  };
  /** 品の種類ごとの値段の倍率（%）。100 で、表の値段のまま。tackle は釣り道具（#35）。 */
  priceScale: { wear: number; bait: number; tackle: number; special: number };
}

export const defaultEconomyConfig: EconomyConfig = {
  dailyStamp: { coins: dailyStamp.coins, bonus: dailyStamp.bonus },
  board: {
    chess: {
      win: boardGameRewards.chess.win,
      draw: boardGameRewards.chess.draw,
      loss: boardGameRewards.chess.loss,
    },
    checkers: {
      win: boardGameRewards.checkers.win,
      draw: boardGameRewards.checkers.draw,
      loss: boardGameRewards.checkers.loss,
    },
  },
  trolley: {
    perCorrect: trolleyRewards.perCorrect,
    allCorrectBonus: trolleyRewards.allCorrectBonus,
  },
  caps: {
    dailyGame: DAILY_GAME_CAP,
    boardGamesPerDay: BOARD_GAMES_PER_DAY,
    sameOpponentPerDay: SAME_OPPONENT_PER_DAY,
    trolleyRunsPerDay: trolleyRewards.runsPerDay,
  },
  priceScale: { wear: 100, bait: 100, tackle: 100, special: 100 },
};

/** 画面から変えられる範囲（おかしな値で、経済がこわれないように）。 */
export const economyConfigLimits = {
  /** 1回の報酬。 */
  reward: [0, 1000],
  /** ゲームでもらえる、1日の合計の上限。 */
  dailyGame: [0, 5000],
  /** 1日の回数の上限。 */
  perDay: [0, 50],
  /** 値段の倍率（%）。 */
  priceScale: [25, 400],
} as const;

/** 倍率をかけた値段（10コイン単位、いちばん安くて10）。 */
export function scaledPrice(base: number, percent: number): number {
  if (percent === 100) return base;
  return Math.max(10, Math.round((base * percent) / 100 / 10) * 10);
}

/** 対局1局の報酬（上限で削る前）。 */
export function boardGameReward(
  game: BoardGame,
  result: GameResult,
  moves: number,
  config: EconomyConfig = defaultEconomyConfig,
): number {
  if (moves < boardGameRewards[game].minMoves) return 0;
  return config.board[game][result];
}

/** トロッコ1回の報酬（上限で削る前）。全問正解で 5問×3 + 10 = 25。 */
export function trolleyReward(
  correct: number,
  rounds: number,
  config: EconomyConfig = defaultEconomyConfig,
): number {
  const right = Math.max(0, Math.min(correct, rounds));
  const base = right * config.trolley.perCorrect;
  return rounds > 0 && right === rounds ? base + config.trolley.allCorrectBonus : base;
}

/** 毎日のスタンプの報酬。streak は、今日のぶんを含めた、続けて来た日数。 */
export function stampReward(streak: number, config: EconomyConfig = defaultEconomyConfig): number {
  const bonus = streak > 0 && streak % dailyStamp.bonusEvery === 0 ? config.dailyStamp.bonus : 0;
  return config.dailyStamp.coins + bonus;
}

/* 出ていく道（値段） ------------------------------------------------------- */

/** 値段の範囲。品物ごとの値段は、この中で id から決まる（いつも同じ値段）。 */
export const wearPriceRange = {
  common: [100, 200],
  uncommon: [300, 600],
  /** お店では、期間限定のときだけ売る。 */
  rare: [1200, 2000],
} as const satisfies Partial<Record<ItemRarity, readonly [number, number]>>;

export const prices = {
  /** 期間限定の品（季節ごとに2〜4週間）。 */
  limited: [500, 2500],
  /** エサ10個入り（深い所やレアをねらうエサほど高い）。 */
  bait: [20, 150],
  /** 竿・リール・糸の段階ごとの値段。 */
  tackleTiers: [300, 900, 2500, 6000],
  /** 水槽の拡張（飾れる魚 +1）。5匹から始まり、最大10匹。 */
  tankExpansions: [8000, 12000, 18000, 27000, 40000],
  /** 景色チケット（1週間、#28）。 */
  sceneryTicket: 3000,
  fireworks: 400,
  weatherOrb: 250,
  /** 噴水のおみくじ。 */
  omikuji: 10,
  /** おとものペット（#44）。レア・エピックは売らない（景品だけ）。 */
  pets: { common: 500, uncommon: 1200 },
  /** 花の種・苗1つ（#45）。最初の種（野の花）は無料で、いくらでもまける。 */
  seeds: [50, 300],
} as const;

/** 飾れる魚の数（最初と、いちばん多いとき）。 */
export const FISH_TANK_BASE = 5;
export const FISH_TANK_MAX = FISH_TANK_BASE + prices.tankExpansions.length;

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 範囲の中で、id から決まる値段（10コイン単位）。 */
export function priceIn(range: readonly [number, number], id: string): number {
  const [low, high] = range;
  const steps = Math.floor((high - low) / 10);
  return low + (hashOf(id) % (steps + 1)) * 10;
}

/**
 * 服の値段。エピックは売らないので null。
 * レアは、期間限定で売るときの値段（ふだんのお店には並べない）。
 */
export function wearPrice(rarity: ItemRarity, id: string): number | null {
  if (rarity === 'epic') return null;
  return priceIn(wearPriceRange[rarity], id);
}

/* ゲームの報酬 -------------------------------------------------------------- */

/** 宝箱から出たもの（#27）。品が出てももう持っていたら、コインに替える（duplicate）。 */
export interface ChestPrize {
  /** 出た品（コインだけのときは null）。 */
  item: string | null;
  /** 出たコイン（コインが当たったとき・もう持っていた品のかわり）。 */
  coins: number;
  duplicate: boolean;
}

/** ゲームが終わったときに、1人に届いた報酬（#27）。 */
export interface GameReward {
  /** 勝ち負けや正解の数で払ったコイン（1日の上限で削られると少ない）。 */
  coins: number;
  /** 今日の報酬の上限（1日の合計・対局の数・同じ相手・トロッコの回数）に届いていた。 */
  capped: boolean;
  /** 宝箱の中身（トロッコのゴールだけ。なければ null）。 */
  chest: ChestPrize | null;
}

/* 景品の当たり方 ------------------------------------------------------------ */

/**
 * トロッコのゴールの宝箱など。コイン65%・めずらしい服20%・特別な品5%（#28）・レア8%・エピック2%。
 */
export const prizeOdds = [
  { kind: 'coins', weight: 65 },
  { kind: 'uncommon', weight: 20 },
  { kind: 'special', weight: 5 },
  { kind: 'rare', weight: 8 },
  { kind: 'epic', weight: 2 },
] as const;
export type PrizeKind = (typeof prizeOdds)[number]['kind'];

/** 景品がコインのときの量。 */
export const prizeCoins = { min: 20, max: 50 } as const;

/** もう持っている品が出たときは、その品の値段の2割のコインに替える（替えすぎると入る道になる）。 */
export const DUPLICATE_REFUND_RATE = 0.2;

/**
 * 値段の付いていない品（景品だけのレア・エピック）の、めやすの値段。
 * もう持っている品が景品で出たとき、コインに替える量を決めるのに使う。
 */
export const itemValue: Record<ItemRarity, number> = {
  common: 150,
  uncommon: 450,
  rare: 1600,
  epic: 3000,
};

export function duplicateRefund(price: number): number {
  return Math.floor(price * DUPLICATE_REFUND_RATE);
}

/** 当たりを1つ引く（random は 0 以上 1 未満）。 */
export function pickPrize(random: () => number): PrizeKind {
  const total = prizeOdds.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (const entry of prizeOdds) {
    roll -= entry.weight;
    if (roll < 0) return entry.kind;
  }
  return prizeOdds[0].kind;
}

/** 範囲の中の、ランダムな量（端も含む）。 */
export function amountIn(range: { min: number; max: number }, random: () => number): number {
  return range.min + Math.floor(random() * (range.max - range.min + 1));
}

/* 1日の区切り -------------------------------------------------------------- */

/**
 * 1日の区切りは、その人が住んでいる地域の日付にする（#38）。それまでは日本時間。
 * タイムゾーンをずらして1日に2回もらうのを防ぐため、変えられるのは30日に1回まで。
 */
export const TIMEZONE_CHANGE_DAYS = 30;
