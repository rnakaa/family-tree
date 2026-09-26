import type { ItemText } from '../catalog/index.js';
import type { FishRarity } from '../economy.js';

/**
 * 釣り（rnakaa/family-tree#33）。横から見た海の中で、エサを動かして魚を釣る。
 *
 * 流れ：ねらう → 投げる → 沈む → さがす（エサを動かす） → つつく → 食いつく（アワセ） →
 * ひっぱり合い（連打で巻く） → 釣れた / にげられた / エサだけ取られた
 *
 * どの魚がいつ食いつくか、釣れたかどうかは、サーバーがこの計算で決める（コインや実績がからむため）。
 * 画面は、投げる力・エサを動かす向き・アワセ・巻いた回数だけを送る。
 *
 * 座標：x は岸からの距離（m）、y は水面からの深さ（m、下が正）。
 */

/** 決めごと。 */
export const FISHING = {
  /** 食いついてから、これだけのあいだに押すと、針にかかる。 */
  hookWindowMs: 600,
  /** 通信の遅れのぶん、サーバーは食いついてから少し長めに待つ（画面に届くまでと、押したのが届くまで）。 */
  hookGraceMs: 200,
  /** 数える巻きの回数は、1秒にこれまで（自動でクリックする道具を防ぐ）。 */
  maxClicksPerSecond: 12,
  /** 1回巻くと進む量（ひっぱり合いは 0〜1。1で釣れる）。 */
  clickGain: 0.045,
  /** ひっぱり合いの始まりの位置。 */
  fightStart: 0.3,
  /** ひっぱり合いの時間の上限。これを過ぎたら、にげられる。 */
  fightMs: 25_000,
  /** エサだけ取られたあと、次に投げられるまで。 */
  restMs: 1500,
  /** 水の中にいる魚の数（エサのまわり）。 */
  fishCount: 6,
  /** 魚がエサに気づいてから、つつき始めるまでの近さ（m）。 */
  nibbleRange: 0.45,
  /** 岸の近く（これより手前）にエサを戻したら、投げ直せる。 */
  reelInX: 0.6,
} as const;

/** 道具の強さ（#35 で、お店で買える道具が増える）。 */
export interface FishingGear {
  /** とどく距離（m、竿）。 */
  castDistance: number;
  /** エサを動かす速さ（m/秒、リール）。 */
  reelSpeed: number;
  /** 1回巻く強さ（×1.0・×1.2・×1.5、リール）。 */
  clickPower: number;
  /** 沈められる深さ（m、糸とおもり）。 */
  maxDepth: number;
  /** 沈む速さ（m/秒、おもり）。 */
  sinkSpeed: number;
}

/** 最初の道具。 */
export const starterGear: FishingGear = {
  castDistance: 14,
  reelSpeed: 1.6,
  clickPower: 1,
  maxDepth: 8,
  sinkSpeed: 1.2,
};

export interface FishSpecies {
  id: string;
  name: ItemText;
  rarity: FishRarity;
  /** すむ深さ（m）と、岸からの距離（m）。 */
  depth: readonly [number, number];
  distance: readonly [number, number];
  /** 大きさ（cm）。 */
  length: readonly [number, number];
  /** 泳ぐ速さ（m/秒）。 */
  speed: number;
  /** ひっぱり合いで引きかえす強さ（1秒に戻す量）。 */
  strength: number;
  /** エサに気づく距離（m）。 */
  sight: number;
  /** 重さの係数（重さ g = 係数 × 長さ cm の3乗）。 */
  weight: number;
  color: string;
  /** 画面での形（ふつうの魚・平たい魚・タコ）。なければ、ふつうの魚。 */
  shape?: 'fish' | 'flat' | 'octopus';
}

const t = (ja: string, en: string, ru: string): ItemText => ({ ja, en, ru });

/**
 * 魚の種類。いまは仮の数種類（#34 で、図鑑とともに増やす）。
 * 浅い所や近い所は小物、深い所や遠い所はレア。
 */
