import { describe, expect, it } from 'vitest';
import {
  ANSWER_MS,
  DEADZONE,
  decide,
  FACT_MS,
  INTRO_MS,
  LANTERNS,
  LAUNCH_MS,
  outcomeOf,
  RELIGHT_STREAK,
  RESOLVE_MS,
  ROUND_LEVELS,
  ROUNDS,
  type Side,
  type TrolleyQuestion,
  TrolleyRun,
  tally,
} from '../src/games/trolley';

const same = (text: string) => ({ ja: text, en: text, ru: text });

const questions: TrolleyQuestion[] = Array.from({ length: ROUNDS }, (_, index) => ({
  id: `q${index + 1}`,
  category: 'space',
  level: 1,
  text: same(`問題${index + 1}`),
  correct: same(`正解${index + 1}`),
  wrong: same(`まちがい${index + 1}`),
  fact: same(`うんちく${index + 1}`),
  ...(index === 1 ? { image: 'abc123' } : {}),
}));

function setup(players = ['a', 'b', 'c'], random = () => 0.2) {
  let now = 1_000;
  const run = new TrolleyRun({ players, questions, now: () => now, random });
  const advance = (ms: number) => {
    now += ms;
    run.tick();
  };
  /** いま出ている問題の正しい側（状態には答えが入っていないので、文から見分ける）。 */
  const right = (): Side => (run.view().question!.left.ja.startsWith('正解') ? 'left' : 'right');
  const wrong = (): Side => (right() === 'left' ? 'right' : 'left');
  /** 寄る側を決めて、締め切りまで進める。null はだれも選ばない。 */
  const answer = (side: Side | null) => {
    for (const rider of run.view().riders) {
      run.move(rider.id, side === null ? 0 : side === 'left' ? -0.8 : 0.8, 0);
    }
    advance(ANSWER_MS);
  };
  /** 結果とうんちくを見終えて、次の問題へ。 */
  const next = () => {
    advance(RESOLVE_MS);
    advance(FACT_MS);
  };
  return { run, advance, right, wrong, answer, next };
}

describe('多数決', () => {
  it('左右に寄っている人を数え、真ん中の人は数えない', () => {
    expect(tally([{ x: -0.9 }, { x: -DEADZONE + 0.01 }, { x: 0.5 }, { x: 1 }])).toEqual({
      left: 1,
      right: 2,
    });
  });

  it('多い方へ進み、同じ数なら割れ、だれも選ばなければ時間切れ', () => {
    expect(decide({ left: 2, right: 1 })).toBe('left');
    expect(decide({ left: 0, right: 3 })).toBe('right');
    expect(decide({ left: 2, right: 2 })).toBe('tie');
    expect(decide({ left: 0, right: 0 })).toBe('none');
  });

  it('進んだ側が答えと合っているか', () => {
    expect(outcomeOf('left', 'left')).toBe('correct');
    expect(outcomeOf('right', 'left')).toBe('wrong');
    expect(outcomeOf('tie', 'left')).toBe('tie');
    expect(outcomeOf('none', 'right')).toBe('none');
  });
});

