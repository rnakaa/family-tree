import type { GameReward } from '../economy.js';
/**
 * トロッコ（rnakaa/family-tree#9）。2人以上で1台のトロッコに乗り、5問の2択に答える。
 *
 * - 1問7秒。乗っている人は、トロッコの上を左右（と少しだけ前後）に動ける
 * - 締め切りの時点で、左に寄っている人と右に寄っている人を数える
 *   - 多い方の線路へ進む。答えが合っていれば次の問題、違えば線路が途切れてマグマへ落ちる
 *   - ちょうど同じ数（だれも選ばなかったときも）なら、トロッコが真っ二つに割れて岩に激突する
 * - 5問すべて正解でゴール。全員にレアな服を1つずつ贈る
 *
 * 時間はサーバーの時計で進める（画面は phaseEndsAt と now から残り時間を出す）。
 */

export type Side = 'left' | 'right';
export type Decision = Side | 'tie' | 'none';
export type Outcome = 'correct' | 'wrong' | 'tie' | 'none';
export type Category = 'words' | 'kanji' | 'english' | 'trivia';

export interface TrolleyQuestion {
  category: Category;
  text: string;
  correct: string;
  wrong: string;
}

export interface Rider {
  id: string;
  /** 左右（-1 が左の端、1 が右の端）。 */
  x: number;
  /** 前後（-1 が前、1 が後ろ）。 */
  z: number;
  /** 最後に跳ねた時刻（サーバーの時計）。 */
  hopAt: number;
}

export type Phase = 'intro' | 'question' | 'resolve' | 'goal' | 'over';

export interface TrolleyState {
  status: 'playing' | 'over';
  phase: Phase;
  round: number;
  rounds: number;
  question: { category: Category; text: string; left: string; right: string } | null;
  /** いまの場面が終わる時刻（サーバーの時計）。 */
  phaseEndsAt: number;
  /** この状態を作ったときのサーバーの時計（画面が時計を合わせる）。 */
  now: number;
  riders: Rider[];
  /** 締め切りのときの人数。 */
  votes: { left: number; right: number } | null;
  /** 正しい答えの側（締め切りのあとに見せる）。 */
  answer: Side | null;
  decision: Decision | null;
  outcome: Outcome | null;
  /** 終わり方。goal: ゴール、magma: マグマへ、crash: 岩に激突、left: みんな降りた。 */
  result: 'goal' | 'magma' | 'crash' | 'left' | null;
  /** 終わったときに届いた報酬（人ごと。コインと、ゴールなら宝箱の中身、#27）。 */
  rewards: Record<string, GameReward>;
  /**
   * 問題の言語（部屋を作った人の言語）。自分の画面の言語と違えば、画面がそのことを知らせる。
   */
  language: string | null;
}

export const ROUNDS = 5;
export const INTRO_MS = 3500;
export const ANSWER_MS = 7000;
export const RESOLVE_MS = 3400;
/** 残りがこれ以下になったら、大きな数字で数える。 */
export const COUNTDOWN_FROM = 5;
/** 真ん中のこの幅にいる人は、どちらも選んでいないことにする。 */
export const DEADZONE = 0.2;

function clamp(value: unknown, min: number, max: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(min, number));
}

export function tally(riders: Pick<Rider, 'x'>[]): { left: number; right: number } {
  let left = 0;
  let right = 0;
  for (const rider of riders) {
    if (rider.x < -DEADZONE) left++;
    else if (rider.x > DEADZONE) right++;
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
    /** 問題の言語。 */
    language?: string;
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
      phaseEndsAt: this.now() + INTRO_MS,
      now: this.now(),
      // はじめは、トロッコの上に横一列に並ぶ（真ん中は空けない）。
      riders: options.players.map((id, index) => ({
        id,
        x: count === 1 ? 0 : -0.9 + (1.8 * index) / (count - 1),
        z: 0,
        hopAt: 0,
      })),
      votes: null,
      answer: null,
      decision: null,
      outcome: null,
      result: null,
      rewards: {},
      language: options.language ?? null,
    };
  }

  view(): TrolleyState {
    return { ...this.state, now: this.now() };
  }

  /** トロッコの上で動く。配るのは tick（10分の1秒ごと）にまとめる。 */
  move(userId: string, x: unknown, z: unknown): void {
    if (this.state.status !== 'playing') return;
    const rider = this.state.riders.find((entry) => entry.id === userId);
    if (!rider) return;
    rider.x = clamp(x, -1, 1);
    rider.z = clamp(z, -1, 1);
    this.dirty = true;
  }

  hop(userId: string): boolean {
    const rider = this.state.riders.find((entry) => entry.id === userId);
    if (!rider || this.state.status !== 'playing') return false;
    const now = this.now();
    if (now - rider.hopAt < 500) return false;
    rider.hopAt = now;
    return true;
  }

  leave(userId: string): void {
    this.state = {
      ...this.state,
      riders: this.state.riders.filter((rider) => rider.id !== userId),
    };
    if (this.state.riders.length === 0 && this.state.status === 'playing') {
      this.state = { ...this.state, status: 'over', phase: 'over', result: 'left' };
    }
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

  private ask(now: number): void {
    const question = this.questions[this.state.round]!;
    const correctOnLeft = this.random() < 0.5;
    this.state = {
      ...this.state,
      phase: 'question',
      question: {
        category: question.category,
        text: question.text,
        left: correctOnLeft ? question.correct : question.wrong,
        right: correctOnLeft ? question.wrong : question.correct,
      },
      answer: correctOnLeft ? 'left' : 'right',
      phaseEndsAt: now + ANSWER_MS,
      votes: null,
      decision: null,
      outcome: null,
    };
  }

  private advance(now: number): void {
    const state = this.state;
    switch (state.phase) {
      case 'intro':
        this.ask(now);
        return;
      case 'question': {
        const votes = tally(state.riders);
        const decision = decide(votes);
        this.state = {
          ...state,
          phase: 'resolve',
          votes,
          decision,
          outcome: outcomeOf(decision, state.answer!),
          phaseEndsAt: now + RESOLVE_MS,
        };
        return;
      }
      case 'resolve': {
        if (state.outcome !== 'correct') {
          this.state = {
            ...state,
            status: 'over',
            phase: 'over',
            result: state.outcome === 'wrong' ? 'magma' : 'crash',
          };
          // 途中で終わっても、正解したぶんの報酬は出す。
          this.onFinish?.(
            state.riders.map((rider) => rider.id),
            state.round,
            false,
          );
          return;
        }
        const round = state.round + 1;
        if (round >= state.rounds) {
          this.state = { ...state, round, status: 'over', phase: 'goal', result: 'goal' };
          this.onFinish?.(
            state.riders.map((rider) => rider.id),
            round,
            true,
          );
          return;
        }
        this.state = { ...state, round };
        this.ask(now);
        return;
      }
      default:
        return;
    }
  }
}