export const fishSpecies: FishSpecies[] = [
  {
    id: 'goby',
    name: t('ハゼ', 'Goby', 'Бычок'),
    rarity: 'common',
    depth: [0.5, 4],
    distance: [0, 7],
    length: [7, 16],
    speed: 0.6,
    strength: 0.04,
    sight: 2.2,
    weight: 0.011,
    color: '#b8a27a',
  },
  {
    id: 'horse-mackerel',
    name: t('アジ', 'Horse mackerel', 'Ставрида'),
    rarity: 'common',
    depth: [1, 6],
    distance: [3, 14],
    length: [14, 32],
    speed: 1.1,
    strength: 0.06,
    sight: 2.6,
    weight: 0.009,
    color: '#8fb4c8',
  },
  {
    id: 'flounder',
    name: t('ヒラメ', 'Flounder', 'Камбала'),
    rarity: 'uncommon',
    depth: [4, 9],
    distance: [5, 14],
    length: [30, 70],
    speed: 0.5,
    strength: 0.08,
    sight: 2,
    weight: 0.012,
    color: '#9a8466',
    shape: 'flat',
  },
  {
    id: 'octopus',
    name: t('タコ', 'Octopus', 'Осьминог'),
    rarity: 'uncommon',
    depth: [3, 8],
    distance: [2, 10],
    length: [30, 60],
    speed: 0.45,
    strength: 0.1,
    sight: 1.8,
    weight: 0.01,
    color: '#c46b5a',
    shape: 'octopus',
  },
  {
    id: 'sea-bream',
    name: t('マダイ', 'Red sea bream', 'Морской карась'),
    rarity: 'rare',
    depth: [5, 12],
    distance: [8, 14],
    length: [30, 80],
    speed: 0.9,
    strength: 0.12,
    sight: 2.4,
    weight: 0.016,
    color: '#e0707a',
  },
];

const speciesById = new Map(fishSpecies.map((species) => [species.id, species]));

export function fishSpeciesById(id: string): FishSpecies | undefined {
  return speciesById.get(id);
}

/** レア度ごとの出やすさ。 */
const rarityWeight: Record<FishRarity, number> = {
  common: 60,
  uncommon: 25,
  rare: 10,
  epic: 4,
  legendary: 1,
};

/** 海の底の深さ（m）。岸の近くは浅く、遠くほど深い。ところどころ、ゆるやかに波打つ。 */
export function seabedDepth(x: number): number {
  const d = Math.max(0, x);
  return Math.min(16, 1.5 + d * 0.62 + Math.sin(d * 0.8) * 0.35 + Math.sin(d * 2.3 + 1) * 0.12);
}

/** 長さ（cm）から重さ（g）。 */
export function fishWeight(species: FishSpecies, length: number): number {
  return Math.round(species.weight * length ** 3);
}

/** 投げた力（0〜1）から、エサが落ちる場所（岸からの距離 m）。画面の「落ちる場所」のしるしにも使う。 */
export function castLanding(gear: FishingGear, power: number): number {
  return FISHING.reelInX + 0.4 + clamp(power, 0, 1) * (gear.castDistance - 1);
}

/** 1回巻いたときに進む量。道具が強いほど、魚が大きいほど（重いほど）変わる。 */
export function reelGain(gear: FishingGear, species: FishSpecies, length: number): number {
  const heft = 1 + Math.max(0, length - species.length[0]) / 100;
  return (FISHING.clickGain * gear.clickPower) / heft;
}

export type FishingPhase =
  | 'ready'
  | 'sinking'
  | 'search'
  | 'nibble'
  | 'bite'
  | 'fight'
  | 'caught'
  | 'escaped'
  | 'missed';

export interface FishCatch {
  species: string;
  /** cm */
  length: number;
  /** g */
  weight: number;
  rarity: FishRarity;
  /** 初めて釣った種類か（サーバーが記録してから決まる。わかるまでは null）。 */
  first: boolean | null;
  /** 記録のID（とっておく・はなすに使う）。 */
  id: string | null;
  /** 初めての種類でもらったコイン。 */
  coins: number;
  /** とっておくか（#37）。選ぶまでは null。 */
  kept: boolean | null;
}

export interface Angler {
  id: string;
  phase: FishingPhase;
  /** エサの場所（投げる前は null）。 */
  bait: { x: number; y: number } | null;
  /** いまの場面が始まった時刻（サーバーの時計）。 */
  phaseAt: number;
  /** ひっぱり合いの進み具合（0〜1）。 */
  progress: number;
  /** かかっている（食いついている）魚。 */
  fish: number | null;
  catch: FishCatch | null;
}

