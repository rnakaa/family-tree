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
    for (const each of [beats, ...Object.values(LOOP), OPENING.crest, OPENING.title])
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
  const { crest, title, credit, finale, reveal } = OPENING;

  it('題字は粒が集まってでき、2秒以上とどまる', () => {
    expect(title.gather).toBeGreaterThanOrEqual(1);
    expect(title.hold).toBeGreaterThanOrEqual(2);
  });

  it('作者の名前は、題字がそろってからそろい、題字と一緒にほどける', () => {
    expect(settled(credit)).toBeGreaterThan(settled(title));
    expect(credit.hold).toBeGreaterThanOrEqual(1.5);
    expect(Math.abs(leaves(credit) - leaves(title))).toBeLessThan(0.3);
  });

  it('前の形が帯になって残っているうちに、次の形が集まりはじめる', () => {
    expect(title.start).toBeGreaterThan(leaves(crest));
    expect(title.start).toBeLessThan(crest.start + spanOf(crest));
    expect(finale).toBeGreaterThan(leaves(title));
    expect(finale).toBeLessThan(title.start + spanOf(title));
  });

  it('ログイン欄は、題字がほどけきってから出る。待たせるのは11秒まで', () => {
    expect(reveal).toBeGreaterThanOrEqual(title.start + spanOf(title));
    expect(reveal).toBeLessThan(11);
  });
});

describe('かわるがわる灯る形', () => {
  const order = [LOOP.globe, LOOP.tree, LOOP.town];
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
