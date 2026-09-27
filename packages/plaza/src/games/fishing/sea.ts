import { jstParts, type Season, seasonOf } from '../../decor.js';
import type { FishRarity } from '../../economy.js';
import { type BaitId, type FishSpecies, type FishTime, fishSpecies, kindOf } from './species.js';

/**
 * 海のようす（rnakaa/family-tree#34）：場所の分け方・海の底・時間帯と季節・どの魚が出るか。
 * 座標は x が岸からの距離（m）、y が水面からの深さ（m、下が正）。
 */

/** 距離の分け方：近場・中くらい・沖（沖はボートだけ、#36）。 */
export type DistanceZone = 'near' | 'mid' | 'offshore';
/** 深さの分け方：水面・中層・深場・深海。 */
export type DepthZone = 'surface' | 'middle' | 'deep' | 'abyss';

export const distanceZones = ['near', 'mid', 'offshore'] as const satisfies readonly DistanceZone[];
export const depthZones = [
  'surface',
  'middle',
  'deep',
  'abyss',
] as const satisfies readonly DepthZone[];

/** 近場は 0〜20m、中くらいは 20〜60m、沖は 60m から。 */
export function distanceZoneOf(x: number): DistanceZone {
  if (x < 20) return 'near';
  if (x < 60) return 'mid';
  return 'offshore';
}

/** 水面は 0〜3m、中層は 3〜10m、深場は 10〜30m、深海は 30m から。 */
export function depthZoneOf(y: number): DepthZone {
  if (y < 3) return 'surface';
  if (y < 10) return 'middle';
  if (y < 30) return 'deep';
  return 'abyss';
}

/**
 * 海の底の深さ（m）。近場は 1.5m から 10m へ、中くらいは 30m へ、沖はどんどん深く（深海）なる。
 * ところどころ、ゆるやかに波打つ。
 */
export function seabedDepth(x: number): number {
  const d = Math.max(0, x);
  let base: number;
  if (d <= 20) base = 1.5 + d * 0.43;
  else if (d <= 60) base = 10.1 + (d - 20) * 0.5;
  else if (d <= 160) base = 30.1 + (d - 60) * 1.2;
  else base = 150.1 + (d - 160) * 1.5;
  const wobble = (Math.sin(d * 0.8) * 0.35 + Math.sin(d * 2.3 + 1) * 0.12) * (1 + base / 20);
  return Math.min(300, base + wobble);
}

/** 時間帯（日本時間）：朝 5〜9時・昼 9〜16時・夕方 16〜19時・夜 19〜5時。 */
export function timeOfDay(hour: number): FishTime {
  if (hour >= 5 && hour < 9) return 'morning';
  if (hour >= 9 && hour < 16) return 'day';
  if (hour >= 16 && hour < 19) return 'evening';
  return 'night';
}

export interface SeaClock {
  time: FishTime;
  season: Season;
}

/** その時刻（サーバーの時計）の、時間帯と季節。 */
export function seaClock(now: number): SeaClock {
  const parts = jstParts(new Date(now));
  return { time: timeOfDay(parts.hour), season: seasonOf(parts.month) };
}

/** 遠いほど・深いほど、めずらしい魚に会える（0〜3）。 */
export function richnessAt(x: number, y: number): number {
  return Math.min(3, Math.max(0, x / 60 + y / 30));
}

/** レア度ごとの出やすさ（場所のめずらしさで変わる）。 */
export function rarityOdds(richness: number): Record<FishRarity, number> {
  const r = Math.min(3, Math.max(0, richness));
  return {
    common: Math.max(5, 70 - 22 * r),
    uncommon: 22 + 4 * r,
    rare: 5 + 9 * r,
    epic: 0.5 + 5 * r,
    legendary: 0.1 + 1.2 * r,
  };
}

/** 好きなエサを付けていると、その魚は寄ってきやすい。 */
export const BAIT_BONUS = 2;

/** その魚は、その場所・時間・季節にいるか（すむ深さと距離は、少しはみ出してもよい）。 */
export function livesAt(species: FishSpecies, x: number, y: number, clock: SeaClock): boolean {
  if (kindOf(species) !== 'fish') return false;
  const [top, bottom] = species.depth;
  const [near, far] = species.distance;
  if (y < top - 1 || y > bottom + 1) return false;
  if (x < near - 2 || x > far + 2) return false;
  if (species.times && !species.times.includes(clock.time)) return false;
  if (species.seasons && !species.seasons.includes(clock.season)) return false;
  return true;
}

export interface Spot {
  x: number;
  y: number;
  clock: SeaClock;
  bait: BaitId;
  /** 魚の寄りやすさ（1がふつう）。寄りやすいエサほど、めずらしい魚も来やすい。 */
  lure?: number;
  /** その季節の魚がよく寄ってくるエサ（桜えびなど）。 */
  baitSeason?: Season;
  /** 今日のおみくじのおまけ（場所のめずらしさに少し足す、#43）。 */
  luck?: number;
}

/** その季節のエサを付けていると、その季節の魚が寄ってきやすい。 */
export const SEASON_BAIT_BONUS = 1.5;

/**
 * その場所に出る魚を選ぶ。まず、そこにいる種類にしぼり、レア度ごとの出やすさを種類で分け合う
 * （同じレア度の種類が多くても、そのレア度が出やすくはならない）。
 */
export function pickSpecies(spot: Spot, random: () => number): FishSpecies | null {
  const candidates = fishSpecies.filter((species) => livesAt(species, spot.x, spot.y, spot.clock));
  if (candidates.length === 0) return null;
  const odds = rarityOdds(
    richnessAt(spot.x, spot.y) + ((spot.lure ?? 1) - 1) * 0.6 + (spot.luck ?? 0),
  );
  const perRarity = new Map<FishRarity, number>();
  for (const species of candidates) {
    perRarity.set(species.rarity, (perRarity.get(species.rarity) ?? 0) + 1);
  }
  const weights = candidates.map((species) => {
    let share = odds[species.rarity] / (perRarity.get(species.rarity) ?? 1);
    if (species.baits.includes(spot.bait)) share *= BAIT_BONUS;
    if (spot.baitSeason && species.seasons?.includes(spot.baitSeason)) share *= SEASON_BAIT_BONUS;
    return share;
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = random() * total;
  for (const [index, species] of candidates.entries()) {
    roll -= weights[index]!;
    if (roll <= 0) return species;
  }
  return candidates[candidates.length - 1]!;
}

/** 大きさ（cm）：種類ごとの幅の中で、小さめが多く、大物はまれ。 */
export function sizeOf(species: FishSpecies, random: () => number): number {
  const [min, max] = species.length;
  return Math.round(min + (max - min) * random() ** 2.5);
}