export interface Fish {
  id: number;
  species: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** cm */
  length: number;
  mode: 'roam' | 'approach' | 'nibble' | 'bite' | 'hooked' | 'flee';
}

export interface FishingState {
  status: 'playing';
  /** この状態を作ったときのサーバーの時計。 */
  now: number;
  anglers: Angler[];
  fish: Fish[];
  gear: Record<string, FishingGear>;
}

interface Input {
  dx: number;
  dy: number;
}

function clamp(value: unknown, min: number, max: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(min, number));
}

/**
 * 釣り場の1回ぶん（部屋に1つ）。サーバーが tick() で進め、act() で画面からの操作を受ける。
 * 画面も同じ関数で描く（魚の動きは届いた状態から補間する）。
 */
export class FishingPond {
  private readonly anglers = new Map<string, Angler>();
  private readonly inputs = new Map<string, Input>();
  /** 数えた巻きの時刻（1秒ぶん）。 */
  private readonly clicks = new Map<string, number[]>();
  /** つつく回数の残りと、次につつく時刻（魚ごと）。 */
  private readonly nibbles = new Map<number, { left: number; next: number }>();
  private fish: Fish[] = [];
  private nextFishId = 1;
  private readonly gear: Record<string, FishingGear>;
  private readonly now: () => number;
  private readonly random: () => number;
  private lastTick: number;
  private dirty = true;
  /** 魚が釣れたとき（記録・コイン・実績）。記録が終わったら setCatch で知らせる。 */
  onCatch: ((userId: string, fish: FishCatch) => void) | null = null;
  /** 釣った魚を、とっておくか・はなすか（#37）。 */
  onDecide: ((userId: string, catchId: string, keep: boolean) => void) | null = null;

  constructor(options: {
    players: string[];
    now: () => number;
    random: () => number;
    gear?: (userId: string) => FishingGear;
  }) {
    this.now = options.now;
    this.random = options.random;
    this.lastTick = this.now();
    this.gear = Object.fromEntries(
      options.players.map((id) => [id, options.gear?.(id) ?? starterGear]),
    );
    for (const id of options.players) {
      this.anglers.set(id, {
        id,
        phase: 'ready',
        bait: null,
        phaseAt: this.now(),
        progress: 0,
        fish: null,
        catch: null,
      });
    }
  }

  view(): FishingState {
    return {
      status: 'playing',
      now: this.now(),
      anglers: [...this.anglers.values()].map((angler) => ({
        ...angler,
        bait: angler.bait ? { ...angler.bait } : null,
      })),
      fish: this.fish.map((fish) => ({ ...fish })),
      gear: this.gear,
    };
  }

  private setPhase(angler: Angler, phase: FishingPhase): void {
    angler.phase = phase;
    angler.phaseAt = this.now();
    this.dirty = true;
  }

