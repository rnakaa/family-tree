import type { TreePayload } from '@family-tree/shared/pure';
import type { LayoutNode, LayoutResult } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { closeFamily, frameFamily, reveal } from './framing';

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
