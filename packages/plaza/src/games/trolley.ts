import type { ItemText } from '../catalog/index.js';
import type { GameReward } from '../economy.js';
/**
 * トロッコ（rnakaa/family-tree#9）。1〜6人で1台のトロッコに乗り、10問の2択に答えながらゴールを目指す。
 *
 * - 乗っている人は、トロッコの上を左右（と少しだけ前後）に動ける。寄っている側がその人の答え
 * - 全員が「決めた」を押すと、締め切りを待たずにトロッコが加速して分かれ道へ飛びこむ
 * - 多い方の線路へ進む。違えばマグマへ落ち、ちょうど同じ数（だれも選ばないときも）なら岩に激突する
 * - 落ちるたびにランタンが1つ消え、3つとも消えたらおしまい。3問続けて正解すると、1つ灯りが戻る
 * - 1問ごとに、答えのうんちくを見せる（全員が「次へ」を押せば、すぐ進む）
 * - 10問を走りきればゴール。全員に宝箱を1つずつ贈る
 *
 * 時間はサーバーの時計で進める（画面は phaseEndsAt と now から残り時間を出す）。
 * 問題は3つの言語をいっしょに配り、それぞれの画面が自分の言語で出す。
 * 正しい答えとうんちくは、締め切りのあとにだけ配る（通信をのぞいても、先には分からない）。
 */

export type Side = 'left' | 'right';
export type Decision = Side | 'tie' | 'none';
export type Outcome = 'correct' | 'wrong' | 'tie' | 'none';

/** 分野。 */
export const categories = [
  'living',
  'space',
  'earth',
  'body',
  'food',
  'science',
  'culture',
  'words',
  'art',
  'numbers',
] as const;
export type Category = (typeof categories)[number];

/** 難しさ（1 やさしい・2 ふつう・3 むずかしい）。 */
export type Level = 1 | 2 | 3;

export interface TrolleyQuestion {
  id: string;
  category: Category;
  level: Level;
  text: ItemText;
  correct: ItemText;
  wrong: ItemText;
  /** 答えのあとに見せる、1〜2文のうんちく。 */
  fact: ItemText;
  /** 見て答える問題の画像の名前（答えの分からない名前。画面が /quiz/<名前>.webp を読む）。 */
  image?: string;
}

export interface Rider {
  id: string;
  /** 左右（-1 が左の端、1 が右の端）。 */
  x: number;
  /** 前後（-1 が前、1 が後ろ）。 */
  z: number;
  /** 最後に跳ねた時刻（サーバーの時計）。 */
  hopAt: number;
  /** 「決めた」（問題のあいだ）、「次へ」（うんちくのあいだ）を押した。 */
  ready: boolean;
  /** これまでに、自分の答えが合っていた数（締め切りのたびに数える）。 */
  right: number;
}

export type Phase = 'intro' | 'question' | 'resolve' | 'fact' | 'goal' | 'over';

/** 終わったあとの振り返り（出た問題の順）。 */
export interface ReviewEntry {
  category: Category;
  text: ItemText;
  correct: ItemText;
  fact: ItemText;
  image: string | null;
  outcome: Outcome;
}

