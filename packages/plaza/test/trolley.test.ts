import { describe, expect, it } from 'vitest';
import {
  ANSWER_MS,
  DEADZONE,
  decide,
  INTRO_MS,
  outcomeOf,
  RESOLVE_MS,
  ROUNDS,
  type TrolleyQuestion,
  TrolleyRun,
  tally,
} from '../src/games/trolley';

const questions: TrolleyQuestion[] = Array.from({ length: ROUNDS }, (_, index) => ({
  category: 'trivia',
  text: `問題${index + 1}`,
  correct: `正解${index + 1}`,
  wrong: `まちがい${index + 1}`,
}));

function setup(players = ['a', 'b', 'c'], random = () => 0.2) {
  let now = 1_000;
  const run = new TrolleyRun({ players, questions, now: () => now, random });
  const advance = (ms: number) => {
    now += ms;
    run.tick();
  };
  return { run, advance };
}

/** 全員を正しい側へ寄せる。 */
function lean(run: TrolleyRun, ids: string[], side: 'left' | 'right') {
  for (const id of ids) run.move(id, side === 'left' ? -0.8 : 0.8, 0);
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
  it('乗り込んだあと、7秒ごとに問題が出る。答えの左右はくじで決まる', () => {
    const { run, advance } = setup();
    expect(run.view().phase).toBe('intro');
    expect(run.view().riders.map((rider) => rider.x)).toEqual([-0.9, 0, 0.9]);
    advance(INTRO_MS);
    const state = run.view();
    expect(state.phase).toBe('question');
    expect(state.question).toEqual({
      category: 'trivia',
      text: '問題1',
      left: '正解1',
      right: 'まちがい1',
    });
    expect(state.phaseEndsAt - state.now).toBe(ANSWER_MS);
    // 締め切り前は、まだ進まない。
    advance(ANSWER_MS - 1);
    expect(run.view().phase).toBe('question');
  });

  it('5問とも多い方が正しければゴールし、全員に報酬と宝箱を配る', () => {
    const { run, advance } = setup(['a', 'b', 'c'], () => 0.7);
    const finished: [string[], number, boolean][] = [];
    run.onFinish = (ids, correct, goal) => finished.push([ids, correct, goal]);
    advance(INTRO_MS);
    for (let round = 0; round < ROUNDS; round++) {
      const answer = run.view().answer!;
      // 2人が正しい側、1人は反対でも、多数決で正しい側へ進む。
      lean(run, ['a', 'b'], answer);
      lean(run, ['c'], answer === 'left' ? 'right' : 'left');
      advance(ANSWER_MS);
      expect(run.view().outcome).toBe('correct');
      expect(run.view().votes).toEqual(
        answer === 'left' ? { left: 2, right: 1 } : { left: 1, right: 2 },
      );
      advance(RESOLVE_MS);
    }
    const state = run.view();
    expect(state.phase).toBe('goal');
    expect(state.status).toBe('over');
    expect(state.result).toBe('goal');
    expect(finished).toEqual([[['a', 'b', 'c'], ROUNDS, true]]);
    const reward = {
      coins: 25,
      capped: false,
      chest: { item: 'crown-gold', coins: 0, duplicate: false },
    };
    run.setReward('a', reward);
    expect(run.view().rewards).toEqual({ a: reward });
  });

  it('間違えた道へ進むと、マグマへ落ちて終わる', () => {
    const { run, advance } = setup(['a', 'b']);
    const finished: [string[], number, boolean][] = [];
    run.onFinish = (ids, correct, goal) => finished.push([ids, correct, goal]);
    advance(INTRO_MS);
    const answer = run.view().answer!;
    lean(run, ['a', 'b'], answer === 'left' ? 'right' : 'left');
    advance(ANSWER_MS);
    expect(run.view().outcome).toBe('wrong');
    advance(RESOLVE_MS);
    expect(run.view().result).toBe('magma');
    expect(run.view().status).toBe('over');
    // 途中で落ちても、正解したぶん（ここでは0問）の報酬を配る。宝箱は開かない。
    expect(finished).toEqual([[['a', 'b'], 0, false]]);
  });

  it('ちょうど半分に分かれると、割れて岩に激突する', () => {
    const { run, advance } = setup(['a', 'b', 'c', 'd']);
    advance(INTRO_MS);
    lean(run, ['a', 'b'], 'left');
    lean(run, ['c', 'd'], 'right');
    advance(ANSWER_MS);
    expect(run.view().outcome).toBe('tie');
    advance(RESOLVE_MS);
    expect(run.view().result).toBe('crash');
  });

  it('だれも寄らずに時間切れになっても、岩に激突する', () => {
    const { run, advance } = setup(['a', 'b']);
    advance(INTRO_MS);
    run.move('a', 0, 0);
    run.move('b', 0.1, 0);
    advance(ANSWER_MS);
    expect(run.view().outcome).toBe('none');
    advance(RESOLVE_MS);
    expect(run.view().result).toBe('crash');
  });

  it('動ける範囲は -1〜1。乗っていない人や壊れた値は受け付けない', () => {
    const { run } = setup(['a']);
    run.move('a', 5, -9);
    expect(run.view().riders[0]).toMatchObject({ x: 1, z: -1 });
    run.move('a', 'left', Number.NaN);
    expect(run.view().riders[0]).toMatchObject({ x: 0, z: 0 });
    run.move('nobody', 1, 1);
    expect(run.view().riders).toHaveLength(1);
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
