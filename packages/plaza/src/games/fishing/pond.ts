import type { Season } from '../../decor.js';
import type { ChestPrize, FishRarity } from '../../economy.js';
import { pickSpecies, seabedDepth, seaClock, sizeOf } from './sea.js';
import {
  type BaitId,
  type CatchKind,
  type FishSpecies,
  fishSpeciesById,
  fishWeight,
  kindOf,
} from './species.js';

/**
 * 釣り（rnakaa/family-tree#33・#34）。横から見た海の中で、エサを動かして魚を釣る。
 *
 * 流れ：ねらう → 投げる → 沈む → さがす（エサを動かす） → つつく → 食いつく（アワセ） →
 * ひっぱり合い（連打で巻く） → 釣れた / にげられた / エサだけ取られた
 * 海の底に落ちている物（長靴・空き缶・流木、まれに宝箱）は、エサを引きずると引っかかる。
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
  /** 1回巻くと進む量（ひっぱり合いは 0〜1。1で釣れる）。大きい魚ほど少なくなる。 */
  clickGain: 0.045,
  /** ひっぱり合いの始まりの位置。 */
  fightStart: 0.3,
  /** ひっぱり合いの時間の上限。大きい魚ほど長い（1cm ごとに少し、いちばん長くて +20秒）。 */
  fightMs: 25_000,
  fightMsPerCm: 80,
  fightMsExtra: 20_000,
  /** エサだけ取られたあと、次に投げられるまで。 */
  restMs: 1500,
  /** 水の中にいる魚の数（エサのまわり。群れのぶん、少しはみ出すことがある）。 */
  fishCount: 8,
  /** 魚がエサに気づいてから、つつき始めるまでの近さ（m）。 */
  nibbleRange: 0.45,
  /** 岸の近く（これより手前）にエサを戻したら、投げ直せる。 */
  reelInX: 0.6,
  /** 魚のかわりに、海の底に物が落ちている確率。宝箱（1日1個まで）は、そのうちの一部。 */
  junkChance: 0.05,
  treasureShare: 0.15,
  /** エサが、これより近くを通ると、海の底の物に引っかかる（m）。 */
  snagRange: 0.35,
  /** 速い魚は、ときどき急に走る（1秒あたり、速さが 1m/秒を超えたぶんに比例）。 */
  runChance: 0.35,
  runMs: 900,
  /** 走っているあいだの、引く力の倍率。 */
  runPull: 3,
  /** ボートを出せる人数（#36）。 */
  boatCrew: 2,
  /** ボートの場所（沖。岸からの距離 m）。 */
  boatX: 90,
  /** ボートからは、ボートのまわりにエサを垂らす（前後 m）。 */
  boatDrop: 4,
  /** ボートから、エサを動かせる範囲（前後 m）。 */
  boatRange: 14,
  /** 大物（まわりの人が手伝える）：エピック以上か、これより大きい魚（cm）。 */
  bigFishCm: 80,
} as const;

/** 道具の強さ（#35：竿・糸・おもり・リールで変わる）。 */
export interface FishingGear {
  /** とどく距離（m、竿）。 */
  castDistance: number;
  /** ねらいのぶれ（落ちる場所が、この割合だけ前後する。竿がいいほど小さい）。 */
  scatter: number;
  /** エサを動かす速さ（m/秒、リール）。 */
  reelSpeed: number;
  /** 1回巻く強さ（×1.0〜×1.8、リール）。 */
  clickPower: number;
  /** 沈められる深さ（m、糸）。 */
  maxDepth: number;
  /** 切れにくさ（魚が急に走ったときの引く力を、これで割る。糸）。 */
  lineStrength: number;
  /** 沈む速さ（m/秒、おもり）。 */
  sinkSpeed: number;
}

