import { describe, expect, it } from 'vitest';
import {
  ADJUST_RANGE,
  adjustKeys,
  defaultAvatar,
  normalizeAvatar,
  partCounts,
  partKeys,
  randomAvatar,
} from '../src/avatar';
import { seededRandom } from '../src/random';

describe('アバターの番号', () => {
  it('どのパーツも数十種類ある（色と輪郭は少なめでよい）', () => {
    for (const key of ['hair', 'brows', 'eyes', 'nose', 'mouth'] as const) {
      expect(partCounts[key]).toBeGreaterThanOrEqual(20);
    }
  });

  it('範囲外の番号は範囲に収め、小数は丸める', () => {
    const avatar = normalizeAvatar({
      parts: { eyes: 999, mouth: -4, nose: 2.6 },
      adjust: { eyeY: 50, mouthSize: -50 },
      body: { height: 300, build: -1 },
    });
    expect(avatar.parts.eyes).toBe(partCounts.eyes - 1);
    expect(avatar.parts.mouth).toBe(0);
    expect(avatar.parts.nose).toBe(3);
    expect(avatar.adjust.eyeY).toBe(ADJUST_RANGE);
    expect(avatar.adjust.mouthSize).toBe(-ADJUST_RANGE);
    expect(avatar.body).toEqual({ height: 100, build: 0 });
  });

  it('知らない項目は捨て、足りない項目は既定で埋める', () => {
    const fallback = defaultAvatar('someone');
    const avatar = normalizeAvatar({ parts: { hair: 3, secret: 1 }, extra: true }, fallback);
    expect(avatar.parts.hair).toBe(3);
    expect(avatar.parts.eyes).toBe(fallback.parts.eyes);
    expect(Object.keys(avatar.parts).sort()).toEqual([...partKeys].sort());
    expect(Object.keys(avatar)).toEqual(['version', 'parts', 'adjust', 'body', 'outfit']);
  });

  it('以前の形（体の色だけ）や壊れた値でも受け付ける', () => {
    expect(normalizeAvatar({ version: 1, color: '#fff' }).version).toBe(2);
    expect(normalizeAvatar(null).version).toBe(2);
    expect(normalizeAvatar('nope').parts.hair).toBeGreaterThanOrEqual(0);
  });

  it('おまかせは、いつも範囲内の正しい見た目を作る', () => {
    const random = seededRandom(3);
    for (let i = 0; i < 300; i++) {
      const avatar = randomAvatar(random);
      expect(normalizeAvatar(avatar)).toEqual(avatar);
      for (const key of adjustKeys) expect(avatar.adjust[key]).toBe(0);
    }
  });

  it('まだ作っていない人も、人ごとに違う顔で、同じ人はいつも同じ顔', () => {
    expect(defaultAvatar('a')).toEqual(defaultAvatar('a'));
    const faces = new Set(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => JSON.stringify(defaultAvatar(seed).parts)),
    );
    expect(faces.size).toBe(6);
    expect(defaultAvatar('a').parts.beard).toBe(0);
  });
});