export interface TrolleyState {
  status: 'playing' | 'over';
  phase: Phase;
  round: number;
  rounds: number;
  question: {
    category: Category;
    level: Level;
    text: ItemText;
    left: ItemText;
    right: ItemText;
    image: string | null;
  } | null;
  /** 次の問題の画像（先に読みこんでおく。画像だけでは答えは分からない）。 */
  nextImage: string | null;
  /** いまの場面が終わる時刻（サーバーの時計）。 */
  phaseEndsAt: number;
  /** この状態を作ったときのサーバーの時計（画面が時計を合わせる）。 */
  now: number;
  riders: Rider[];
  /** 全員が決めて、加速している（もう動けない）。 */
  launched: boolean;
  /** 残っているランタンと、はじめの数。 */
  lanterns: number;
  maxLanterns: number;
  /** この問題で、ランタンの灯りが1つ戻った。 */
  relit: boolean;
  /** 正解した数・いま続いている正解の数・いちばん長く続いた数。 */
  correct: number;
  streak: number;
  bestStreak: number;
  /** 締め切りのときの人数。 */
  votes: { left: number; right: number } | null;
  /** 正しい答えの側（締め切りのあとに見せる）。 */
  answer: Side | null;
  decision: Decision | null;
  outcome: Outcome | null;
  /** 答えのうんちく（うんちくの場面だけ）。 */
  fact: ItemText | null;
  /** 出た問題の振り返り（終わったときだけ）。 */
  review: ReviewEntry[] | null;
  /** 終わり方。goal: ゴール、magma: マグマへ、crash: 岩に激突、left: みんな降りた。 */
  result: 'goal' | 'magma' | 'crash' | 'left' | null;
  /** 終わったときに届いた報酬（人ごと。コインと、ゴールなら宝箱の中身、#27）。 */
  rewards: Record<string, GameReward>;
}

export const ROUNDS = 10;
/** 何問目に、どの難しさを出すか（だんだん難しく。最後の2問がいちばんむずかしい）。 */
export const ROUND_LEVELS: readonly Level[] = [1, 1, 2, 1, 2, 2, 3, 2, 3, 3];
export const LANTERNS = 3;
/** これだけ続けて正解するたびに、消えたランタンが1つ戻る。 */
export const RELIGHT_STREAK = 3;
export const INTRO_MS = 3500;
export const ANSWER_MS = 15_000;
/** 全員が決めてから、分かれ道へ飛びこむまで。 */
export const LAUNCH_MS = 1300;
export const RESOLVE_MS = 3200;
/** うんちくを読む時間（全員が「次へ」を押せば、すぐ進む）。 */
export const FACT_MS = 14_000;
/** 残りがこれ以下になったら、大きな数字で数える。 */
export const COUNTDOWN_FROM = 5;
/** 真ん中のこの幅にいる人は、どちらも選んでいないことにする。 */
export const DEADZONE = 0.2;

function clamp(value: unknown, min: number, max: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(min, number));
}

/** その位置が、どちらの側か（真ん中なら null）。 */
export function sideOf(x: number): Side | null {
  if (x < -DEADZONE) return 'left';
  return x > DEADZONE ? 'right' : null;
}

export function tally(riders: Pick<Rider, 'x'>[]): { left: number; right: number } {
  let left = 0;
  let right = 0;
  for (const rider of riders) {
    const side = sideOf(rider.x);
    if (side === 'left') left++;
    else if (side === 'right') right++;
  }
  return { left, right };
}

/** 多い方へ進む。同じ数なら割れる。だれも選んでいなければ、時間切れ。 */
export function decide(votes: { left: number; right: number }): Decision {
  if (votes.left === 0 && votes.right === 0) return 'none';
  if (votes.left === votes.right) return 'tie';
  return votes.left > votes.right ? 'left' : 'right';
}

export function outcomeOf(decision: Decision, answer: Side): Outcome {
  if (decision === 'tie' || decision === 'none') return decision;
  return decision === answer ? 'correct' : 'wrong';
}

/**
 * 1回ぶんの遊び。時計（now）とくじ（random）は外から渡す（テストで進めるため）。
 */
export class TrolleyRun {
  private state: TrolleyState;
  private readonly questions: TrolleyQuestion[];
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly review: ReviewEntry[] = [];
  /** いまの問題の正しい側。締め切りまで、状態には入れない。 */
  private secret: Side = 'left';
  private dirty = false;
  /**
   * 終わったとき（ゴール・マグマ・激突。みんな降りたときは呼ばない）。報酬を配る（#27）。
   * correct は正解した問題の数、goal はゴールしたか（宝箱が開く）。
   */
  onFinish: ((riders: string[], correct: number, goal: boolean) => void) | null = null;