/** 最初の道具（みんな持っている）。浅くて近い所にしか、とどかない。 */
export const starterGear: FishingGear = {
  castDistance: 15,
  scatter: 0.12,
  reelSpeed: 1.6,
  clickPower: 1,
  maxDepth: 6,
  lineStrength: 1,
  sinkSpeed: 1.2,
};

/** 釣りに使うもの：道具と、エサ（種類と、魚の寄りやすさ）。 */
export interface Tackle {
  gear: FishingGear;
  bait: BaitId;
  /** 魚の寄りやすさ（1がふつう。ただのミミズは少し寄りにくい）。 */
  lure: number;
  /** その季節の魚がよく寄ってくるエサ（桜えびなど）。 */
  season?: Season;
  /** 今日のおみくじのおまけ（めずらしい魚が少しだけ出やすい、#43）。 */
  luck?: number;
}

/** エサを持っていないときの、ただのミミズ（いくらでも使えるが、魚は寄りにくい）。 */
export const freeBait = { bait: 'worm', lure: 0.8 } as const satisfies Partial<Tackle>;

const starterTackle: Tackle = { gear: starterGear, ...freeBait };

/** 投げた力（0〜1）から、エサが落ちる場所（岸からの距離 m）。画面の「落ちる場所」のしるしにも使う。 */
export function castLanding(gear: FishingGear, power: number): number {
  return FISHING.reelInX + 0.4 + clamp(power, 0, 1) * (gear.castDistance - 1);
}

/** ボート（#36）。沖に浮かび、みんなで乗る。 */
export interface Boat {
  x: number;
  /** 出した時刻（サーバーの時計）。 */
  since: number;
}

/** ねらう場所：岸からは竿で投げ、ボートからはボートのまわりに垂らす。 */
export function castTarget(gear: FishingGear, power: number, boat: Boat | null): number {
  if (boat) return boat.x + (clamp(power, 0, 1) - 0.5) * 2 * FISHING.boatDrop;
  return castLanding(gear, power);
}

/** 大物（まわりの人が手伝える）か。 */
export function isBigFish(species: FishSpecies, length: number): boolean {
  if (kindOf(species) !== 'fish') return false;
  return species.rarity === 'epic' || species.rarity === 'legendary' || length >= FISHING.bigFishCm;
}

/** 1回巻いたときに進む量。道具が強いほど多く、魚が大きいほど（種類をまたいで、長さで）少ない。 */
export function reelGain(gear: FishingGear, _species: FishSpecies, length: number): number {
  return (FISHING.clickGain * gear.clickPower) / (1 + length / 80);
}

/** ひっぱり合いの時間の上限（ms）。 */
export function fightLimit(length: number): number {
  return FISHING.fightMs + Math.min(FISHING.fightMsExtra, length * FISHING.fightMsPerCm);
}

/** 1秒あたりに急に走る見込み。速い魚ほど多い（1m/秒より遅い魚は走らない）。 */
export function runRate(species: FishSpecies): number {
  return Math.max(0, species.speed - 1) * FISHING.runChance;
}

/**
 * ひっぱり合いで魚が引きかえす力（1秒あたり）。同じ種類なら大きい個体ほど強く、
 * 粘りのない魚は、終わりに近づくほど疲れて弱る。
 */
export function pullOf(species: FishSpecies, length: number, elapsed: number): number {
  const [min, max] = species.length;
  const size = max > min ? (length - min) / (max - min) : 0;
  const left = Math.max(0, 1 - elapsed / fightLimit(length));
  const tired = species.stamina + (1 - species.stamina) * left;
  return species.strength * (0.8 + 0.4 * size) * tired;
}

/** ひっぱり合いのいま。 */
export interface Fight {
  /** 0〜1。1で釣れる、0でにげられる。 */
  progress: number;
  /** 始まってからの時間（ms）。 */
  elapsed: number;
  /** 走っているあいだは、その終わり（elapsed の ms）。 */
  runUntil: number;
}

/**
 * 魚が引きかえす（dt ms ぶん）。速い魚は、ときどき急に走る。切れにくい糸ほど、走られても
 * 引かれにくい。引いた力を返す。
 */
