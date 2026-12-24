import { describe, expect, it } from 'vitest';
import {
  type Beats,
  type Cue,
  GRAIN,
  globeShape,
  LOOP,
  looseness,
  OPENING,
  onStage,
  spanOf,
  tinyShape,
} from './lattice';

const beats: Beats = { gather: 2, hold: 3, scatter: 1.5 };
const settled = (cue: Cue) => cue.start + cue.gather;
const leaves = (cue: Cue) => settled(cue) + cue.hold;

describe('灯りの粒', () => {
  it('ばらばらから始まり、そろって、またほどける', () => {
    expect(looseness(0.5, 0.4, 0, beats)).toBe(1);
    expect(looseness(0.5, 0.4, 2, beats)).toBe(0);
    expect(looseness(0.5, 0.4, 5, beats)).toBe(0);
    expect(looseness(0.5, 0.4, spanOf(beats), beats)).toBe(1);
  });

  it('いちばん遅い粒も、そろう時刻には形に収まっている', () => {
    for (const each of [
      beats,
      ...Object.values(LOOP),
      OPENING.fir,
      OPENING.star,
      OPENING.gift,
      OPENING.title,
    ])
      expect(looseness(1, 1, each.gather, each)).toBeLessThan(0.001);
  });

  it('集まるにつれて、戻らずにそろっていく', () => {
    let before = 1;
    for (let t = 0; t <= beats.gather; t += 0.05) {
      const now = looseness(0.3, 0.8, t, beats);
      expect(now).toBeLessThanOrEqual(before);
      before = now;
    }
  });
});

describe('最初の演出の流れ', () => {
  const { fir, trim, star, gift, title, credit, approach, lift, pour, finale, reveal } = OPENING;

  it('ツリー、飾り、星の順に灯り、星まで灯ってから3秒以上見せる', () => {
    expect(settled(trim)).toBeGreaterThan(settled(fir));
    expect(settled(star)).toBeGreaterThan(settled(trim));
    expect(leaves(fir) - settled(star)).toBeGreaterThanOrEqual(3);
    for (const each of [trim, star]) expect(leaves(each)).toBeCloseTo(leaves(fir));
  });

  it('題字は3秒以上、作者の名前は2.5秒以上、そろったまま見せて、一緒にほどける', () => {
    expect(title.start).toBeGreaterThan(leaves(fir));
    expect(title.hold).toBeGreaterThanOrEqual(3);
    expect(settled(credit)).toBeGreaterThan(settled(title));
    expect(credit.hold).toBeGreaterThanOrEqual(2.5);
    expect(Math.abs(leaves(credit) - leaves(title))).toBeLessThan(0.3);
  });

  it('箱は、寄って、ひと呼吸おいてから開き、光が2秒ほどあふれる。ふたが開くまで消えない', () => {
    const near = approach.start + approach.lasts;
    expect(approach.start).toBeGreaterThan(leaves(title));
    expect(lift.start - near).toBeGreaterThanOrEqual(0.5);
    expect(pour.start).toBeGreaterThan(lift.start);
    expect(pour.lasts).toBeGreaterThanOrEqual(2);
    expect(leaves(gift)).toBeGreaterThan(lift.start + lift.lasts);
  });

  it('ログイン欄は、箱が開いてから出る。全体は22秒まで', () => {
    expect(finale).toBeGreaterThan(pour.start + 1.5);
    expect(reveal).toBeGreaterThan(finale);
    expect(finale + LOOP.globe.gather).toBeLessThan(22);
  });
});

describe('かわるがわる灯る形', () => {
  const order = [LOOP.globe, LOOP.tree, LOOP.oak];
  it('いつでも1つか2つが見えていて、最初は前の形が残っていない', () => {
    expect(onStage(-1, order)).toEqual([]);
    expect(onStage(0, order)).toEqual([{ index: 0, t: 0 }]);
    for (let t = 0; t < 90; t += 0.37) {
      const shown = onStage(t, order);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.length).toBeLessThanOrEqual(2);
      for (const each of shown) expect(each.t).toBeLessThan(spanOf(order[each.index]!));
    }
  });
  it('ひとまわりすると、また最初の形に戻る', () => {
    const lap = order.reduce((sum, each) => sum + spanOf(each) - 0.8, 0);
    const [now, before] = onStage(lap + 0.1, order);
    expect(now!.index).toBe(0);
    expect(before!.index).toBe(2);
  });
});

describe('粒の並び', () => {
  it('作者の名前は、どの字も点で描ける', () => {
    const shape = tinyShape('made by rnaka');
    expect(shape.height).toBe(7);
    expect(shape.count).toBeGreaterThan(100);
    expect(shape.grains.length).toBe(shape.count * GRAIN);
  });
  it('地球の粒は、円の中だけに並ぶ', () => {
    const shape = globeShape(40);
    expect(shape.count).toBeGreaterThan(1200);
    expect(shape.count).toBeLessThan(1300);
  });
});
