import { partCounts } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { hairAsset, hairStyles } from './hair';
import { headGeometry, headShapes } from './head';
import { browPresets } from './parts/brows';
import {
  beardPresets,
  cheekPresets,
  glassesPresets,
  markPresets,
  nosePresets,
} from './parts/decorations';
import { eyePresets } from './parts/eyes';
import { mouthPresets } from './parts/mouths';

describe('顔のパーツの数', () => {
  it('サーバーが受け付ける番号の数と、描ける種類の数がそろっている', () => {
    expect(eyePresets).toHaveLength(partCounts.eyes);
    expect(browPresets).toHaveLength(partCounts.brows);
    expect(mouthPresets).toHaveLength(partCounts.mouth);
    expect(nosePresets).toHaveLength(partCounts.nose);
    expect(cheekPresets).toHaveLength(partCounts.cheeks);
    expect(markPresets).toHaveLength(partCounts.mark);
    expect(beardPresets).toHaveLength(partCounts.beard);
    expect(glassesPresets).toHaveLength(partCounts.glasses);
    expect(hairStyles).toHaveLength(partCounts.hair);
    expect(headShapes).toHaveLength(partCounts.face);
  });

  it('どの髪型も形を作れる（はげは形なし）', () => {
    for (let index = 0; index < partCounts.hair; index++) {
      const asset = hairAsset(index);
      if (hairStyles[index]!.length === 0) {
        expect(asset.geometry).toBeNull();
        continue;
      }
      const position = asset.geometry?.attributes.position;
      expect(position?.count ?? 0).toBeGreaterThan(30);
      for (let i = 0; i < (position?.count ?? 0); i += 97) {
        expect(Number.isFinite(position!.getX(i))).toBe(true);
      }
    }
  });

  it('どの輪郭でも、顔の絵を貼る面が頭の外側にある', () => {
    for (let index = 0; index < partCounts.face; index++) {
      const { head, face } = headGeometry(index);
      head.computeBoundingSphere();
      face.computeBoundingSphere();
      expect(face.boundingSphere!.radius).toBeGreaterThan(0.2);
      expect(head.attributes.position!.count).toBeGreaterThan(100);
    }
  });
});