export function pullBack(
  fight: Fight,
  species: FishSpecies,
  length: number,
  dt: number,
  random: () => number,
  lineStrength = 1,
): number {
  fight.elapsed += dt;
  if (fight.elapsed >= fight.runUntil && random() < (dt / 1000) * runRate(species)) {
    fight.runUntil = fight.elapsed + FISHING.runMs;
  }
  const running = fight.elapsed < fight.runUntil;
  const burst = running ? Math.max(1, FISHING.runPull / lineStrength) : 1;
  const pull = pullOf(species, length, fight.elapsed) * burst;
  fight.progress -= (pull * dt) / 1000;
  return pull;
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
  /** 魚・はずれ・宝箱。 */
  kind: CatchKind;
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
  /** 家族の記録（その種類でいちばん大きい）になった。 */
  record: boolean;
  /** 宝箱の中身（宝箱のときだけ。その日の数を過ぎていたら空っぽで null）。 */
  prize: ChestPrize | null;
  /** 巻くのを手伝ってくれた人（#36）。 */
  helpers: string[];
}

/** サーバーが記録したあとで、釣果に足すもの。 */
export interface CatchResult {
  id: string;
  first: boolean;
  coins: number;
  record?: boolean;
  prize?: ChestPrize | null;
}

export interface Angler {
  id: string;
  phase: FishingPhase;
  /** エサの場所（投げる前は null）。 */
  bait: { x: number; y: number } | null;
  /** 付けているエサの種類と、魚の寄りやすさ（#35）。 */
  baitType: BaitId;
  lure: number;
  /** いまの場面が始まった時刻（サーバーの時計）。 */
  phaseAt: number;
  /** ひっぱり合いの進み具合（0〜1）。 */
  progress: number;
  /** ひっぱり合いの終わり（サーバーの時計。これを過ぎたら、にげられる）。 */
  fightEndsAt: number | null;
  /** 魚が急に走って、強く引いている。 */
  running: boolean;
  /** かかっているのが大物（まわりの人が手伝える、#36）。 */
  big: boolean;
  /** いまのひっぱり合いを手伝っている人。 */
  helpers: string[];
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
  /** 群れの印（同じ群れの魚は、いっしょに泳ぐ）。 */
  school: number | null;
}

export interface FishingState {
  status: 'playing';
  /** この状態を作ったときのサーバーの時計。 */
  now: number;
  anglers: Angler[];
  fish: Fish[];
  gear: Record<string, FishingGear>;
  /** ボートで沖に出ているとき（#36）。 */
  boat: Boat | null;
}

interface Input {
  dx: number;
  dy: number;
}

function clamp(value: unknown, min: number, max: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(min, number));
}

/** はずれの出やすさ（長靴・空き缶・流木）。 */
const junkOdds: [string, number][] = [
  ['boot', 45],
  ['can', 35],
  ['driftwood', 20],
];

/**
 * 釣り場の1回ぶん（部屋に1つ）。サーバーが tick() で進め、act() で画面からの操作を受ける。
 * 画面は届いた状態から描く（魚の動きは補間する）。
 */