  /** 画面からの操作。状態が変わったら true。 */
  act(userId: string, action: Record<string, unknown>): boolean {
    const angler = this.anglers.get(userId);
    if (!angler) return false;
    const gear = this.gear[userId] ?? starterGear;
    switch (action.type) {
      case 'cast': {
        if (angler.phase !== 'ready') return false;
        angler.bait = { x: castLanding(gear, clamp(action.power, 0, 1)), y: 0 };
        angler.catch = null;
        angler.progress = 0;
        angler.fish = null;
        this.setPhase(angler, 'sinking');
        return true;
      }
      case 'move': {
        // 向きだけを受け取り、動かすのは tick（速さは道具で決まる）。
        const dx = clamp(action.dx, -1, 1);
        const dy = clamp(action.dy, -1, 1);
        const length = Math.hypot(dx, dy);
        this.inputs.set(userId, length > 1 ? { dx: dx / length, dy: dy / length } : { dx, dy });
        return false;
      }
      case 'hook': {
        if (angler.phase === 'bite') {
          const fish = this.fish.find((entry) => entry.id === angler.fish);
          if (!fish) return false;
          fish.mode = 'hooked';
          angler.progress = FISHING.fightStart;
          this.setPhase(angler, 'fight');
          return true;
        }
        if (angler.phase === 'nibble') {
          // 早すぎた：魚がおどろいて、にげる。
          this.spook(angler);
          return true;
        }
        return false;
      }
      case 'reel': {
        if (angler.phase !== 'fight') return false;
        const fish = this.fish.find((entry) => entry.id === angler.fish);
        const species = fish ? fishSpeciesById(fish.species) : undefined;
        if (!fish || !species) return false;
        const accepted = this.acceptClicks(userId, Math.floor(clamp(action.count, 0, 100)));
        if (accepted === 0) return false;
        angler.progress = Math.min(
          1,
          angler.progress + accepted * reelGain(gear, species, fish.length),
        );
        if (angler.progress >= 1) this.land(angler, fish, species);
        this.dirty = true;
        return true;
      }
      case 'decide': {
        const fishCatch = angler.catch;
        if (angler.phase !== 'caught' || !fishCatch?.id || fishCatch.kept !== null) return false;
        fishCatch.kept = action.keep === true;
        this.onDecide?.(userId, fishCatch.id, fishCatch.kept);
        this.dirty = true;
        return true;
      }
      case 'again': {
        if (angler.phase !== 'caught' && angler.phase !== 'escaped' && angler.phase !== 'missed') {
          return false;
        }
        angler.bait = null;
        this.setPhase(angler, 'ready');
        return true;
      }
      default:
        return false;
    }
  }

  /** 1秒に数える巻きの回数の上限を守って、数える回数を返す。 */
  private acceptClicks(userId: string, count: number): number {
    const now = this.now();
    const recent = (this.clicks.get(userId) ?? []).filter((at) => now - at < 1000);
    const accepted = Math.max(0, Math.min(count, FISHING.maxClicksPerSecond - recent.length));
    for (let index = 0; index < accepted; index++) recent.push(now);
    this.clicks.set(userId, recent);
    return accepted;
  }

  /** 釣れた（記録はサーバーの係に任せる）。 */
  private land(angler: Angler, fish: Fish, species: FishSpecies): void {
    angler.catch = {
      species: species.id,
      length: fish.length,
      weight: fishWeight(species, fish.length),
      rarity: species.rarity,
      first: null,
      id: null,
      coins: 0,
      kept: null,
    };
    this.fish = this.fish.filter((entry) => entry.id !== fish.id);
    angler.fish = null;
    this.setPhase(angler, 'caught');
    this.onCatch?.(angler.id, angler.catch);
  }

  /** 記録が終わった釣果を、画面に届ける。 */
  setCatch(userId: string, record: { id: string; first: boolean; coins: number }): void {
    const angler = this.anglers.get(userId);
    if (!angler?.catch) return;
    angler.catch = { ...angler.catch, ...record };
    this.dirty = true;
  }

  private spook(angler: Angler): void {
    const fish = this.fish.find((entry) => entry.id === angler.fish);
    if (fish) fish.mode = 'flee';
    angler.fish = null;
    this.setPhase(angler, 'search');
  }

