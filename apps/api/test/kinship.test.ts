import type { TreePayload } from '@family-tree/shared';
import { describe, expect, it } from 'vitest';
import { kinship } from '../src/services/relationship.js';

function person(id: string) {
  return {
    id,
    family: null,
    given: id,
    familyKana: null,
    givenKana: null,
    familyRomaji: null,
    givenRomaji: null,
    calledBy: null,
    variants: [],
    gender: null,
    birthYear: null,
    deathYear: null,
    isLiving: true,
    birthSort: null,
    birthOrder: null,
    avatarUrl: null,
    blurhash: null,
  };
}

function union(id: string, a: string | null, b: string | null, children: string[]) {
  return {
    id,
    partnerAId: a,
    partnerBId: b,
    type: 'marriage' as const,
    endReason: null,
    startSort: null,
    children: children.map((personId, index) => ({
      personId,
      relation: 'biological' as const,
      position: index,
    })),
  };
}

// 祖父母 → 親世代（父・叔母） → 自分・いとこ
const payload: TreePayload = {
  selfPersonId: null,
  rootPersonId: 'gf',
  persons: [
    'gf',
    'gm',
    'father',
    'mother',
    'aunt',
    'uncleByMarriage',
    'me',
    'sister',
    'cousin',
    'child',
    'grandchild',
  ].map(person),
  unions: [
    union('u0', 'gf', 'gm', ['father', 'aunt']),
    union('u1', 'father', 'mother', ['me', 'sister']),
    union('u2', 'uncleByMarriage', 'aunt', ['cousin']),
    union('u3', 'me', null, ['child']),
    union('u4', 'child', null, ['grandchild']),
  ],
  generatedAt: '2026-09-21T00:00:00.000Z',
};

describe('続柄の計算', () => {
  it('直系をたどる', () => {
    expect(kinship(payload, 'me', 'father')?.label).toBe('親');
    expect(kinship(payload, 'me', 'gf')?.label).toBe('祖父母');
    expect(kinship(payload, 'me', 'child')?.label).toBe('子');
    expect(kinship(payload, 'me', 'grandchild')?.label).toBe('孫');
    expect(kinship(payload, 'me', 'me')?.label).toBe('本人');
  });

  it('きょうだい・おじおば・いとこを見分ける', () => {
    expect(kinship(payload, 'me', 'sister')?.label).toBe('きょうだい');
    expect(kinship(payload, 'me', 'aunt')?.label).toBe('おじ・おば');
    expect(kinship(payload, 'me', 'cousin')?.label).toBe('いとこ');
    expect(kinship(payload, 'aunt', 'me')?.label).toBe('甥・姪');
  });

  it('血縁でない配偶者は「〜の配偶者」にする', () => {
    const result = kinship(payload, 'me', 'uncleByMarriage');
    expect(result?.inLaw).toBe(true);
    expect(result?.label).toBe('おじ・おばの配偶者');
  });

  it('英語でも表記できる', () => {
    expect(kinship(payload, 'me', 'gf', 'en')?.label).toBe('1st great-grandparent');
    expect(kinship(payload, 'me', 'cousin', 'en')?.label).toBe('1st cousin');
  });

  it('つながりがなければ null', () => {
    const lonely: TreePayload = { ...payload, persons: [...payload.persons, person('stranger')] };
    expect(kinship(lonely, 'me', 'stranger')).toBeNull();
  });
});