export class FishingPond {
  private readonly anglers = new Map<string, Angler>();
  private readonly inputs = new Map<string, Input>();
  /** 数えた巻きの時刻（1秒ぶん）。 */
  private readonly clicks = new Map<string, number[]>();
  /** つつく回数の残りと、次につつく時刻（魚ごと）。 */
  private readonly nibbles = new Map<number, { left: number; next: number }>();
  /** ひっぱり合い（人ごと）。 */
  private readonly fights = new Map<string, Fight>();
  private fish: Fish[] = [];
  private boat: Boat | null = null;
  private nextFishId = 1;
  private nextSchool = 1;
  private readonly gear: Record<string, FishingGear>;
  /** エサの季節（桜えびなど）。 */
  private readonly seasons = new Map<string, Season>();
  /** 釣る人ごとの、今日のおみくじのおまけ（#43）。 */
  private readonly luck = new Map<string, number>();
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly treasure: ((userId: string) => boolean) | null;
  private lastTick: number;
  private dirty = true;
  /** 魚が釣れたとき（記録・コイン・実績）。記録が終わったら setCatch で知らせる。 */
  onCatch: ((userId: string, fish: FishCatch) => void) | null = null;
  /** 釣った魚を、とっておくか・はなすか（#37）。 */
  onDecide: ((userId: string, catchId: string, keep: boolean) => void) | null = null;
  /** 投げた（エサを1つ使う）。 */
  onCast: ((userId: string) => void) | null = null;
  /** ボートで沖に出た（乗った人、#36）。 */
  onBoat: ((userIds: string[]) => void) | null = null;

  constructor(options: {
    players: string[];
    now: () => number;
    random: () => number;
    /** その人の道具とエサ（なければ、最初の道具と、ただのミミズ）。あとから setTackle で変えられる。 */
    tackle?: (userId: string) => Partial<Tackle>;
    /** その人は、今日まだ宝箱を見つけられるか（なければ、宝箱は出ない）。 */
    treasure?: (userId: string) => boolean;
  }) {
    this.now = options.now;
    this.random = options.random;
    this.treasure = options.treasure ?? null;
    this.lastTick = this.now();
    this.gear = {};
    for (const id of options.players) this.addAngler(id, options.tackle?.(id));
  }

  /** 釣る人を加える（途中から入った人、#36）。もういれば false。 */
  addAngler(id: string, tackle?: Partial<Tackle>): boolean {
    if (this.anglers.has(id)) return false;
    const chosen = { ...starterTackle, ...tackle };
    this.gear[id] = chosen.gear;
    if (chosen.season) this.seasons.set(id, chosen.season);
    if (chosen.luck) this.luck.set(id, chosen.luck);
    this.anglers.set(id, {
      id,
      phase: 'ready',
      bait: null,
      baitType: chosen.bait,
      lure: chosen.lure,
      phaseAt: this.now(),
      progress: 0,
      fightEndsAt: null,
      running: false,
      big: false,
      helpers: [],
      fish: null,
      catch: null,
    });
    this.dirty = true;
    return true;
  }

  /** 釣る人が出ていった。ボートに1人しか残らなければ、岸に戻る。 */
  removeAngler(id: string): boolean {
    const angler = this.anglers.get(id);
    if (!angler) return false;
    const fish = this.fish.find((entry) => entry.id === angler.fish);
    if (fish) fish.mode = this.swims(fish) ? 'flee' : 'roam';
    this.anglers.delete(id);
    this.inputs.delete(id);
    this.fights.delete(id);
    delete this.gear[id];
    this.seasons.delete(id);
    for (const other of this.anglers.values()) {
      other.helpers = other.helpers.filter((helper) => helper !== id);
    }
    if (this.boat && this.anglers.size < FISHING.boatCrew) this.returnToShore();
    this.dirty = true;
    return true;
  }

  /** 全員でボートに乗り、沖へ出る（2人以上のとき）。みんな、投げる前にもどる。 */
  launchBoat(): boolean {
    if (this.boat || this.anglers.size < FISHING.boatCrew) return false;
    this.boat = { x: FISHING.boatX, since: this.now() };
    this.resetAll();
    this.onBoat?.([...this.anglers.keys()]);
    return true;
  }

  /** 岸に戻る。 */
  returnToShore(): boolean {
    if (!this.boat) return false;
    this.boat = null;
    this.resetAll();
    return true;
  }

  /** 場所を変えたとき：ひっぱり合いは終わり、魚は散り、みんな投げる前にもどる。 */
  private resetAll(): void {
    this.fish = [];
    this.nibbles.clear();
    for (const angler of this.anglers.values()) {
      this.endFight(angler);
      angler.bait = null;
      angler.catch = null;
      angler.progress = 0;
      this.setPhase(angler, 'ready');
    }
    this.dirty = true;
  }

