import { describe, expect, it } from 'vitest';
import { FIRST_THEME, inFirstNight, nextQuestion } from './first-night';

const at = '2026-12-24T00:00:00Z';
const open = { version: 1, step: null, completedAt: null, dismissedAt: null };
/** いまの版を終えた。前の版（1）を終えた人は before。 */
const done = { ...open, version: 1000, completedAt: at };
const before = { ...open, completedAt: at };
const stopped = { ...open, version: 1000, dismissedAt: at };

describe('最初の流れ', () => {
  it('初めての人は灯りの夜で始まり、前からいる人は始まらない', () => {
    expect(inFirstNight({})).toBe(true);
    expect(inFirstNight({ welcome: open })).toBe(true);
    expect(inFirstNight({ welcome: done })).toBe(false);
    // 案内が新しくなって、もう一度案内される人も、最初の流れには入れない。
    expect(inFirstNight({ welcome: before })).toBe(false);
  });

  it('案内が終わっても、最後の質問に答えるまでは続く', () => {
    expect(inFirstNight({ welcome: done, [FIRST_THEME]: open })).toBe(true);
    expect(inFirstNight({ welcome: done, [FIRST_THEME]: done })).toBe(false);
  });

  it('案内のあとはアバター作りに誘い、断ったら最後の質問を出す', () => {
    expect(nextQuestion({ welcome: open, [FIRST_THEME]: open }, '/', [])).toBeNull();
    expect(nextQuestion({ welcome: done, [FIRST_THEME]: open }, '/', [])).toBe('plaza');
    const asked = { welcome: done, [FIRST_THEME]: { ...open, step: 'asked' } };
    expect(nextQuestion(asked, '/', [])).toBe('theme');
    expect(nextQuestion({ welcome: stopped, [FIRST_THEME]: open }, '/', [])).toBe('theme');
  });

  it('ひろばでは、ひろばの案内が終わる（か「あとで」）まで待つ', () => {
    const tours = { welcome: done, [FIRST_THEME]: { ...open, step: 'asked' } };
    expect(nextQuestion(tours, '/plaza', [])).toBeNull();
    expect(nextQuestion(tours, '/plaza', ['plaza'])).toBe('theme');
    expect(nextQuestion({ ...tours, plaza: done }, '/plaza', [])).toBe('theme');
    expect(nextQuestion({ ...tours, plaza: done }, '/plaza/avatar', [])).toBeNull();
  });
});
