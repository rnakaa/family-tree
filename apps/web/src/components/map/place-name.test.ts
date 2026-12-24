import { describe, expect, it } from 'vitest';
import { LED_GATHER } from '../lights/led-draw';
import {
  gatherAgain,
  NAME_RETURN,
  NAME_TONES,
  NAME_UNTIE,
  newName,
  scatterOf,
  stepName,
} from './place-name';

/** shown のまま、1になる（または0になる）までの秒数。 */
function secondsTo(goal: number, name: ReturnType<typeof newName>, shown: boolean) {
  let seconds = 0;
  while (name.p !== goal && seconds < 5) {
    stepName(name, shown, 0.01);
    seconds += 0.01;
  }
  return seconds;
}

describe('地図の地名の集まり方', () => {
  it('灯りがともると、題字と同じ長さで集まる', () => {
    expect(secondsTo(1, newName(), true)).toBeCloseTo(LED_GATHER, 1);
  });

  it('隠れると短くほどけ、また出るときは短く集まる', () => {
    const name = newName();
    secondsTo(1, name, true);
    expect(secondsTo(0, name, false)).toBeCloseTo(NAME_UNTIE, 1);
    expect(secondsTo(1, name, true)).toBeCloseTo(NAME_RETURN, 1);
  });

  it('一瞬だけ隠れても、はじめから集まり直さない', () => {
    const name = newName();
    secondsTo(1, name, true);
    stepName(name, false, 0.05);
    expect(name.p).toBeGreaterThan(0.8);
    stepName(name, true, 0.1);
    expect(name.p).toBe(1);
  });

  it('選ぶと、いちどほどけてから、ゆっくり集まり直す', () => {
    const name = newName();
    secondsTo(1, name, true);
    gatherAgain(name);
    expect(secondsTo(0, name, true)).toBeCloseTo(NAME_UNTIE, 1);
    expect(secondsTo(1, name, true)).toBeCloseTo(LED_GATHER, 1);
  });

  it('集まっている途中で選んでも、やり直さない', () => {
    const name = newName();
    stepName(name, true, 0.5);
    gatherAgain(name);
    expect(name.again).toBe(false);
  });

  it('どの点も、終わりの時刻にはそろっている', () => {
    for (const order of [0, 0.5, 1])
      for (const h of [0, 0.5, 1]) {
        expect(scatterOf(order, h, 0)).toBe(1);
        expect(scatterOf(order, h, LED_GATHER)).toBeCloseTo(0, 5);
      }
  });

  it('そろった点の明るさは、80〜110%におさまる', () => {
    expect(Math.min(...NAME_TONES)).toBeGreaterThanOrEqual(0.8);
    expect(Math.max(...NAME_TONES)).toBeLessThanOrEqual(1.1);
  });
});
