import { flowerIds, flowers, type GardenBed, growthOf } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { arrange, FloraShapes, lawnTufts, openness, plantBed } from './flora';
import {
  BED_D,
  BED_W,
  bedPosition,
  gardenLayout,
  type PlacedBed,
  pageOf,
  placeBeds,
} from './layout';

const bed = (id: string, plant: GardenBed['plant'] = null): GardenBed => ({
  personId: id,
  name: id,
  ownerId: null,
  mine: false,
  birthday: false,
  plant,
  bouquets: [],
  wateredToday: [],
  wateredByMe: false,
  canPlant: true,
});

const placed = (entry: GardenBed): PlacedBed => ({ bed: entry, index: 0, x: 3, z: -1 });

describe('花壇の並び（#45）', () => {
  it.each([true, false])('6つずつのページで、花壇どうしは重ならない（縦長: %s）', (portrait) => {
    const layout = gardenLayout(portrait);
    expect(layout.columns * layout.rows).toBe(6);
    const spots = Array.from({ length: 18 }, (_, index) => bedPosition(index, layout));
    spots.forEach((a, i) => {
      for (const b of spots.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= BED_W || Math.abs(a.z - b.z) >= BED_D).toBe(true);
      }
    });
    const beds = Array.from({ length: 40 }, (_, index) => bed(`p${index}`));
    const shown = placeBeds(beds, 3, layout);
    expect(shown).toHaveLength(18);
    expect(new Set(shown.map((entry) => pageOf(entry.index, layout)))).toEqual(new Set([2, 3, 4]));
  });
});

describe('花の形と植え方（#45）', () => {
  it.each([0, 1] as const)(
    'どの花も、開いた形と閉じた形を同じ点で持ち、数が壊れていない（細かさ %s）',
    (detail) => {
      const shapes = new FloraShapes(detail);
      for (const flower of flowerIds) {
        for (const part of ['plant', 'cut'] as const) {
          const shape = shapes.get(`${flower}:${part}`);
          const open = shape.getAttribute('position');
          expect(shape.getAttribute('aClosed').count).toBe(open.count);
          expect(
            [...open.array, ...shape.getAttribute('aClosed').array].every(Number.isFinite),
          ).toBe(true);
          // スマホでも軽いよう、1株の三角形の数に上限を置く。
          expect(shape.getIndex()!.count / 3).toBeLessThan(detail ? 11_000 : 6_000);
        }
        const plant = shapes.get(`${flower}:plant`);
        plant.computeBoundingBox();
        // 根は地面から生え、背は、決めた高さくらい。
        expect(plant.boundingBox!.min.y).toBeLessThan(0.02);
        expect(plant.boundingBox!.max.y).toBeGreaterThan(flowers[flower].height * 0.7);
        expect(plant.boundingBox!.max.y).toBeLessThan(flowers[flower].height * 1.6);
      }
      shapes.dispose();
    },
  );

  it('花は花壇の枠の中に植わり、色がわかるまでは、つぼみに色を出さない', () => {
    for (const flower of flowerIds) {
      const at = (wateredDays: number, variety: string | null) =>
        plantBed(
          placed(
            bed('a', {
              flower,
              plantedAt: '2026-06-01T00:00:00Z',
              plantedBy: null,
              growth: growthOf({
                flower,
                wateredDays,
                lastWatered: '2026-06-10',
                plantedOn: '2026-06-01',
                today: '2026-06-10',
              }),
              variety,
              hybrid: false,
              helpers: 1,
              canCut: false,
            }),
          ),
          { hour: 11, evening: false },
        );
      const spec = flowers[flower];
      const bloom = at(spec.days, spec.varieties[0]!.id);
      expect(bloom.every((item) => item.key === `${flower}:plant` && item.open > 0)).toBe(true);
      for (const item of bloom) {
        expect(Math.abs(item.x - 3)).toBeLessThan(BED_W / 2 - 0.08);
        expect(Math.abs(item.z + 1)).toBeLessThan(BED_D / 2 - 0.08);
      }
      const bud = at(spec.days - 1, null);
      expect(bud[0]).toMatchObject({ key: `${flower}:plant`, open: 0 });
      expect(at(0, null)[0]?.key).toBe('mound');
      expect(at(1, null)[0]?.key).toBe('sprout');
    }
  });

  it('チューリップは夜に閉じ、月下美人は夜に開く', () => {
    expect(openness('tulip', true)).toBeLessThan(openness('tulip', false));
    expect(openness('moonflower', true)).toBeGreaterThan(openness('moonflower', false));
  });

  it('花束は選んだ本数だけ並び、知らない色は飛ばす', () => {
    const stems = [
      { flower: 'rose', variety: 'red' },
      { flower: 'rose', variety: 'no-such-colour' },
      { flower: 'wild', variety: 'snow' },
    ] as const;
    expect(arrange(stems, { x: 0, y: 0, z: 0 }, 'a').map((item) => item.key)).toEqual([
      'rose:cut',
      'wild:cut',
    ]);
  });

  it('芝は、花壇の中には生えない', () => {
    const tufts = lawnTufts(
      [{ x: 0, z: 0 }],
      { id: 'lawn', x: 0, width: 4, from: -2, to: 2 },
      400,
      { base: '#88aa66', tip: '#ccee99' },
    );
    expect(tufts.length).toBeGreaterThan(100);
    expect(tufts.some((t) => Math.abs(t.x) < BED_W / 2 && Math.abs(t.z) < BED_D / 2)).toBe(false);
  });
});