  /** 時間を進める。画面に配り直すなら true。 */
  tick(): boolean {
    const now = this.now();
    const dt = Math.min(0.5, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;
    if (dt > 0) {
      for (const angler of this.anglers.values()) this.moveBait(angler, dt, now);
      this.spawnFish();
      for (const fish of this.fish) this.moveFish(fish, dt, now);
      this.fish = this.fish.filter((fish) => this.near(fish, 16));
      if (this.fish.length > 0) this.dirty = true;
    }
    const changed = this.dirty;
    this.dirty = false;
    return changed;
  }

  private moveBait(angler: Angler, dt: number, now: number): void {
    const bait = angler.bait;
    if (!bait) return;
    const gear = this.gear[angler.id] ?? starterGear;
    if (angler.phase === 'fight') {
      // ひっぱり合い：魚が引きかえし、時間が過ぎたら、にげられる。
      const fish = this.fish.find((entry) => entry.id === angler.fish);
      const species = fish ? fishSpeciesById(fish.species) : undefined;
      if (!fish || !species) {
        this.setPhase(angler, 'escaped');
        return;
      }
      const pull = species.strength * (1 + Math.max(0, fish.length - species.length[0]) / 80);
      angler.progress -= pull * dt;
      if (angler.progress <= 0 || now - angler.phaseAt > FISHING.fightMs) {
        fish.mode = 'flee';
        angler.fish = null;
        angler.progress = 0;
        this.setPhase(angler, 'escaped');
      }
      this.dirty = true;
      return;
    }
    if (angler.phase === 'missed' && now - angler.phaseAt > FISHING.restMs) {
      angler.bait = null;
      this.setPhase(angler, 'ready');
      return;
    }
    if (!['sinking', 'search', 'nibble', 'bite'].includes(angler.phase)) return;
    // 食いついたのに押さなかった：エサだけ取られる。
    if (
      angler.phase === 'bite' &&
      now - angler.phaseAt > FISHING.hookWindowMs + FISHING.hookGraceMs
    ) {
      const fish = this.fish.find((entry) => entry.id === angler.fish);
      if (fish) fish.mode = 'flee';
      angler.fish = null;
      this.setPhase(angler, 'missed');
      return;
    }
    const input = this.inputs.get(angler.id) ?? { dx: 0, dy: 0 };
    // つついているときにエサを動かすと、魚がおどろいて離れる。
    if (
      (angler.phase === 'nibble' || angler.phase === 'bite') &&
      (input.dx !== 0 || input.dy !== 0)
    ) {
      this.spook(angler);
    }
    const floor = Math.min(gear.maxDepth, seabedDepth(bait.x) - 0.2);
    let vy = gear.sinkSpeed;
    if (input.dy < 0) vy = input.dy * gear.reelSpeed;
    else if (input.dy > 0) vy = gear.sinkSpeed + input.dy * gear.reelSpeed;
    const before = { ...bait };
    bait.x = clamp(bait.x + input.dx * gear.reelSpeed * dt, 0, gear.castDistance);
    bait.y = clamp(bait.y + vy * dt, 0, Math.max(0.3, floor));
    if (bait.x !== before.x || bait.y !== before.y) this.dirty = true;
    if (
      angler.phase === 'sinking' &&
      (input.dx !== 0 || input.dy !== 0 || bait.y >= floor - 0.05)
    ) {
      this.setPhase(angler, 'search');
    }
    // 岸まで巻いて水面に出したら、投げ直せる。
    if (bait.x <= FISHING.reelInX && bait.y <= 0.2 && angler.phase === 'search') {
      angler.bait = null;
      this.setPhase(angler, 'ready');
    }
  }

  /** 魚がエサの近くにいるか（遠くの魚は消す）。 */
  private near(fish: Fish, range: number): boolean {
    if (fish.mode === 'hooked') return true;
    for (const angler of this.anglers.values()) {
      if (angler.bait && Math.hypot(fish.x - angler.bait.x, fish.y - angler.bait.y) < range) {
        return true;
      }
    }
    return false;
  }

  /** エサのまわりに魚を足す（その場所にすむ種類から、レア度で選ぶ）。 */
  private spawnFish(): void {
    const baits = [...this.anglers.values()].flatMap((angler) =>
      angler.bait && angler.phase !== 'fight' ? [angler.bait] : [],
    );
    for (const bait of baits) {
      if (this.fish.length >= FISHING.fishCount) return;
      // エサから少し離れたところに出て、泳いで寄ってくる。
      const side = this.random() < 0.5 ? -1 : 1;
      const x = clamp(bait.x + side * (3 + this.random() * 4), 0.5, 15);
      const y = clamp(bait.y + (this.random() - 0.5) * 4, 0.4, seabedDepth(x) - 0.3);
      const candidates = fishSpecies.filter(
        (species) =>
          y >= species.depth[0] - 1 &&
          y <= species.depth[1] + 1 &&
          x >= species.distance[0] - 1 &&
          x <= species.distance[1] + 1,
      );
      if (candidates.length === 0) continue;
      const species = this.pick(candidates);
      const length = Math.round(
        species.length[0] + this.random() ** 2 * (species.length[1] - species.length[0]),
      );
      const heading = this.random() < 0.5 ? -1 : 1;
      this.fish.push({
        id: this.nextFishId++,
        species: species.id,
        x,
        y,
        vx: heading * species.speed,
        vy: 0,
        length,
        mode: 'roam',
      });
    }
  }

  private pick(candidates: FishSpecies[]): FishSpecies {
    const total = candidates.reduce((sum, species) => sum + rarityWeight[species.rarity], 0);
    let roll = this.random() * total;
    for (const species of candidates) {
      roll -= rarityWeight[species.rarity];
      if (roll <= 0) return species;
    }
    return candidates[candidates.length - 1]!;
  }

  /** エサを見ている人（1匹の魚が見るのは、いちばん近いエサ）。 */
  private anglerFor(fish: Fish): Angler | undefined {
    let best: Angler | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const angler of this.anglers.values()) {
      if (!angler.bait) continue;
      const distance = Math.hypot(fish.x - angler.bait.x, fish.y - angler.bait.y);
      if (distance < bestDistance) {
        best = angler;
        bestDistance = distance;
      }
    }
    return best;
  }

