import type { TreePayload } from '@family-tree/shared/pure';
import type { LayoutNode, LayoutResult } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { clearOf, closeFamily, elders, frameFamily, reveal } from './framing';

const payload = {
  unions: [
    { partnerAId: 'dad', partnerBId: 'mom', children: [{ personId: 'me' }, { personId: 'sis' }] },
    { partnerAId: 'me', partnerBId: 'wife', children: [{ personId: 'kid' }] },
    { partnerAId: 'sis', partnerBId: 'other', children: [] },
  ],
} as unknown as TreePayload;

function layoutOf(places: Record<string, [number, number]>): LayoutResult {
  const nodes = Object.entries(places).map(
    ([id, [x, y]]) => ({ id, personId: id, x, y, isGhost: false }) as LayoutNode,
  );
  return {
    nodes,
    primaryNodeByPerson: Object.fromEntries(nodes.map((node) => [node.personId, node.id])),
  } as LayoutResult;
}

const pane = { left: 20, top: 80, right: 1000, bottom: 800 };

describe('家系図の最初の位置', () => {
  it('近い家族は、親・きょうだい・配偶者・子', () => {
    expect([...closeFamily(payload, 'me')].sort()).toEqual([
      'dad',
      'kid',
      'me',
      'mom',
      'sis',
      'wife',
    ]);
  });

  it('祖父母と曽祖父母は、そろって入るときだけ最初の画面に見せる', () => {
    const up = {
      unions: [
        ...payload.unions,
        { partnerAId: 'gf', partnerBId: 'gm', children: [{ personId: 'dad' }] },
        { partnerAId: 'ggf', partnerBId: null, children: [{ personId: 'gf' }] },
      ],
    } as unknown as TreePayload;
    const above = elders(up, 'me');
    expect(above).toEqual([['gf', 'gm'], ['ggf']]);
    const layout = layoutOf({
      me: [0, 636],
      dad: [0, 424],
      gf: [-72, 212],
      gm: [72, 212],
      ggf: [-72, 0],
    });
    const top = (bottom: number) => {
      const view = frameFamily(
        layout,
        'me',
        new Set(['me', 'dad']),
        { ...pane, bottom },
        { above },
      )!;
      return (y: number) => y * view.zoom + view.y;
    };
    expect(top(800)(0)).toBeGreaterThan(pane.top);
    // 低い画面では、入りきらない曽祖父をあきらめて、祖父母までにする。
    expect(top(560)(0)).toBeLessThan(pane.top);
    expect(top(560)(212)).toBeGreaterThan(pane.top);
  });

  it('家族がみんな、見せてよい範囲に入る', () => {
    const layout = layoutOf({ dad: [0, 0], mom: [140, 0], me: [0, 212], wife: [140, 212] });
    const view = frameFamily(layout, 'me', new Set(['dad', 'mom', 'me', 'wife']), pane)!;
    for (const node of layout.nodes) {
      const x = node.x * view.zoom + view.x;
      const y = node.y * view.zoom + view.y;
      expect(x).toBeGreaterThan(pane.left);
      expect(x).toBeLessThan(pane.right);
      expect(y).toBeGreaterThan(pane.top);
      expect(y).toBeLessThan(pane.bottom);
    }
  });

  it('入りきらない大家族でも、字は読める大きさのまま、本人は画面の中', () => {
    const layout = layoutOf({ me: [0, 0], far: [9000, 212] });
    const view = frameFamily(layout, 'me', new Set(['me', 'far']), pane)!;
    expect(view.zoom).toBeGreaterThanOrEqual(0.7);
    expect(view.x).toBeGreaterThan(pane.left);
    expect(view.x).toBeLessThan(pane.right);
  });

  it('狭い画面では、遠いきょうだいより、本人のまわりを優先する', () => {
    const layout = layoutOf({
      dad: [400, 0],
      mom: [540, 0],
      me: [0, 212],
      wife: [140, 212],
      s: [1100, 212],
    });
    const phone = { left: 8, top: 76, right: 382, bottom: 732 };
    const view = frameFamily(layout, 'me', new Set(['dad', 'mom', 'me', 'wife', 's']), phone, {
      min: 0.62,
    })!;
    const x = (at: number) => at * view.zoom + view.x;
    expect(x(0)).toBeGreaterThan(phone.left + 20);
    expect(x(400)).toBeLessThan(phone.right);
  });

  it('見えている人を押しても動かさず、隠れる人だけ寄せる', () => {
    const view = { x: 0, y: 0, zoom: 1 };
    expect(reveal(view, { x: 500, y: 400 }, pane)).toBeNull();
    const moved = reveal(view, { x: 1200, y: 400 }, pane)!;
    expect(1200 + moved.x).toBeLessThan(pane.right);
    expect(moved.y).toBe(0);
  });
});

describe('カードに隠れた人を、外へ出す', () => {
  const view = { x: 0, y: 0, zoom: 1 };
  const phone = { left: 12, top: 400, right: 378, bottom: 750 };
  const desk = { left: 20, top: 500, right: 396, bottom: 880 };

  it('隠れていなければ、動かさない', () => {
    expect(clearOf(view, { x: 200, y: 200 }, phone, 390)).toBeNull();
    expect(clearOf(view, { x: 700, y: 700 }, desk, 1440)).toBeNull();
  });

  it('スマホでは、カードの上へ出す', () => {
    const to = clearOf(view, { x: 200, y: 460 }, phone, 390)!;
    expect(to.x).toBe(0);
    expect(clearOf(to, { x: 200, y: 460 }, phone, 390)).toBeNull();
  });

  it('PC で大きく動かすときは、上の親の代が隠れないよう、右へ出す', () => {
    const to = clearOf(view, { x: 120, y: 700 }, desk, 1440)!;
    expect(to.y).toBe(0);
    expect(clearOf(to, { x: 120, y: 700 }, desk, 1440)).toBeNull();
    expect(clearOf(view, { x: 120, y: 460 }, desk, 1440)!.x).toBe(0);
  });

  it('PC では、近いほうへ出す', () => {
    const to = clearOf(view, { x: 380, y: 800 }, desk, 1440)!;
    expect(to.y).toBe(0);
    expect(clearOf(to, { x: 380, y: 800 }, desk, 1440)).toBeNull();
  });
});