  constructor(options: {
    players: string[];
    questions: TrolleyQuestion[];
    now: () => number;
    random: () => number;
  }) {
    this.questions = options.questions.slice(0, ROUNDS);
    this.now = options.now;
    this.random = options.random;
    const count = options.players.length;
    this.state = {
      status: 'playing',
      phase: 'intro',
      round: 0,
      rounds: this.questions.length,
      question: null,
      nextImage: this.questions[0]?.image ?? null,
      phaseEndsAt: this.now() + INTRO_MS,
      now: this.now(),
      // はじめは、トロッコの上に横一列に並ぶ（真ん中は空けない）。
      riders: options.players.map((id, index) => ({
        id,
        x: count === 1 ? 0 : -0.9 + (1.8 * index) / (count - 1),
        z: 0,
        hopAt: 0,
        ready: false,
        right: 0,
      })),
      launched: false,
      lanterns: LANTERNS,
      maxLanterns: LANTERNS,
      relit: false,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      votes: null,
      answer: null,
      decision: null,
      outcome: null,
      fact: null,
      review: null,
      result: null,
      rewards: {},
    };
  }

  view(): TrolleyState {
    return { ...this.state, now: this.now() };
  }

  /**
   * トロッコの上で動く。配るのは tick（10分の1秒ごと）にまとめる。
   * heading は向かっている側。決めたあと、そちらへ歩いている途中の位置では「決めた」を取り消さない。
   */
  move(userId: string, x: unknown, z: unknown, heading?: unknown): void {
    if (this.state.status !== 'playing' || this.state.launched) return;
    const rider = this.state.riders.find((entry) => entry.id === userId);
    if (!rider) return;
    const before = sideOf(rider.x);
    const next = clamp(x, -1, 1);
    rider.z = clamp(z, -1, 1);
    this.dirty = true;
    if (rider.ready && before !== null && heading === before && sideOf(next) !== before) return;
    rider.x = next;
    // 反対側へ移ったら、「決めた」は取り消す。
    if (this.state.phase === 'question' && sideOf(rider.x) !== before) rider.ready = false;
  }

  hop(userId: string): boolean {
    const rider = this.state.riders.find((entry) => entry.id === userId);
    if (!rider || this.state.status !== 'playing') return false;
    const now = this.now();
    if (now - rider.hopAt < 500) return false;
    rider.hopAt = now;
    return true;
  }

  /**
   * 「決めた」（問題のあいだ。どちらかの側に寄っているときだけ）と「次へ」（うんちくのあいだ）。
   * side を渡すと、その側へ寄ったことにして決める（歩いている途中の位置に左右されない）。
   */
  ready(userId: string, side?: unknown): boolean {
    const { phase, launched } = this.state;
    if ((phase !== 'question' && phase !== 'fact') || launched) return false;
    const rider = this.state.riders.find((entry) => entry.id === userId);
    if (!rider) return false;
    if (phase === 'question') {
      if ((side === 'left' || side === 'right') && sideOf(rider.x) !== side) {
        rider.x = side === 'left' ? -0.5 : 0.5;
      }
      if (sideOf(rider.x) === null) return false;
    }
    if (rider.ready) return false;
    rider.ready = true;
    this.hurry();
    return true;
  }

  /** 全員がそろったら、待ち時間を縮める。 */
  private hurry(): void {
    const { phase, riders, launched } = this.state;
    if (riders.length === 0 || !riders.every((rider) => rider.ready)) return;
    const now = this.now();
    if (phase === 'question' && !launched) {
      this.state = {
        ...this.state,
        launched: true,
        phaseEndsAt: Math.min(this.state.phaseEndsAt, now + LAUNCH_MS),
      };
    } else if (phase === 'fact') {
      this.state = { ...this.state, phaseEndsAt: now };
    }
    this.dirty = true;
  }

  leave(userId: string): void {
    this.state = {
      ...this.state,
      riders: this.state.riders.filter((rider) => rider.id !== userId),
    };
    if (this.state.riders.length === 0 && this.state.status === 'playing') {
      this.state = { ...this.state, status: 'over', phase: 'over', result: 'left' };
    }
    // 残った人が全員決めていれば、待たせない。
    this.hurry();
    this.dirty = true;
  }