  private moveFish(fish: Fish, dt: number, now: number): void {
    const species = fishSpeciesById(fish.species);
    if (!species) return;
    const angler = this.anglerFor(fish);
    const bait = angler?.bait;
    if (fish.mode === 'hooked' && bait) {
      // かかった魚は、エサのまわりで暴れる。
      fish.x = bait.x + Math.sin(now / 180 + fish.id) * 0.5;
      fish.y = bait.y + Math.cos(now / 240 + fish.id) * 0.3;
      fish.vx = Math.cos(now / 180 + fish.id);
      return;
    }
    if (fish.mode === 'flee') {
      fish.x += fish.vx * 2.2 * dt;
      fish.y = clamp(fish.y + fish.vy * dt, 0.3, seabedDepth(fish.x) - 0.2);
      return;
    }
    const free =
      !!angler &&
      !!bait &&
      (angler.phase === 'sinking' || angler.phase === 'search') &&
      angler.fish === null;
    const distance = bait ? Math.hypot(bait.x - fish.x, bait.y - fish.y) : Number.POSITIVE_INFINITY;
    if (fish.mode === 'roam' && free && distance < species.sight) {
      fish.mode = 'approach';
      angler!.fish = fish.id;
    }
    if (fish.mode === 'approach' && bait && angler) {
      if (angler.fish !== fish.id || distance > species.sight * 1.6) {
        // ほかの魚が先に来た・エサが遠くへ行った：あきらめる。
        if (angler.fish === fish.id) angler.fish = null;
        fish.mode = 'roam';
      } else if (distance < FISHING.nibbleRange) {
        fish.mode = 'nibble';
        this.nibbles.set(fish.id, {
          left: 1 + Math.floor(this.random() * 3),
          next: now + 300 + this.random() * 500,
        });
        this.setPhase(angler, 'nibble');
      } else {
        const speed = species.speed * 1.3;
        fish.vx = ((bait.x - fish.x) / distance) * speed;
        fish.vy = ((bait.y - fish.y) / distance) * speed;
        fish.x += fish.vx * dt;
        fish.y += fish.vy * dt;
        return;
      }
    }
    if ((fish.mode === 'nibble' || fish.mode === 'bite') && bait && angler) {
      // エサのそばで、つつく。エサを大きく動かしたら、魚は離れる。
      fish.x = bait.x - Math.sign(fish.vx || 1) * 0.35;
      fish.y = bait.y + 0.05;
      if (fish.mode === 'nibble') {
        const state = this.nibbles.get(fish.id);
        if (state && now >= state.next) {
          state.left -= 1;
          state.next = now + 350 + this.random() * 550;
          this.dirty = true;
          if (state.left <= 0) {
            fish.mode = 'bite';
            this.nibbles.delete(fish.id);
            this.setPhase(angler, 'bite');
          }
        }
      }
      return;
    }
    // ふだんは、すむ深さのあたりを行ったり来たり。
    if (this.random() < dt * 0.4) fish.vx = -fish.vx;
    if (this.random() < dt * 0.6) fish.vy = (this.random() - 0.5) * species.speed * 0.6;
    const [top, bottom] = species.depth;
    if (fish.y < top) fish.vy = Math.abs(fish.vy) + 0.05;
    if (fish.y > bottom) fish.vy = -Math.abs(fish.vy) - 0.05;
    fish.x += fish.vx * dt;
    fish.y = clamp(fish.y + fish.vy * dt, 0.3, seabedDepth(fish.x) - 0.2);
  }
}
