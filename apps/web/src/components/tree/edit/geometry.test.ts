import type { TreePayload } from '@family-tree/shared/pure';
import { layoutTree } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { coupleMiddles, edgePan, lineAt, targetAt } from './geometry';
import { familyOf, targetsFor } from './links';

const person = (id: string, birthSort: number) => ({ id, variants: [], isLiving: true, birthSort });
const union = (id: string, a: string | null, b: string | null, children: string[] = []) => ({
  id,
  partnerAId: a,
  partnerBId: b,
  type: 'marriage' as const,
  version: 1,
  children: children.map((personId, position) => ({
    personId,
    position,
    relation: 'biological' as const,
  })),
});
/** 夫と3人の相手。まん中の人の上を、持ち上げた線が通る。 */
const payload: TreePayload = {
  persons: ['夫', '一', '二', '三', '子1', '子2', '子3'].map((id, i) => person(id, 1950 + i)),
  unions: [
    union('u1', '夫', '一', ['子1', '子2']),
    union('u2', '夫', '二', ['子3']),
    union('u3', '夫', '三'),
  ],
  generatedAt: '',
};
const layout = layoutTree(payload, { startPersonId: null, collapsedParents: [] });
const node = (id: string) => layout.nodes.find((item) => item.personId === id)!;
const family = (id: string) => layout.families.find((item) => item.unionId === id)!;
const middle = (id: string) =>
  [...coupleMiddles(layout).values()].find((item) => item.unionId === id)!;

describe('押した線を決める', () => {
  it('子のすぐ上は、その子の線。きょうだいの横線は、どの子かを聞く', () => {
    const edge = family('u1');
    const [a, b] = edge.links;
    expect(lineAt(layout, { x: a!.x + 6, y: a!.topY - 4 }, 14)).toEqual({
      kind: 'link',
      childId: a!.childPersonId,
      unionId: 'u1',
    });
    expect(lineAt(layout, { x: (a!.x + b!.x) / 2 + 9, y: edge.stemY + 3 }, 14)).toEqual({
      kind: 'family',
      unionId: 'u1',
    });
  });

  it('子が1人なら、親から下りる所もその子の線', () => {
    const edge = family('u2');
    const at = { x: edge.originX, y: (edge.originY + edge.stemY) / 2 };
    expect(lineAt(layout, at, 14)).toMatchObject({ kind: 'link', childId: '子3' });
  });

  it('持ち上げた夫婦の線も、その上で選べる', () => {
    const lifted = layout.marriages.filter((edge) => edge.over);
    expect(lifted.length).toBeGreaterThan(0);
    for (const edge of lifted) {
      const at = { x: (edge.over!.left + edge.over!.right) / 2 + 20, y: edge.over!.y + 5 };
      expect(lineAt(layout, at, 14)).toEqual({ kind: 'couple', unionId: edge.unionId });
    }
  });

  it('遠ければ、何もない所', () => {
    const { minX, minY } = layout.bounds;
    expect(lineAt(layout, { x: minX - 300, y: minY - 300 }, 14)).toBeNull();
  });
});

describe('引いている先を決める', () => {
  const grip = { kind: 'link' as const, childId: '子1', unionId: 'u1' };
  const targets = targetsFor(familyOf(payload), grip);

  it('丸の上なら人、夫婦の線の近くなら夫婦', () => {
    const three = node('三');
    expect(targetAt(layout, targets, { x: three.x + 10, y: three.y }, 24)).toEqual({
      kind: 'person',
      personId: '三',
    });
    const { x, y } = middle('u3');
    expect(targetAt(layout, targets, { x: x + 4, y: y - 8 }, 24)).toEqual({
      kind: 'union',
      unionId: 'u3',
    });
  });

  it('つなげない人の上や、今の夫婦の線、何もない所では、何にもつながない', () => {
    const me = node('子1');
    expect(targetAt(layout, targets, me, 24)).toBeNull();
    expect(targetAt(layout, targets, middle('u1'), 10)).toBeNull();
    expect(targetAt(layout, targets, { x: -9999, y: -9999 }, 24)).toBeNull();
  });
});

it('画面の端に寄るほど、速く送る', () => {
  expect(edgePan(500, 1000)).toBe(0);
  expect(edgePan(10, 1000)).toBeGreaterThan(edgePan(40, 1000));
  expect(edgePan(990, 1000)).toBeLessThan(0);
});