  /** 報酬が届いた（サーバーが払い終えたら、その人のぶんを入れる）。 */
  setReward(userId: string, reward: GameReward): void {
    this.state = { ...this.state, rewards: { ...this.state.rewards, [userId]: reward } };
    this.dirty = true;
  }

  /** 時間で場面を進める。配り直すことがあれば true。 */
  tick(): boolean {
    const now = this.now();
    let changed = this.dirty;
    this.dirty = false;
    // 1回の tick で進むのは1場面まで（見せる動きを飛ばさないため）。
    if (this.state.status === 'playing' && now >= this.state.phaseEndsAt) {
      this.advance(now);
      changed = true;
    }
    return changed;
  }

  private waiting(): Rider[] {
    return this.state.riders.map((rider) => ({ ...rider, ready: false }));
  }

  private ask(now: number): void {
    const question = this.questions[this.state.round]!;
    const correctOnLeft = this.random() < 0.5;
    this.secret = correctOnLeft ? 'left' : 'right';
    this.state = {
      ...this.state,
      phase: 'question',
      question: {
        category: question.category,
        level: question.level,
        text: question.text,
        left: correctOnLeft ? question.correct : question.wrong,
        right: correctOnLeft ? question.wrong : question.correct,
        image: question.image ?? null,
      },
      nextImage: null,
      riders: this.waiting(),
      launched: false,
      relit: false,
      phaseEndsAt: now + ANSWER_MS,
      votes: null,
      answer: null,
      decision: null,
      outcome: null,
      fact: null,
    };
  }

  /** 締め切り：人数を数えて、進む道と、ランタン・連続正解を決める。 */
  private settle(now: number): void {
    const state = this.state;
    const question = this.questions[state.round]!;
    const votes = tally(state.riders);
    const decision = decide(votes);
    const outcome = outcomeOf(decision, this.secret);
    const good = outcome === 'correct';
    const streak = good ? state.streak + 1 : 0;
    const relit = good && streak % RELIGHT_STREAK === 0 && state.lanterns < state.maxLanterns;
    this.review.push({
      category: question.category,
      text: question.text,
      correct: question.correct,
      fact: question.fact,
      image: question.image ?? null,
      outcome,
    });
    this.state = {
      ...state,
      phase: 'resolve',
      votes,
      answer: this.secret,
      decision,
      outcome,
      riders: state.riders.map((rider) => ({
        ...rider,
        ready: false,
        right: rider.right + (sideOf(rider.x) === this.secret ? 1 : 0),
      })),
      launched: false,
      lanterns: good ? state.lanterns + (relit ? 1 : 0) : state.lanterns - 1,
      relit,
      correct: state.correct + (good ? 1 : 0),
      streak,
      bestStreak: Math.max(state.bestStreak, streak),
      nextImage: this.questions[state.round + 1]?.image ?? null,
      phaseEndsAt: now + RESOLVE_MS,
    };
  }

  private finish(result: 'goal' | 'magma' | 'crash'): void {
    this.state = {
      ...this.state,
      status: 'over',
      phase: result === 'goal' ? 'goal' : 'over',
      result,
      fact: null,
      review: this.review,
    };
    // 途中で終わっても、正解したぶんの報酬は出す。
    this.onFinish?.(
      this.state.riders.map((rider) => rider.id),
      this.state.correct,
      result === 'goal',
    );
  }

  private advance(now: number): void {
    const state = this.state;
    switch (state.phase) {
      case 'intro':
        this.ask(now);
        return;
      case 'question':
        this.settle(now);
        return;
      case 'resolve':
        if (state.lanterns <= 0) {
          this.finish(state.outcome === 'wrong' ? 'magma' : 'crash');
          return;
        }
        this.state = {
          ...state,
          phase: 'fact',
          fact: this.questions[state.round]!.fact,
          riders: this.waiting(),
          phaseEndsAt: now + FACT_MS,
        };
        return;
      case 'fact': {
        const round = state.round + 1;
        this.state = { ...state, round };
        if (round >= state.rounds) this.finish('goal');
        else this.ask(now);
        return;
      }
      default:
        return;
    }
  }
}
