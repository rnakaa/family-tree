import type { TreePayload, TreePerson } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import type { MappedPlace } from '@/lib/api';
import { buildGeography } from './model';

function person(id: string, living: boolean, birthYear = 1980): TreePerson {
  return {
    id,
    variants: [],
    isLiving: living,
    birthYear,
    deathYear: living ? null : 2010,
  } as TreePerson;
}

function place(id: string, lng: number, lat: number, births: string[], graves: string[] = []) {
  const markers: MappedPlace['markers'] = [];
  if (births.length > 0) markers.push({ kind: 'birth', personIds: births });
  if (graves.length > 0) markers.push({ kind: 'grave', personIds: graves });
  return { id, name: id, address: null, lat, lng, markers } satisfies MappedPlace;
}

// 東京に生きている人が2人、大阪と札幌に1人ずつ。那覇の人は亡くなっている。
const payload = {
  persons: [
    person('t1', true),
    person('t2', true),
    person('o1', true),
    person('s1', true),
    person('n1', false, 1930),
  ],
  unions: [],
  generatedAt: '2026-09-26T00:00:00.000Z',
} as unknown as TreePayload;

const places: MappedPlace[] = [
  place('tokyo', 139.69, 35.69, ['t1', 't2']),
  place('osaka', 135.5, 34.69, ['o1']),
  place('sapporo', 141.35, 43.06, ['s1']),
  place('naha', 127.68, 26.21, ['n1'], ['n1']),
];

const now = new Date().getFullYear();

describe('地図：いまの家族のつながり', () => {
  it('生きている家族の出身地どうしを、全員つなぐ（亡くなった方は入らない）', () => {
    const { living } = buildGeography(places, payload, now);
    // 東京・大阪・札幌の3か所なので、3本（那覇へは引かない）。
    expect(living.features).toHaveLength(3);
    const counts = living.features.map((feature) => feature.properties?.count).sort();
    // 東京の2人 × 大阪の1人、東京の2人 × 札幌の1人、大阪 × 札幌。
    expect(counts).toEqual([1, 2, 2]);
  });

  it('同じ場所の人どうしは線にしない', () => {
    const onlyTokyo = [places[0]!];
    expect(buildGeography(onlyTokyo, payload, now).living.features).toHaveLength(0);
  });

  it('過去の年を見ているときは、いまのつながりは出さない', () => {
    const past = buildGeography(places, payload, now - 30);
    expect(past.living.features).toHaveLength(0);
    expect(past.farthestLivingKm).toBe(0);
  });

  it('いちばん離れた家族の距離（札幌と大阪のあいだ）', () => {
    const { farthestLivingKm } = buildGeography(places, payload, now);
    expect(farthestLivingKm).toBeGreaterThan(900);
    expect(farthestLivingKm).toBeLessThan(1200);
  });
});
