import { layoutTree } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { arrange } from './arrange';
import { demoFamily } from './demo/family';
import { createWatch, EFFORTS, WATCH } from './effort';
import { linksOf, pointOn, relativesOf } from './links';
import { pickTags, type Tag } from './names';
import { createRig, project, wholePose } from './rig';

const payload = demoFamily(70);
const made = arrange(payload, layoutTree(payload, { startPersonId: payload.rootPersonId }));
const { links, marks, own } = linksOf(payload, made);

describe('光の筋', () => {
  it('夫婦と、親子の全部に、1本ずつある', () => {
    const couples = payload.unions.filter((u) => u.partnerAId && u.partnerBId).length;
    const children = payload.unions.reduce((sum, u) => sum + u.children.length, 0);
    expect(links.filter((l) => l.kind === 'couple')).toHaveLength(couples);
    expect(links.filter((l) => l.kind === 'child')).toHaveLength(children);
  });

  it('養子・継子・事実婚の筋にも、ほかと違う印が付かない', () => {
    const relations = new Set(payload.unions.flatMap((u) => u.children.map((c) => c.relation)));
    expect(relations).toContain('step');
    expect(relations).toContain('adopted');
    expect(payload.unions.some((u) => u.type === 'partnership')).toBe(true);
    const keys = new Set(links.map((link) => Object.keys(link).sort().join()));
    expect(keys.size).toBe(1);
  });

  it('離婚した夫婦（子あり・子なし）は、筋を切らず、真ん中に印がある', () => {
    const divorced = payload.unions.filter((u) => u.endReason === 'divorce');
    expect(divorced.some((u) => u.children.length > 0)).toBe(true);
    expect(divorced.some((u) => u.children.length === 0)).toBe(true);
    expect(marks).toHaveLength(divorced.length);
    for (const mark of marks) {
      const link = links.find((l) => l.id === mark.linkId)!;
      const middle = pointOn(link, 0.5);
      expect(Math.hypot(mark.x - middle.x, mark.y - middle.y, mark.z - middle.z)).toBeLessThan(
        1e-6,
      );
    }
    // 子への筋は、どれも同じ、印のある所から下りる。
    for (const union of divorced)
      for (const child of union.children) {
        const link = links.find((l) => l.id === `k-${union.id}-${child.personId}`)!;
        const mark = marks.find((m) => m.linkId === `c-${union.id}`)!;
        expect([link.from.x, link.from.y, link.from.z]).toEqual([mark.x, mark.y, mark.z]);
      }
  });

  it('筋の端は、決めた所に着く', () => {
    for (const link of links) {
      for (const [t, end] of [
        [0, link.from],
        [1, link.to],
      ] as const) {
        const p = pointOn(link, t);
        expect(Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z)).toBeLessThan(1e-9);
      }
    }
  });

  it('自分から先祖への道は、上の世代まで途切れない', () => {
    expect(own.has(payload.selfPersonId!)).toBe(true);
    for (const link of links.filter((l) => l.own && l.kind === 'child'))
      expect(own.has(link.people.at(-1)!)).toBe(true);
    const rows = new Set(links.filter((l) => l.own && l.kind === 'child').map((l) => l.row));
    expect(rows).toEqual(new Set([0, 1, 2, 3, 4]));
  });

  it('連れ子は、もとの親とは実の親子のまま', () => {
    const step = payload.unions
      .flatMap((u) => u.children)
      .find((child) => child.relation === 'step')!.personId;
    const { parents } = relativesOf(payload, step);
    expect(parents.map((p) => p.relation).sort()).toEqual(['biological', 'step']);
  });
});

describe('カメラ', () => {
  it('全体を見ると、全員が画面に入る（横長・縦長・真上から）', () => {
    for (const aspect of [1.6, 0.46])
      for (const pitch of [0, 0.3, 1.5]) {
        const pose = wholePose(made, aspect, 0.7, pitch);
        for (const seat of made.seats) {
          const p = project(pose, seat, aspect);
          expect(Math.abs(p.x)).toBeLessThan(1);
          expect(Math.abs(p.y)).toBeLessThan(1);
        }
      }
  });

  it('近づくとき、指の下の点が動かない', () => {
    const pose = wholePose(made, 1, 0.4, 0.3);
    const rig = createRig(pose);
    rig.limit(1, 1000);
    // 中心を通る面の上の点で確かめる。
    const tan = Math.tan((17 * Math.PI) / 180);
    const x = 0.2;
    const y = 0.1;
    rig.zoom(0.5, x, y);
    for (let i = 0; i < 400; i++) rig.step(0.016);
    const after = rig.pose();
    const span = 2 * tan * pose.distance;
    const point = {
      x: pose.target.x + Math.cos(0.4) * x * span + Math.sin(0.4) * Math.sin(0.3) * y * span,
      y: pose.target.y - Math.cos(0.3) * y * span,
      z: pose.target.z - Math.sin(0.4) * x * span + Math.cos(0.4) * Math.sin(0.3) * y * span,
    };
    const before = project(pose, point, 1);
    const now = project(after, point, 1);
    expect(now.x).toBeCloseTo(before.x, 3);
    expect(now.y).toBeCloseTo(before.y, 3);
  });
});

describe('名前の札', () => {
  const tag = (id: string, x: number, score: number): Tag => ({
    id,
    x,
    y: 0,
    width: 50,
    height: 16,
    score,
  });
  it('重なるときは、近い人を残す', () => {
    const chosen = pickTags(
      [tag('far', 0, 1), tag('near', 20, 2), tag('else', 200, 0)],
      new Set(),
      9,
    );
    expect(chosen.map((t) => t.id)).toEqual(['near', 'else']);
  });
  it('わずかな差では、出ている名前を入れ替えない', () => {
    const chosen = pickTags([tag('a', 0, 1), tag('b', 20, 1.05)], new Set(['a']), 9);
    expect(chosen.map((t) => t.id)).toEqual(['a']);
  });
});

describe('描く量の加減', () => {
  const run = (
    watch: ReturnType<typeof createWatch>,
    gapAt: (level: number) => number,
    n = 2000,
  ) => {
    for (let i = 0; i < n; i++) watch.frame(gapAt(watch.level()));
    return watch.level();
  };
  it('追いついていれば、変えない', () => {
    expect(run(createWatch(0), () => 16.7)).toBe(0);
    expect(run(createWatch(0), () => 8.3)).toBe(0);
  });
  it('追いつかなければ、追いつくまで軽くする', () => {
    expect(run(createWatch(0), (level) => (40 * EFFORTS[level]!.ratio ** 2) / 4)).toBe(2);
  });
  it('毎秒30コマに抑えられた端末では、細かさを戻す', () => {
    expect(run(createWatch(1), () => 33.3)).toBe(1);
  });
  it('裏に回っていたあいだは、数えない', () => {
    expect(run(createWatch(0), () => WATCH.away + 1)).toBe(0);
  });
});