  view(): FishingState {
    return {
      status: 'playing',
      now: this.now(),
      anglers: [...this.anglers.values()].map((angler) => ({
        ...angler,
        bait: angler.bait ? { ...angler.bait } : null,
        catch: angler.catch ? { ...angler.catch } : null,
      })),
      fish: this.fish.map((fish) => ({ ...fish })),
      gear: this.gear,
      boat: this.boat ? { ...this.boat } : null,
    };
  }

  /** 道具やエサを変える（道具を選び直したとき・エサがなくなったとき）。 */
  setTackle(userId: string, tackle: Partial<Tackle>): void {
    const angler = this.anglers.get(userId);
    if (!angler) return;
    if (tackle.gear) this.gear[userId] = tackle.gear;
    if (tackle.luck !== undefined) this.luck.set(userId, tackle.luck);
    if (tackle.bait) angler.baitType = tackle.bait;
    if (tackle.lure !== undefined) angler.lure = tackle.lure;
    if (tackle.bait || tackle.lure !== undefined) {
      if (tackle.season) this.seasons.set(userId, tackle.season);
      else this.seasons.delete(userId);
    }
    this.dirty = true;
  }

  /** 魚が出る範囲（いちばん遠くまで投げられる人の距離。ボートなら、そのまわり）。 */
  private get reach(): number {
    if (this.boat) return this.boat.x + FISHING.boatRange;
    return Math.max(1, ...Object.values(this.gear).map((gear) => gear.castDistance));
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
        // 岸からは、ねらった所から竿のぶれのぶんだけ前後する。ボートからは、まわりに垂らす。
        const aim = castTarget(gear, clamp(action.power, 0, 1), this.boat);
        const x = this.boat ? aim : aim * (1 + (this.random() - 0.5) * 2 * gear.scatter);
        angler.bait = {
          x: this.boat ? x : clamp(x, FISHING.reelInX + 0.4, gear.castDistance),
          y: 0,
        };
        angler.catch = null;
        angler.progress = 0;
        angler.fish = null;
        this.setPhase(angler, 'sinking');
        this.onCast?.(userId);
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
          this.hookOn(angler, fish);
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
        const fight = this.fights.get(userId);
        if (!fish || !species || !fight) return false;
        const accepted = this.acceptClicks(userId, Math.floor(clamp(action.count, 0, 100)));
        if (accepted === 0) return false;
        fight.progress = Math.min(
          1,
          fight.progress + accepted * reelGain(gear, species, fish.length),
        );
        angler.progress = fight.progress;
        if (fight.progress >= 1) this.land(angler, fish, species);
        this.dirty = true;
        return true;
      }
      case 'help': {
        // 大物とひっぱり合っている人を、巻くのを手伝う（#36）。手伝う人のリールの強さで巻ける。
        const target = typeof action.target === 'string' ? this.anglers.get(action.target) : null;
        if (!target || target.id === userId || target.phase !== 'fight' || !target.big) {
          return false;
        }
        if (angler.phase === 'fight') return false;
        const fish = this.fish.find((entry) => entry.id === target.fish);
        const species = fish ? fishSpeciesById(fish.species) : undefined;
        const fight = this.fights.get(target.id);
        if (!fish || !species || !fight) return false;
        const accepted = this.acceptClicks(userId, Math.floor(clamp(action.count, 0, 100)));
        if (accepted === 0) return false;
        fight.progress = Math.min(
          1,
          fight.progress + accepted * reelGain(gear, species, fish.length),
        );
        target.progress = fight.progress;
        if (!target.helpers.includes(userId)) target.helpers.push(userId);
        if (fight.progress >= 1) this.land(target, fish, species);
        this.dirty = true;
        return true;
      }
      case 'decide': {
        const fishCatch = angler.catch;
        if (angler.phase !== 'caught' || !fishCatch?.id || fishCatch.kept !== null) return false;
        // とっておけるのは魚だけ。ウミガメなどは、はなすだけ。
        if (fishCatch.kind !== 'fish') return false;
        const releaseOnly = fishSpeciesById(fishCatch.species)?.releaseOnly === true;
        fishCatch.kept = action.keep === true && !releaseOnly;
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

  /** 針にかかった（引っかかった）。ひっぱり合いを始める。 */
  private hookOn(angler: Angler, fish: Fish): void {
    fish.mode = 'hooked';
    angler.fish = fish.id;
    const species = fishSpeciesById(fish.species);
    angler.big = !!species && isBigFish(species, fish.length);
    angler.helpers = [];
    angler.progress = FISHING.fightStart;
    angler.running = false;
    angler.fightEndsAt = this.now() + fightLimit(fish.length);
    this.fights.set(angler.id, { progress: FISHING.fightStart, elapsed: 0, runUntil: 0 });
    this.setPhase(angler, 'fight');
  }

  /** ひっぱり合いが終わった（どちらでも）。 */
  private endFight(angler: Angler): void {
    this.fights.delete(angler.id);
    angler.fish = null;
    angler.running = false;
    angler.fightEndsAt = null;
    angler.big = false;
    angler.helpers = [];
  }

  /** 釣れた（記録はサーバーの係に任せる）。 */
  private land(angler: Angler, fish: Fish, species: FishSpecies): void {
    angler.catch = {
      species: species.id,
      kind: kindOf(species),
      length: fish.length,
      weight: fishWeight(species, fish.length),
      rarity: species.rarity,
      first: null,
      id: null,
      coins: 0,
      kept: null,
      record: false,
      prize: null,
      helpers: [...angler.helpers],
    };
    this.fish = this.fish.filter((entry) => entry.id !== fish.id);
    this.endFight(angler);
    this.setPhase(angler, 'caught');
    this.onCatch?.(angler.id, angler.catch);
  }

  /** 記録が終わった釣果を、画面に届ける。 */
  setCatch(userId: string, result: CatchResult): void {
    const angler = this.anglers.get(userId);
    if (!angler?.catch) return;
    angler.catch = {
      ...angler.catch,
      id: result.id,
      first: result.first,
      coins: result.coins,
      record: result.record ?? false,
      prize: result.prize ?? null,
    };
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
      const fight = this.fights.get(angler.id);
      if (!fish || !species || !fight) {
        this.endFight(angler);
        this.setPhase(angler, 'escaped');
        return;
      }
      pullBack(fight, species, fish.length, dt * 1000, this.random, gear.lineStrength);
      angler.progress = Math.max(0, fight.progress);
      angler.running = fight.elapsed < fight.runUntil;
      if (fight.progress <= 0 || fight.elapsed > fightLimit(fish.length)) {
        // 魚はにげ、海の底の物は、また底に沈む。
        fish.mode = kindOf(species) === 'fish' ? 'flee' : 'roam';
        this.endFight(angler);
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
    // 岸からは竿のとどく所まで、ボートからは、ボートのまわりだけ動かせる。
    const [left, right] = this.boat
      ? [this.boat.x - FISHING.boatRange, this.boat.x + FISHING.boatRange]
      : [0, gear.castDistance];
    bait.x = clamp(bait.x + input.dx * gear.reelSpeed * dt, left, right);
    bait.y = clamp(bait.y + vy * dt, 0, Math.max(0.3, floor));
    if (bait.x !== before.x || bait.y !== before.y) this.dirty = true;
    if (
      angler.phase === 'sinking' &&
      (input.dx !== 0 || input.dy !== 0 || bait.y >= floor - 0.05)
    ) {
      this.setPhase(angler, 'search');
    }
    // 海の底の物に、エサが引っかかる。
    if (angler.phase === 'sinking' || angler.phase === 'search') {
      const snag = this.fish.find(
        (fish) =>
          !this.swims(fish) &&
          fish.mode !== 'hooked' &&
          Math.hypot(fish.x - bait.x, fish.y - bait.y) < FISHING.snagRange,
      );
      if (snag) {
        const coming = this.fish.find((fish) => fish.id === angler.fish);
        if (coming && coming.mode === 'approach') coming.mode = 'roam';
        this.hookOn(angler, snag);
        return;
      }
    }
    // 岸（ボート）まで巻いて水面に出したら、投げ直せる。
    const home = this.boat ? Math.abs(bait.x - this.boat.x) <= 1.2 : bait.x <= FISHING.reelInX;
    if (home && bait.y <= 0.2 && angler.phase === 'search') {
      angler.bait = null;
      this.setPhase(angler, 'ready');
    }
  }

  /** 泳ぐ物か（海の底に落ちている物は泳がない）。 */
  private swims(fish: Fish): boolean {
    const species = fishSpeciesById(fish.species);
    return !!species && kindOf(species) === 'fish';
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

  /** エサのまわりに魚を足す（その場所・時間・季節・エサで出る種類から、レア度で選ぶ）。 */
  private spawnFish(): void {
    const now = this.now();
    for (const angler of this.anglers.values()) {
      const bait = angler.bait;
      if (!bait || angler.phase === 'fight' || angler.phase === 'caught') continue;
      if (this.fish.filter((fish) => this.swims(fish)).length >= FISHING.fishCount) continue;
      if (this.random() < FISHING.junkChance) {
        this.dropJunk(angler.id, bait);
        continue;
      }
      // エサから少し離れたところに出て、泳いで寄ってくる。
      const side = this.random() < 0.5 ? -1 : 1;
      const x = clamp(bait.x + side * (3 + this.random() * 4), 0.5, this.reach + 8);
      const y = clamp(bait.y + (this.random() - 0.5) * 4, 0.4, seabedDepth(x) - 0.3);
      const species = pickSpecies(
        {
          x,
          y,
          clock: seaClock(now),
          bait: angler.baitType,
          lure: angler.lure,
          baitSeason: this.seasons.get(angler.id),
          luck: this.luck.get(angler.id),
        },
        this.random,
      );
      if (!species) continue;
      const count = species.behavior === 'school' ? 3 + Math.floor(this.random() * 3) : 1;
      const school = count > 1 ? this.nextSchool++ : null;
      const heading = this.random() < 0.5 ? -1 : 1;
      for (let index = 0; index < count; index++) {
        const px = clamp(x + (index === 0 ? 0 : (this.random() - 0.5) * 1.6), 0.5, this.reach + 8);
        const floor = seabedDepth(px) - 0.25;
        const py = clamp(
          this.homeDepth(species, floor, y) + (index === 0 ? 0 : (this.random() - 0.5) * 0.8),
          0.3,
          floor,
        );
        this.fish.push({
          id: this.nextFishId++,
          species: species.id,
          x: px,
          y: py,
          vx: heading * species.speed,
          vy: 0,
          length: sizeOf(species, this.random),
          mode: 'roam',
          school,
        });
      }
    }
  }

  /** 動き方で決まる、いつもいる深さ（底の魚は底に、水面の魚は水面近くに）。 */
  private homeDepth(species: FishSpecies, floor: number, y: number): number {
    if (species.behavior === 'bottom') return floor;
    if (species.behavior === 'surface') return Math.min(1.2, floor);
    return clamp(y, species.depth[0], Math.min(species.depth[1], floor));
  }

  /** 海の底に物を落とす（1つずつ）。宝箱は、その人が今日まだ見つけていないときだけ。 */
  private dropJunk(userId: string, bait: { x: number; y: number }): void {
    if (this.fish.some((fish) => !this.swims(fish))) return;
    const side = this.random() < 0.5 ? -1 : 1;
    const x = clamp(bait.x + side * (1 + this.random() * 2.5), 0.8, this.reach);
    const treasure = (this.treasure?.(userId) ?? false) && this.random() < FISHING.treasureShare;
    let id = 'treasure-chest';
    if (!treasure) {
      let roll = this.random() * junkOdds.reduce((sum, [, weight]) => sum + weight, 0);
      id = junkOdds[junkOdds.length - 1]![0];
      for (const [junk, weight] of junkOdds) {
        roll -= weight;
        if (roll <= 0) {
          id = junk;
          break;
        }
      }
    }
    const species = fishSpeciesById(id);
    if (!species) return;
    this.fish.push({
      id: this.nextFishId++,
      species: id,
      x,
      y: seabedDepth(x) - 0.12,
      vx: 0,
      vy: 0,
      length: sizeOf(species, this.random),
      mode: 'roam',
      school: null,
    });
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
      if (!this.swims(fish)) {
        // 引っかかった物は、エサといっしょに動く。
        fish.x = bait.x;
        fish.y = bait.y + 0.1;
        return;
      }
      // かかった魚は、エサのまわりで暴れる。
      fish.x = bait.x + Math.sin(now / 180 + fish.id) * 0.5;
      fish.y = bait.y + Math.cos(now / 240 + fish.id) * 0.3;
      fish.vx = Math.cos(now / 180 + fish.id);
      return;
    }
    // 海の底に落ちている物は、動かない。
    if (!this.swims(fish)) return;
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
    // 寄りやすいエサほど、遠くから気づく。
    const sight = species.sight * Math.sqrt(angler?.lure ?? 1);
    if (fish.mode === 'roam' && free && distance < sight) {
      fish.mode = 'approach';
      angler!.fish = fish.id;
    }
    if (fish.mode === 'approach' && bait && angler) {
      if (angler.fish !== fish.id || distance > sight * 1.6) {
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
    this.roam(fish, species, dt);
  }

  /** ふだんの泳ぎ方（動き方ごと）。 */
  private roam(fish: Fish, species: FishSpecies, dt: number): void {
    const floor = seabedDepth(fish.x) - 0.25;
    // すばやく曲がる魚はよく向きを変え、ゆったり泳ぐ魚はめったに変えない。
    const turns = species.behavior === 'darting' ? 1.5 : species.behavior === 'cruise' ? 0.25 : 0.4;
    if (this.random() < dt * turns) {
      fish.vx = -Math.sign(fish.vx || 1) * species.speed * (0.6 + this.random() * 0.6);
    }
    let home: number | null = null;
    if (species.behavior === 'bottom') home = floor;
    if (species.behavior === 'surface') home = Math.min(1.2, floor);
    if (species.behavior === 'school' && fish.school !== null) {
      // 群れは、いちばん前の魚について泳ぐ。
      const leader = this.fish.find(
        (other) => other.school === fish.school && other.mode === 'roam',
      );
      if (leader && leader !== fish) {
        const dx = leader.x - fish.x;
        const dy = leader.y - fish.y;
        fish.vx = leader.vx + (Math.hypot(dx, dy) > 1.2 ? dx * 0.8 : 0);
        fish.vy = leader.vy + dy * 0.5;
      }
    }
    if (home !== null) {
      fish.vy = (home - fish.y) * 0.8 + (this.random() - 0.5) * 0.1;
    } else if (this.random() < dt * 0.6) {
      fish.vy = (this.random() - 0.5) * species.speed * 0.6;
    }
    if (home === null) {
      const [top, bottom] = species.depth;
      if (fish.y < top) fish.vy = Math.abs(fish.vy) + 0.05;
      if (fish.y > bottom) fish.vy = -Math.abs(fish.vy) - 0.05;
    }
    fish.x += fish.vx * dt;
    fish.y = clamp(fish.y + fish.vy * dt, 0.3, Math.max(0.3, floor));
  }
}