describe('トロッコの進み方', () => {
  it('難しさは、問題の数だけ決まっていて、だんだん上がる', () => {
    expect(ROUND_LEVELS).toHaveLength(ROUNDS);
    expect(ROUND_LEVELS[0]).toBe(1);
    expect(ROUND_LEVELS.at(-1)).toBe(3);
  });

  it('乗り込んだあとに問題が出る。答えの左右はくじで決まる', () => {
    const { run, advance } = setup();
    expect(run.view().phase).toBe('intro');
    expect(run.view().riders.map((rider) => rider.x)).toEqual([-0.9, 0, 0.9]);
    advance(INTRO_MS);
    const state = run.view();
    expect(state.phase).toBe('question');
    expect(state.question).toEqual({
      category: 'space',
      level: 1,
      text: same('問題1'),
      left: same('正解1'),
      right: same('まちがい1'),
      image: null,
    });
    expect(state.phaseEndsAt - state.now).toBe(ANSWER_MS);
    advance(ANSWER_MS - 1);
    expect(run.view().phase).toBe('question');
    const swapped = setup(['a'], () => 0.7);
    swapped.advance(INTRO_MS);
    expect(swapped.run.view().question!.right).toEqual(same('正解1'));
  });

  it('締め切るまで、答えもうんちくも状態に入れない', () => {
    const { run, advance, right, answer } = setup(['a', 'b']);
    advance(INTRO_MS);
    const hidden = (state: object) => {
      expect(state).toMatchObject({ answer: null, fact: null, review: null, outcome: null });
      const text = JSON.stringify(state);
      expect(text).not.toContain('うんちく');
      expect(text).not.toContain('"id":"q');
      expect(text).not.toContain('correct"');
    };
    const { correct: _count, ...asking } = run.view();
    hidden(asking);
    // 全員が決めて走り出しても、着くまでは出さない。
    run.ready('a', 'left');
    run.ready('b', 'left');
    expect(run.view().launched).toBe(true);
    const { correct: _again, ...launched } = run.view();
    hidden(launched);
    const side = right();
    answer(side);
    expect(run.view().answer).toBe(side);
    expect(run.view().fact).toBeNull();
    // 次の問題は、画像の名前（中身の分からない文字）だけを先に読み込めるように渡す。
    expect(run.view().nextImage).toBe('abc123');
    expect(JSON.stringify(run.view())).not.toContain('問題2');
    advance(RESOLVE_MS);
    expect(run.view().phase).toBe('fact');
    expect(run.view().fact).toEqual(same('うんちく1'));
  });

  it('全員が「決めた」を押すと、締め切りを待たずに走り出す', () => {
    const { run, advance } = setup(['a', 'b']);
    advance(INTRO_MS);
    // 真ん中にいるときは、側を言わなければ決められない。
    run.move('a', 0, 0);
    expect(run.ready('a')).toBe(false);
    expect(run.ready('a', 'left')).toBe(true);
    expect(run.ready('a', 'left')).toBe(false);
    expect(run.view().launched).toBe(false);
    // 反対側へ移ると、取り消しになる。
    run.move('a', 0.8, 0);
    expect(run.view().riders[0]!.ready).toBe(false);
    run.ready('a');
    run.ready('b', 'right');
    const state = run.view();
    expect(state.launched).toBe(true);
    expect(state.phaseEndsAt - state.now).toBe(LAUNCH_MS);
    // 走り出したら、もう動けない。
    run.move('a', -0.8, 0);
    expect(run.view().riders[0]!.x).toBe(0.8);
    advance(LAUNCH_MS);
    expect(run.view().phase).toBe('resolve');
    expect(run.view().votes).toEqual({ left: 0, right: 2 });
  });

  it('決めてから歩いて着くまでの途中の位置では、「決めた」を取り消さない。向きを変えたら取り消す', () => {
    const { run, advance } = setup(['a', 'b']);
    advance(INTRO_MS);
    run.move('a', -0.6, 0, 'left');
    run.ready('a', 'right');
    const rider = () => run.view().riders.find((entry) => entry.id === 'a')!;
    // まだ左や真ん中を歩いているが、右へ向かっている。
    for (const x of [-0.5, -0.05, 0.02]) run.move('a', x, 0, 'right');
    expect(rider().ready).toBe(true);
    expect(rider().x).toBeGreaterThan(0);
    run.move('a', 0.6, 0, 'right');
    expect(rider()).toMatchObject({ ready: true, x: 0.6 });
    // 心変わりして左へ向かい、真ん中を過ぎると、取り消す。
    run.move('a', 0.4, 0, 'left');
    run.move('a', -0.4, 0, 'left');
    expect(rider().ready).toBe(false);
  });

  it('決めた人だけが残れば、待たずに走り出す。うんちくも全員が「次へ」で進む', () => {
    const { run, advance } = setup(['a', 'b']);
    advance(INTRO_MS);
    run.ready('a', 'left');
    run.leave('b');
    expect(run.view().launched).toBe(true);
    advance(LAUNCH_MS);
    advance(RESOLVE_MS);
    expect(run.view().phase).toBe('fact');
    expect(run.ready('a')).toBe(true);
    advance(0);
    expect(run.view()).toMatchObject({ phase: 'question', round: 1 });
  });

  it('1人でも、最後まで正しければゴールし、振り返りと報酬が出る', () => {
    const { run, advance, right, answer, next } = setup(['a'], () => 0.7);
    const finished: [string[], number, boolean][] = [];
    run.onFinish = (ids, correct, goal) => finished.push([ids, correct, goal]);
    advance(INTRO_MS);
    for (let round = 0; round < ROUNDS; round++) {
      expect(run.view().round).toBe(round);
      answer(right());
      expect(run.view()).toMatchObject({ outcome: 'correct', streak: round + 1 });
      next();
    }
    const state = run.view();
    expect(state).toMatchObject({
      phase: 'goal',
      status: 'over',
      result: 'goal',
      correct: ROUNDS,
      bestStreak: ROUNDS,
      lanterns: LANTERNS,
    });
    expect(state.riders[0]!.right).toBe(ROUNDS);
    expect(state.review).toHaveLength(ROUNDS);
    expect(state.review![1]).toEqual({
      category: 'space',
      text: same('問題2'),
      correct: same('正解2'),
      fact: same('うんちく2'),
      image: 'abc123',
      outcome: 'correct',
    });
    expect(finished).toEqual([[['a'], ROUNDS, true]]);
    const reward = {
      coins: 25,
      capped: false,
      chest: { item: 'crown-gold', coins: 0, duplicate: false },
    };
    run.setReward('a', reward);
    expect(run.view().rewards).toEqual({ a: reward });
  });

  it('多数決で進む。反対へ寄った人の正解の数は増えない', () => {
    const { run, advance, right, wrong } = setup();
    advance(INTRO_MS);
    const x = right() === 'left' ? -0.8 : 0.8;
    run.move('a', x, 0);
    run.move('b', x, 0);
    run.move('c', -x, 0);
    expect(wrong()).not.toBe(right());
    advance(ANSWER_MS);
    expect(run.view().outcome).toBe('correct');
    expect(run.view().riders.map((rider) => rider.right)).toEqual([1, 1, 0]);
  });

  it('間違えるとランタンが1つ消えて続き、3つとも消えるとマグマへ落ちて終わる', () => {
    const { run, advance, right, wrong, answer, next } = setup(['a', 'b']);
    const finished: [string[], number, boolean][] = [];
    run.onFinish = (ids, correct, goal) => finished.push([ids, correct, goal]);
    advance(INTRO_MS);
    answer(right());
    next();
    for (let left = LANTERNS - 1; left >= 0; left--) {
      expect(run.view().status).toBe('playing');
      answer(wrong());
      expect(run.view()).toMatchObject({ outcome: 'wrong', lanterns: left, streak: 0 });
      next();
    }
    expect(run.view()).toMatchObject({ result: 'magma', status: 'over' });
    expect(run.view().review).toHaveLength(LANTERNS + 1);
    // 途中で終わっても、正解したぶんの報酬を配る。宝箱は開かない。
    expect(finished).toEqual([[['a', 'b'], 1, false]]);
  });

  it('続けて正解すると、消えたランタンが1つともる（はじめの数より多くはならない）', () => {
    const { run, advance, right, wrong, answer, next } = setup(['a']);
    advance(INTRO_MS);
    answer(wrong());
    next();
    for (let i = 1; i <= RELIGHT_STREAK; i++) {
      answer(right());
      expect(run.view().relit).toBe(i === RELIGHT_STREAK);
      expect(run.view().lanterns).toBe(i === RELIGHT_STREAK ? LANTERNS : LANTERNS - 1);
      next();
      expect(run.view().relit).toBe(false);
    }
    for (let i = 0; i < RELIGHT_STREAK; i++) {
      answer(right());
      expect(run.view()).toMatchObject({ relit: false, lanterns: LANTERNS });
      next();
    }
  });

  it('ちょうど半分に分かれても、だれも選ばなくても、ランタンが消える', () => {
    const { run, advance, answer, next } = setup(['a', 'b']);
    advance(INTRO_MS);
    run.move('a', -0.8, 0);
    run.move('b', 0.8, 0);
    advance(ANSWER_MS);
    expect(run.view()).toMatchObject({ outcome: 'tie', lanterns: LANTERNS - 1 });
    next();
    for (let i = 2; i <= LANTERNS; i++) {
      answer(null);
      expect(run.view()).toMatchObject({ outcome: 'none', lanterns: LANTERNS - i });
      next();
    }
    expect(run.view().result).toBe('crash');
  });

  it('動ける範囲は -1〜1。乗っていない人や壊れた値は受け付けない', () => {
    const { run, advance } = setup(['a']);
    run.move('a', 5, -9);
    expect(run.view().riders[0]).toMatchObject({ x: 1, z: -1 });
    run.move('a', 'left', Number.NaN);
    expect(run.view().riders[0]).toMatchObject({ x: 0, z: 0 });
    run.move('nobody', 1, 1);
    expect(run.view().riders).toHaveLength(1);
    advance(INTRO_MS);
    expect(run.ready('nobody', 'left')).toBe(false);
    expect(run.ready('a', 'up')).toBe(false);
  });

  it('跳ねるのは0.5秒に1回まで', () => {
    const { run, advance } = setup(['a']);
    expect(run.hop('a')).toBe(true);
    expect(run.hop('a')).toBe(false);
    advance(600);
    expect(run.hop('a')).toBe(true);
  });

  it('みんな降りたら終わる', () => {
    const { run } = setup(['a', 'b']);
    run.leave('a');
    expect(run.view().status).toBe('playing');
    run.leave('b');
    expect(run.view().result).toBe('left');
  });
});
