/**
 * 潜水艇（ディープラインの2人で遊ぶモード、rnakaa/family-tree#61）。
 *
 * - 2人がそれぞれ小さな潜水艇に乗り、海を潜りながら、網を投げて魚をとる
 * - 深く潜るほど、クラゲ・電気クラゲ・サメが増える。ぶつかると船体が壊れていく
 * - どちらかの船体が壊れきったら、ゲームオーバー（2人とも港へ戻される）
 * - 2人そろって海面へ戻れば帰還（とった魚の点に、おまけがつく）
 * - 大きな魚は網1つでは捕まらない（大物は2回、巨大なものは2人の網が要る）
 * - 画面は2人のまん中を追う。2人は画面の外まで離れられない（サーバーが、離れすぎないように止める）
 * - 潜っているあいだは酸素が減る（ぶつかっても減る）。なくなると緊急浮上（海面まで勝手に上がる）
 * - 中層（60 m）から下には大きな岩がある。大きな岩には洞窟があり、中の鉱石は網でとれる
 * - サメも網でとれる（2回当てる）
 * - 潜水艇は、釣りのお店で強くできる（船体・装甲・酸素タンク・エンジン・網）。画面が段階だけを送り、値はここで決める
 *
 * 位置の単位はメートル。x は左の端から右へ、y は海面から下へ（深さ）。
 * 時間はサーバーの時計で進める（tick で 1/20 秒ずつ）。画面はこの状態を受け取って描き、
 * 自分の潜水艇だけは手元でも動かして（予測）、サーバーの位置へなめらかに寄せる。
 */

/** 海のはば（m）。画面1枚（60 m）より少し広い。 */
export const WORLD_W = 90;
/** 海の底（m）。底には宝箱がある。 */
export const FLOOR = 800;
/** 画面1枚の広さ（m、480×270 ドットを 1 m = 8 ドットで）。 */
export const VIEW_W = 60;
export const VIEW_H = 33.75;
/** 2人が離れていられる広さ（画面のふちに少し余裕を残す）。 */
export const SPREAD_X = VIEW_W - 6;
export const SPREAD_Y = VIEW_H - 6;

export const HULL = 100;
/** 潜水艇の速さ（m/秒、エンジンを強くすると上がる）と、ぶつかったあと無敵の時間（秒）。 */
export const SUB_SPEED = 8;
export const SUB_RADIUS = 1.1;
export const INVULNERABLE = 1.2;
/** 網：飛ぶ速さ・とどく長さ・開いたときの大きさ・開いている時間・次に投げられるまで。 */
export const NET_SPEED = 16;
export const NET_RANGE = 8;
export const NET_RADIUS = 2.4;
export const NET_OPEN = 0.35;
export const NET_COOLDOWN = 0.9;
/** 大物を捕まえるのに、網の当たりを足していける時間（秒）。 */
export const STRUGGLE = 4;
/** 帰還のおまけ（点に掛ける）。 */
export const RETURN_BONUS = 1.2;

/** 酸素（秒）：はじめの量・海面より下で1秒に減る量・海面で1秒にもどる量・ぶつかったときに減る割合（船体の傷1につき）。 */
export const OXYGEN = 60;
export const OXYGEN_DRAIN = 1;
export const OXYGEN_REFILL = 25;
export const OXYGEN_PER_DAMAGE = 0.3;
/** これより浅ければ海面（酸素がもどる）。 */
export const SURFACE_Y = 1.5;
/** 緊急浮上の速さ（m/秒）。 */
export const EMERGENCY_SPEED = 20;

/**
 * 潜水艇の強化（段階ごとの値）。釣りのお店（games/deep-line/data/upgrades.json の sub_*）と同じ値にしておく。
 * - hull：船体の強さ ・ armor：受ける傷に掛ける ・ tank：酸素（秒） ・ engine：速さ（m/秒） ・ net：網のとどく長さと大きさに掛ける
 */
export const SUB_UPGRADES = {
  hull: [100, 130, 165, 200, 250],
  armor: [1, 0.85, 0.7, 0.55],
  tank: [60, 90, 120, 160, 210, 270],
  engine: [8, 9, 10, 11.5],
  net: [1, 1.15, 1.3, 1.5],
} as const;
export type SubUpgrade = keyof typeof SUB_UPGRADES;
export const SUB_UPGRADE_KINDS = Object.keys(SUB_UPGRADES) as SubUpgrade[];
/** 強化を変えられるのは、まだ潜っていないあいだだけ（いちばん深く行った所がこれより浅い）。 */
export const LOADOUT_DEPTH = 5;

/** 岩：出はじめる深さ・いちばん小さな縦の長さ（画面の1.5倍より少し長く）・2人で通れる道のはば。 */
export const ROCK_FROM = 60;
export const ROCK_MIN_H = VIEW_H * 1.5 + 1;
export const ROCK_PASS = 22;
/** このはばより広い岩には、洞窟がある。洞窟へのトンネルの高さ。 */
export const CAVE_MIN_W = 22;
export const TUNNEL_H = 6;

/** 鉱石（洞窟の中にある。網でとる）。深いほど、めずらしいものが出る。 */
export type OreKind = 'ore-copper' | 'ore-silver' | 'ore-gold' | 'ore-crystal';
export const ores: { id: OreKind; points: number; from: number; weight: number }[] = [
  { id: 'ore-copper', points: 60, from: 0, weight: 6 },
  { id: 'ore-silver', points: 150, from: 120, weight: 4 },
  { id: 'ore-gold', points: 400, from: 250, weight: 2.5 },
  { id: 'ore-crystal', points: 1000, from: 450, weight: 1.2 },
];
const oreById = new Map(ores.map((entry) => [entry.id, entry]));
export const ORE_RADIUS = 1;
/** サメを捕まえたときの点と、要る網の数。 */
export const SHARK_POINTS = 800;
export const SHARK_NETS = 2;

const STEP = 0.05;

export type Size = 'small' | 'medium' | 'large' | 'huge';

/** とれる魚（id は、ディープラインの魚の絵と同じ）。 */
export interface Species {
  id: string;
  size: Size;
  /** 出る深さ（m）。 */
  depth: [number, number];
  points: number;
  /** 泳ぐ速さ（m/秒）。 */
  speed: number;
  weight: number;
}

export const species: Species[] = [
  { id: 'goby', size: 'small', depth: [0, 40], points: 10, speed: 1.5, weight: 8 },
  { id: 'horse-mackerel', size: 'small', depth: [3, 60], points: 12, speed: 3, weight: 10 },
  { id: 'sillago', size: 'small', depth: [0, 40], points: 12, speed: 2.5, weight: 6 },
  { id: 'clownfish', size: 'small', depth: [2, 30], points: 30, speed: 1.8, weight: 3 },
  { id: 'filefish', size: 'small', depth: [5, 50], points: 16, speed: 1.5, weight: 5 },
  { id: 'blue-tang', size: 'small', depth: [2, 40], points: 18, speed: 2.4, weight: 5 },
  { id: 'mackerel', size: 'medium', depth: [40, 200], points: 40, speed: 3.6, weight: 8 },
  { id: 'sea-bream', size: 'medium', depth: [40, 150], points: 60, speed: 2.5, weight: 5 },
  { id: 'octopus', size: 'medium', depth: [20, 200], points: 80, speed: 1.4, weight: 3 },
  { id: 'yellowtail', size: 'medium', depth: [70, 250], points: 110, speed: 3.8, weight: 4 },
  { id: 'tuna', size: 'large', depth: [120, 350], points: 500, speed: 4.5, weight: 1.2 },
  { id: 'sunfish', size: 'large', depth: [10, 200], points: 400, speed: 1.2, weight: 0.5 },
  { id: 'lanternfish', size: 'small', depth: [200, 800], points: 40, speed: 2.2, weight: 8 },
  { id: 'barreleye', size: 'small', depth: [350, 800], points: 250, speed: 1.4, weight: 3 },
  { id: 'anglerfish', size: 'medium', depth: [400, 800], points: 350, speed: 1.2, weight: 3 },
  { id: 'dumbo-octopus', size: 'small', depth: [450, 800], points: 500, speed: 1.0, weight: 2 },
  { id: 'giant-isopod', size: 'medium', depth: [550, 800], points: 450, speed: 0.8, weight: 2 },
  { id: 'coelacanth', size: 'large', depth: [300, 700], points: 2500, speed: 1.8, weight: 0.5 },
  { id: 'frilled-shark', size: 'large', depth: [450, 800], points: 1500, speed: 2.2, weight: 0.6 },
  { id: 'oarfish', size: 'huge', depth: [500, 800], points: 6000, speed: 1.5, weight: 0.15 },
  { id: 'giant-squid', size: 'huge', depth: [620, 800], points: 12000, speed: 1.8, weight: 0.08 },
];

const speciesById = new Map(species.map((entry) => [entry.id, entry]));

/** 大きさごとの、当たりの半径（m）と、捕まえるのに要る網の数。 */
export const bodyOf: Record<Size, { radius: number; nets: number }> = {
  small: { radius: 0.8, nets: 1 },
  medium: { radius: 1.6, nets: 1 },
  large: { radius: 3.2, nets: 2 },
  huge: { radius: 6, nets: 3 },
};

/** じゃまもの：クラゲ・電気クラゲ・サメ。 */
export type HazardKind = 'jelly' | 'shock' | 'shark';

export const hazardRules: Record<
  HazardKind,
  { depth: [number, number]; damage: number; radius: number; speed: number }
> = {
  jelly: { depth: [8, 400], damage: 8, radius: 1.2, speed: 0.6 },
  shock: { depth: [120, 800], damage: 16, radius: 1.3, speed: 0.5 },
  shark: { depth: [50, 800], damage: 22, radius: 2.4, speed: 3 },
};
/** 電気クラゲの電気：ためる時間・ビリビリの時間・とどく広さ。 */
export const SHOCK_CHARGE = 2.6;
export const SHOCK_ZAP = 0.7;
export const SHOCK_RADIUS = 4;
/** サメ：気づく広さ・ためる時間・突進の速さと長さ・休む時間。 */
export const SHARK_SENSE = 14;
export const SHARK_WINDUP = 0.8;
export const SHARK_DASH_SPEED = 20;
export const SHARK_DASH = 0.9;
export const SHARK_REST = 2.2;

export interface Sub {
  id: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 向き（1 が右、-1 が左）。 */
  face: 1 | -1;
  hull: number;
  /** 無敵の残り（秒）。 */
  invulnerable: number;
  /** 次に網を投げられるまで（秒）。 */
  cooldown: number;
  /** 操作（-1〜1）。 */
  input: { x: number; y: number };
  /** いちばん深く行った所（m）。 */
  deepest: number;
  /** 船体のいちばん上・受ける傷に掛ける数・酸素（秒）とそのいちばん上・速さ・網の大きさ（強化で変わる）。 */
  hullMax: number;
  armor: number;
  oxygen: number;
  oxygenMax: number;
  speed: number;
  netScale: number;
  /** 緊急浮上のさいちゅう（操作と網はきかず、海面まで上がる）。 */
  emergency: boolean;
  /** 強化の段階。 */
  levels: Record<SubUpgrade, number>;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 岩（四角。caves は中の洞窟（トンネルと部屋）で、そこは通れる）。open は洞窟の入口の向き。 */
export interface Rock extends Rect {
  n: number;
  open: 1 | -1;
  caves: Rect[];
  /** 洞窟に鉱石と魚を入れたか（近くへ来たときに1度だけ入れる）。 */
  stocked: boolean;
}

interface Fish {
  n: number;
  species: string;
  x: number;
  y: number;
  dir: 1 | -1;
  /** 網の当たり（だれの網か）と、最後に当たった時刻。 */
  hits: string[];
  lastHit: number;
  wobble: number;
}

interface Hazard {
  n: number;
  kind: HazardKind;
  x: number;
  y: number;
  dir: 1 | -1;
  /** 動きの場面（サメ：patrol・windup・dash・rest、電気クラゲ：charge・zap）。 */
  phase: string;
  timer: number;
  vx: number;
  vy: number;
  home: number;
  /** 網の当たり（サメ）。 */
  hits: string[];
  lastHit: number;
}

interface Net {
  n: number;
  owner: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  traveled: number;
  /** とどく長さと、開いたときの大きさ（投げた潜水艇の網で決まる）。 */
  range: number;
  radius: number;
  /** 開いてからの時間（開く前は -1）。 */
  open: number;
  caught: Set<number>;
}

export type ItemKind = 'repair' | 'treasure' | OreKind;

interface Item {
  n: number;
  kind: ItemKind;
  x: number;
  y: number;
}

/** 画面が演出に使う出来事（seq が増えていく。画面は前に見た seq より新しいものだけ使う）。 */
export type SubdiveEvent =
  | { seq: number; k: 'catch'; by: string[]; species: string; points: number; x: number; y: number }
  | { seq: number; k: 'struggle'; species: string; x: number; y: number; need: number; got: number }
  | { seq: number; k: 'hit'; who: string; by: HazardKind; damage: number; x: number; y: number }
  | { seq: number; k: 'net'; who: string; x: number; y: number }
  | { seq: number; k: 'repair'; who: string; x: number; y: number }
  | { seq: number; k: 'treasure'; who: string; points: number; x: number; y: number }
  | { seq: number; k: 'emergency'; who: string; x: number; y: number };

/** 出来事の、seq をのぞいた形（種類ごとに分けたまま）。 */
type EventInput = SubdiveEvent extends infer E
  ? E extends unknown
    ? Omit<E, 'seq'>
    : never
  : never;

export type SubdiveResult = 'broken' | 'returned' | 'left';

export interface Catch {
  species: string;
  /** 網を当てた人（大物は2人のこともある）。 */
  by: string[];
  points: number;
}

export interface SubdiveState {
  status: 'playing' | 'over';
  /** 始まってからの秒。 */
  t: number;
  subs: {
    id: string;
    name: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    face: 1 | -1;
    hull: number;
    hullMax: number;
    inv: boolean;
    cd: number;
    deepest: number;
    oxygen: number;
    oxygenMax: number;
    emergency: boolean;
    speed: number;
    /** 強化の段階 [船体, 装甲, 酸素タンク, エンジン, 網]。 */
    lv: number[];
  }[];
  /** [番号, 種類, x, y, 向き, 当たった網の数] */
  fish: [number, string, number, number, number, number][];
  /** [番号, 種類, x, y, 向き, 場面] */
  hazards: [number, HazardKind, number, number, number, string][];
  /** [番号, 投げた人, x, y, 開いている(0/1), 開いたときの大きさ] */
  nets: [number, string, number, number, number, number][];
  /** [番号, 種類, x, y]（鉱石は、画面の近くのものだけ） */
  items: [number, ItemKind, number, number][];
  /** 画面の近くの岩：[番号, x, y, はば, 高さ, 洞窟の四角（x, y, はば, 高さ）…] */
  rocks: number[][];
  events: SubdiveEvent[];
  score: number;
  catches: Catch[];
  result: SubdiveResult | null;
  /** 終わったときの点（帰還のおまけを入れたもの）。 */
  finalScore: number | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function baseLevels(): Record<SubUpgrade, number> {
  return { hull: 0, armor: 0, tank: 0, engine: 0, net: 0 };
}

export interface SubdiveOptions {
  players: { id: string; name: string }[];
  random?: () => number;
}

/** 潜水艇の1回ぶん。 */
export class SubdiveRun {
  readonly subs: Sub[];
  private readonly random: () => number;
  private fish: Fish[] = [];
  private hazards: Hazard[] = [];
  /** 岩（上から順）。始まるときに決める。 */
  readonly rocks: Rock[] = [];
  private nets: Net[] = [];
  private items: Item[] = [];
  private events: SubdiveEvent[] = [];
  private seq = 0;
  private serial = 0;
  private time = 0;
  private spawnTimer = 0;
  private status: 'playing' | 'over' = 'playing';
  private result: SubdiveResult | null = null;
  private finalScore: number | null = null;
  private score = 0;
  private catches: Catch[] = [];
  private treasureTaken = false;
  /** この歩で捕まった魚（歩の終わりに消す）。 */
  private caughtIds = new Set<number>();
  private caughtHazards = new Set<number>();
  /** 時計（tick で渡された時刻）。 */
  private lastNow: number | null = null;
  /** 終わったときに呼ぶ（報酬などに使う）。 */
  onFinish: ((state: SubdiveState) => void) | null = null;

  constructor(options: SubdiveOptions) {
    this.random = options.random ?? Math.random;
    const count = Math.max(1, options.players.length);
    this.subs = options.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      x: WORLD_W / 2 + (index - (count - 1) / 2) * 6,
      y: 1.5,
      vx: 0,
      vy: 0,
      face: index === 0 ? 1 : -1,
      hull: HULL,
      invulnerable: 2,
      cooldown: 0,
      input: { x: 0, y: 0 },
      deepest: 0,
      hullMax: HULL,
      armor: 1,
      oxygen: OXYGEN,
      oxygenMax: OXYGEN,
      speed: SUB_SPEED,
      netScale: 1,
      emergency: false,
      levels: baseLevels(),
    }));
    // 海の底の宝箱。
    this.items.push({ n: this.next(), kind: 'treasure', x: WORLD_W * 0.62, y: FLOOR - 1 });
    this.makeRocks();
  }

  /**
   * 岩を決める（中層から海の底の少し上まで）。岩は「段」ごとに置き、段と段のあいだは広く空ける。
   * 1つの段には、片側のかべの岩・両側のかべの岩・まん中の柱のどれか。どの段にも、2人で通れる道
   * （ROCK_PASS m 以上）を残す。広い岩には、入口の向きにトンネルがあり、奥に部屋がある（洞窟）。
   */
  private makeRocks(): void {
    let y = ROCK_FROM + this.random() * 10;
    const tall = () => ROCK_MIN_H + this.random() * 36;
    for (;;) {
      const roll = this.random();
      const row: { x: number; w: number; open: 1 | -1; dy: number }[] = [];
      if (roll < 0.4) {
        const w = 14 + this.random() * 26;
        const left = this.random() < 0.5;
        row.push({ x: left ? 0 : WORLD_W - w, w, open: left ? 1 : -1, dy: 0 });
      } else if (roll < 0.7) {
        const room = WORLD_W - ROCK_PASS - 24;
        const wl = 12 + this.random() * room * 0.6;
        const wr = 12 + this.random() * (room - (wl - 12));
        row.push({ x: 0, w: wl, open: 1, dy: 0 });
        row.push({ x: WORLD_W - wr, w: wr, open: -1, dy: this.random() * 14 });
      } else {
        const w = 10 + this.random() * 18;
        const x = ROCK_PASS + this.random() * (WORLD_W - ROCK_PASS * 2 - w);
        row.push({ x, w, open: this.random() < 0.5 ? 1 : -1, dy: 0 });
      }
      const heights = row.map(() => tall());
      const bottom = Math.max(...row.map((rock, i) => y + rock.dy + heights[i]!));
      if (bottom > FLOOR - 16) break;
      row.forEach((entry, i) => {
        const rock: Rock = {
          n: this.next(),
          x: entry.x,
          y: y + entry.dy,
          w: entry.w,
          h: heights[i]!,
          open: entry.open,
          caves: [],
          stocked: false,
        };
        if (rock.w >= CAVE_MIN_W) this.carveCave(rock);
        this.rocks.push(rock);
      });
      y = bottom + 6 + this.random() * 18;
    }
    this.rocks.sort((a, b) => a.y - b.y);
  }

  /** 洞窟：奥の部屋と、入口からのトンネル（2人で入れる高さ）。まわりのかべは 3 m 以上残す。 */
  private carveCave(rock: Rock): void {
    const wall = 3;
    const cw = Math.min(rock.w - wall - 7, 10 + this.random() * 10);
    const ch = 10 + this.random() * 6;
    const cy = rock.y + 8 + this.random() * Math.max(0, rock.h - ch - 16);
    const cx =
      rock.open === 1
        ? rock.x + wall + this.random() * Math.max(0, rock.w - cw - wall - 7)
        : rock.x + rock.w - wall - cw - this.random() * Math.max(0, rock.w - cw - wall - 7);
    const chamber = { x: cx, y: cy, w: cw, h: ch };
    const ty = cy + this.random() * (ch - TUNNEL_H);
    const tunnel =
      rock.open === 1
        ? { x: cx + cw - 1, y: ty, w: rock.x + rock.w + 1 - (cx + cw - 1), h: TUNNEL_H }
        : { x: rock.x - 1, y: ty, w: cx + 1 - (rock.x - 1), h: TUNNEL_H };
    rock.caves.push(chamber, tunnel);
  }

  /** そこが岩の中（洞窟でない所）か。 */
  solidAt(x: number, y: number): boolean {
    for (const rock of this.rocks) {
      if (rock.y > y) break;
      if (!inside(rock, x, y)) continue;
      if (!rock.caves.some((cave) => inside(cave, x, y))) return true;
    }
    return false;
  }

  /** 半径 r の潜水艇（四角で見る）が岩にぶつかるか。かどと辺のまん中と真ん中で調べる。 */
  blocked(x: number, y: number, r: number): boolean {
    for (const dx of [-r, 0, r]) {
      for (const dy of [-r, 0, r]) {
        if (this.solidAt(x + dx, y + dy)) return true;
      }
    }
    return false;
  }

  /** 洞窟の中（トンネルか部屋）にいる岩。いなければ null。 */
  caveAt(x: number, y: number): Rock | null {
    for (const rock of this.rocks) {
      if (rock.y > y) break;
      if (inside(rock, x, y) && rock.caves.some((cave) => inside(cave, x, y))) return rock;
    }
    return null;
  }

  /** 強化の段階を受けとる（まだ潜っていないときだけ）。段階は表の中にそろえ、値はここの表から決める。 */
  loadout(userId: string, levels: Record<string, unknown>): boolean {
    const sub = this.sub(userId);
    if (!sub || this.status !== 'playing' || sub.deepest >= LOADOUT_DEPTH) return false;
    for (const kind of SUB_UPGRADE_KINDS) {
      const table = SUB_UPGRADES[kind];
      sub.levels[kind] = clamp(Math.floor(finite(levels?.[kind])), 0, table.length - 1);
    }
    sub.hullMax = SUB_UPGRADES.hull[sub.levels.hull]!;
    sub.hull = sub.hullMax;
    sub.armor = SUB_UPGRADES.armor[sub.levels.armor]!;
    sub.oxygenMax = SUB_UPGRADES.tank[sub.levels.tank]!;
    sub.oxygen = sub.oxygenMax;
    sub.speed = SUB_UPGRADES.engine[sub.levels.engine]!;
    sub.netScale = SUB_UPGRADES.net[sub.levels.net]!;
    return true;
  }

  private next(): number {
    this.serial += 1;
    return this.serial;
  }

  private emit(event: EventInput): void {
    this.seq += 1;
    this.events.push({ ...event, seq: this.seq } as SubdiveEvent);
    if (this.events.length > 40) this.events.shift();
  }

  sub(id: string): Sub | undefined {
    return this.subs.find((sub) => sub.id === id);
  }

  /** 操作（向きの -1〜1）。 */
  steer(userId: string, x: unknown, y: unknown): boolean {
    const sub = this.sub(userId);
    if (!sub || this.status !== 'playing') return false;
    // 緊急浮上のあいだは、操作をきかない。
    if (sub.emergency) {
      sub.input = { x: 0, y: 0 };
      return false;
    }
    let ix = clamp(finite(x), -1, 1);
    let iy = clamp(finite(y), -1, 1);
    const length = Math.hypot(ix, iy);
    if (length > 1) {
      ix /= length;
      iy /= length;
    }
    sub.input = { x: ix, y: iy };
    return false;
  }

  /** 網を投げる。いつも潜水艇の向いている方（横）へ投げる（送られてきた向きは使わない）。 */
  throwNet(userId: string, _ax?: unknown, _ay?: unknown): boolean {
    const sub = this.sub(userId);
    if (!sub || this.status !== 'playing' || sub.cooldown > 0 || sub.emergency) return false;
    const dx = sub.face;
    sub.cooldown = NET_COOLDOWN;
    this.nets.push({
      n: this.next(),
      owner: sub.id,
      x: sub.x + dx * 1.2,
      y: sub.y,
      vx: dx * NET_SPEED,
      vy: 0,
      traveled: 0,
      range: NET_RANGE * sub.netScale,
      radius: NET_RADIUS * sub.netScale,
      open: -1,
      caught: new Set(),
    });
    this.emit({ k: 'net', who: sub.id, x: round2(sub.x), y: round2(sub.y) });
    return true;
  }

  /** 遊んでいる人が出ていった（1人では続けられないので終わる）。 */
  leave(userId: string): void {
    if (this.status !== 'playing' || !this.sub(userId)) return;
    this.finish('left');
  }

  /** 時計を進める。now はサーバーの時刻（ミリ秒）。状態が変わったら true（遊んでいるあいだは毎回）。 */
  tick(now: number): boolean {
    if (this.status !== 'playing') return false;
    const dt = this.lastNow === null ? 0.1 : clamp((now - this.lastNow) / 1000, 0, 0.5);
    this.lastNow = now;
    let left = dt;
    while (left > 1e-6 && this.status === 'playing') {
      const step = Math.min(STEP, left);
      this.step(step);
      left -= step;
    }
    return true;
  }

  /** 1歩（dt 秒）。テストからも呼ぶ。 */
  step(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;
    for (const sub of this.subs) this.moveSub(sub, dt);
    this.keepTogether();
    for (const sub of this.subs) {
      sub.deepest = Math.max(sub.deepest, sub.y);
      this.breathe(sub, dt);
    }
    this.moveFish(dt);
    this.moveHazards(dt);
    this.moveNets(dt);
    this.touch();
    this.spawn(dt);
    this.checkEnd();
  }

  private moveSub(sub: Sub, dt: number): void {
    sub.invulnerable = Math.max(0, sub.invulnerable - dt);
    sub.cooldown = Math.max(0, sub.cooldown - dt);
    // 操作の向きへ、なめらかに速くなる（水の中なので、ゆっくり止まる）。
    // 緊急浮上のときは操作をきかず、海面へ向かって速く上がる（岩の下なら、よけて上がる）。
    const ease = 1 - Math.exp(-dt * (sub.emergency ? 8 : 5));
    const want = sub.emergency
      ? this.escape(sub)
      : { x: sub.input.x * sub.speed, y: sub.input.y * sub.speed };
    sub.vx += (want.x - sub.vx) * ease;
    sub.vy += (want.y - sub.vy) * ease;
    // 岩には入れない（横と縦を別々に動かして、ぶつかる向きだけ止める）。もう岩の中にいたら、出られるように止めない。
    const stuck = this.blocked(sub.x, sub.y, SUB_RADIUS);
    const nx = clamp(sub.x + sub.vx * dt, SUB_RADIUS, WORLD_W - SUB_RADIUS);
    if (stuck || !this.blocked(nx, sub.y, SUB_RADIUS)) sub.x = nx;
    else sub.vx = 0;
    const ny = clamp(sub.y + sub.vy * dt, 0.6, FLOOR - SUB_RADIUS);
    if (stuck || !this.blocked(sub.x, ny, SUB_RADIUS)) sub.y = ny;
    else sub.vy = 0;
    if (!sub.emergency && Math.abs(sub.input.x) > 0.2) sub.face = sub.input.x > 0 ? 1 : -1;
  }

  /** 緊急浮上の進む向き（m/秒）。上が岩なら、岩の入口の方へ（洞窟の部屋なら、まずトンネルの高さへ）。 */
  private escape(sub: Sub): { x: number; y: number } {
    const r = SUB_RADIUS;
    if (!this.blocked(sub.x, sub.y - 0.6, r)) return { x: 0, y: -EMERGENCY_SPEED };
    const rock = this.rocks.find(
      (entry) =>
        sub.x >= entry.x - r &&
        sub.x <= entry.x + entry.w + r &&
        sub.y - r - 1 <= entry.y + entry.h &&
        sub.y >= entry.y - r,
    );
    if (!rock) return { x: sub.face * EMERGENCY_SPEED * 0.6, y: -EMERGENCY_SPEED * 0.3 };
    const tunnel = rock.caves[1];
    const side =
      rock.x <= 0 ? 1 : rock.x + rock.w >= WORLD_W ? -1 : sub.x < rock.x + rock.w / 2 ? -1 : 1;
    if (this.caveAt(sub.x, sub.y) && tunnel) {
      const mid = tunnel.y + tunnel.h / 2;
      if (this.blocked(sub.x + rock.open * 0.6, sub.y, r) && Math.abs(sub.y - mid) > 0.3) {
        return { x: 0, y: Math.sign(mid - sub.y) * EMERGENCY_SPEED * 0.6 };
      }
      return { x: rock.open * EMERGENCY_SPEED * 0.6, y: 0 };
    }
    return { x: side * EMERGENCY_SPEED * 0.6, y: 0 };
  }

  /** 酸素：海面ではもどり、潜っているあいだは減る。なくなったら緊急浮上。海面に着いたら、操作がもどる。 */
  private breathe(sub: Sub, dt: number): void {
    if (sub.y <= SURFACE_Y) {
      sub.oxygen = Math.min(sub.oxygenMax, sub.oxygen + OXYGEN_REFILL * dt);
      if (sub.emergency) {
        sub.emergency = false;
        sub.invulnerable = Math.max(sub.invulnerable, 1.5);
        sub.vy = 0;
      }
      return;
    }
    if (sub.emergency) return;
    sub.oxygen = Math.max(0, sub.oxygen - OXYGEN_DRAIN * dt);
    if (sub.oxygen <= 0) this.startEmergency(sub);
  }

  private startEmergency(sub: Sub): void {
    if (sub.emergency) return;
    sub.oxygen = 0;
    sub.emergency = true;
    sub.input = { x: 0, y: 0 };
    this.emit({ k: 'emergency', who: sub.id, x: round2(sub.x), y: round2(sub.y) });
  }

  /** 2人が画面の外まで離れないように、まん中へ引き戻す（どちらも半分ずつ。片方が岩で動けなければ、もう片方が全部）。 */
  private keepTogether(): void {
    if (this.subs.length < 2) return;
    const [a, b] = this.subs as [Sub, Sub];
    const pull = (gap: number, limit: number): number =>
      Math.abs(gap) > limit ? (Math.abs(gap) - limit) / 2 : 0;
    const gx = b.x - a.x;
    const gy = b.y - a.y;
    const px = pull(gx, SPREAD_X) * Math.sign(gx);
    const py = pull(gy, SPREAD_Y) * Math.sign(gy);
    for (const [axis, d] of [
      ['x', px],
      ['y', py],
    ] as const) {
      if (d === 0) continue;
      const movedA = this.nudge(a, axis, d);
      const movedB = this.nudge(b, axis, -d);
      if (!movedA) this.nudge(b, axis, -d);
      if (!movedB) this.nudge(a, axis, d);
    }
  }

  /** 引き戻す：岩に入ってしまうなら動かさない（false）。 */
  private nudge(sub: Sub, axis: 'x' | 'y', d: number): boolean {
    const x = axis === 'x' ? sub.x + d : sub.x;
    const y = axis === 'y' ? sub.y + d : sub.y;
    if (this.blocked(x, y, SUB_RADIUS) && !this.blocked(sub.x, sub.y, SUB_RADIUS)) return false;
    sub.x = x;
    sub.y = y;
    return true;
  }

  /** 2人のまん中（画面の真ん中）。 */
  center(): { x: number; y: number } {
    const n = this.subs.length || 1;
    return {
      x: this.subs.reduce((sum, sub) => sum + sub.x, 0) / n,
      y: this.subs.reduce((sum, sub) => sum + sub.y, 0) / n,
    };
  }

  private moveFish(dt: number): void {
    for (const fish of this.fish) {
      const rule = speciesById.get(fish.species);
      if (!rule) continue;
      fish.wobble += dt;
      // 岩にぶつかりそうなら、向きを変える（洞窟の中の魚は、部屋の中を行ったり来たり）。
      if (this.solidAt(fish.x + fish.dir * 1.2, fish.y)) fish.dir = fish.dir === 1 ? -1 : 1;
      fish.x += fish.dir * rule.speed * dt;
      const fy = clamp(fish.y + Math.sin(fish.wobble * 1.3 + fish.n) * 0.4 * dt, 1, FLOOR - 1);
      if (!this.solidAt(fish.x, fy)) fish.y = fy;
      if (fish.x < -6 || fish.x > WORLD_W + 6) fish.dir = fish.x < 0 ? 1 : -1;
      // 網に当たって暴れている大物は、当たりが古くなると元にもどる。
      if (fish.hits.length > 0 && this.time - fish.lastHit > STRUGGLE) fish.hits = [];
      // 近くの潜水艇から、少し逃げる。
      for (const sub of this.subs) {
        const d = Math.hypot(sub.x - fish.x, sub.y - fish.y);
        if (d < 4 && d > 0.01) fish.dir = sub.x > fish.x ? -1 : 1;
      }
    }
  }

  private moveHazards(dt: number): void {
    for (const hazard of this.hazards) {
      hazard.timer -= dt;
      if (hazard.hits.length > 0 && this.time - hazard.lastHit > STRUGGLE) hazard.hits = [];
      if (hazard.kind === 'jelly' || hazard.kind === 'shock') {
        hazard.x += Math.sin(this.time * 0.4 + hazard.n) * 0.6 * dt;
        hazard.y = hazard.home + Math.sin(this.time * 1.1 + hazard.n) * 1.2;
        if (hazard.kind === 'shock' && hazard.timer <= 0) {
          if (hazard.phase === 'charge') {
            hazard.phase = 'zap';
            hazard.timer = SHOCK_ZAP;
          } else {
            hazard.phase = 'charge';
            hazard.timer = SHOCK_CHARGE + this.random() * 1.2;
          }
        }
        continue;
      }
      // サメ：見回り → 気づいたら、ためて → 突進 → 休む。
      const target = this.nearestSub(hazard.x, hazard.y);
      switch (hazard.phase) {
        case 'patrol':
          if (this.solidAt(hazard.x + hazard.dir * 3, hazard.y))
            hazard.dir = hazard.dir === 1 ? -1 : 1;
          hazard.x += hazard.dir * hazardRules.shark.speed * dt;
          if (hazard.x < 2 || hazard.x > WORLD_W - 2) hazard.dir = hazard.x < 2 ? 1 : -1;
          if (target && target.distance < SHARK_SENSE) {
            hazard.phase = 'windup';
            hazard.timer = SHARK_WINDUP;
            hazard.dir = target.sub.x > hazard.x ? 1 : -1;
          }
          break;
        case 'windup':
          if (hazard.timer <= 0) {
            const aim = target?.sub ?? { x: hazard.x + hazard.dir * 10, y: hazard.y };
            const dx = aim.x - hazard.x;
            const dy = aim.y - hazard.y;
            const length = Math.hypot(dx, dy) || 1;
            hazard.vx = (dx / length) * SHARK_DASH_SPEED;
            hazard.vy = (dy / length) * SHARK_DASH_SPEED;
            hazard.dir = hazard.vx >= 0 ? 1 : -1;
            hazard.phase = 'dash';
            hazard.timer = SHARK_DASH;
          }
          break;
        case 'dash': {
          const hx = clamp(hazard.x + hazard.vx * dt, -4, WORLD_W + 4);
          const hy = clamp(hazard.y + hazard.vy * dt, 2, FLOOR - 2);
          // 岩にぶつかったら、そこで止まって休む。
          const bump = this.solidAt(hx + hazard.dir * 2, hy);
          if (!bump) {
            hazard.x = hx;
            hazard.y = hy;
          }
          if (hazard.timer <= 0 || bump) {
            hazard.phase = 'rest';
            hazard.timer = SHARK_REST;
          }
          break;
        }
        default:
          hazard.x += hazard.dir * 1 * dt;
          if (hazard.timer <= 0) hazard.phase = 'patrol';
      }
    }
  }

  private nearestSub(x: number, y: number): { sub: Sub; distance: number } | null {
    let best: { sub: Sub; distance: number } | null = null;
    for (const sub of this.subs) {
      const distance = Math.hypot(sub.x - x, sub.y - y);
      if (!best || distance < best.distance) best = { sub, distance };
    }
    return best;
  }

  private moveNets(dt: number): void {
    for (const net of this.nets) {
      if (net.open < 0) {
        net.x += net.vx * dt;
        net.y += net.vy * dt;
        net.traveled += NET_SPEED * dt;
        // とどく長さまで飛ぶか、魚・サメ・鉱石・岩にふれたら開く。
        const touching =
          this.fish.some((fish) => this.netTouches(net, fish, 0.6)) ||
          this.hazards.some(
            (hazard) =>
              hazard.kind === 'shark' && this.netNear(net, hazard, 0.6 + hazardRules.shark.radius),
          ) ||
          this.items.some(
            (item) =>
              oreById.has(item.kind as OreKind) && this.netNear(net, item, 0.6 + ORE_RADIUS),
          ) ||
          this.solidAt(net.x, net.y);
        if (net.traveled >= net.range || touching || net.y < 0 || net.y > FLOOR) net.open = 0;
      } else {
        net.open += dt;
        for (const fish of this.fish) {
          if (!net.caught.has(fish.n) && this.netTouches(net, fish, net.radius)) {
            net.caught.add(fish.n);
            this.netHit(net, fish);
          }
        }
        for (const hazard of this.hazards) {
          if (hazard.kind !== 'shark' || net.caught.has(hazard.n)) continue;
          if (!this.netNear(net, hazard, net.radius + hazardRules.shark.radius)) continue;
          net.caught.add(hazard.n);
          this.netHitShark(net, hazard);
        }
        for (const item of this.items) {
          const ore = oreById.get(item.kind as OreKind);
          if (!ore || item.n < 0 || !this.netNear(net, item, net.radius + ORE_RADIUS)) continue;
          this.score += ore.points;
          this.catches.push({ species: ore.id, by: [net.owner], points: ore.points });
          this.emit({
            k: 'catch',
            by: [net.owner],
            species: ore.id,
            points: ore.points,
            x: round2(item.x),
            y: round2(item.y),
          });
          item.n = -1;
        }
      }
    }
    this.nets = this.nets.filter((net) => net.open < NET_OPEN);
    this.fish = this.fish.filter((fish) => !this.caughtIds.has(fish.n));
    this.hazards = this.hazards.filter((hazard) => !this.caughtHazards.has(hazard.n));
    this.items = this.items.filter((item) => item.n >= 0);
    this.caughtIds.clear();
    this.caughtHazards.clear();
  }

  private netNear(net: Net, thing: { x: number; y: number }, reach: number): boolean {
    return Math.hypot(net.x - thing.x, net.y - thing.y) < reach;
  }

  /** 網がサメに当たった：しびれて休む。STRUGGLE 秒のうちに2回当たれば捕まる（だれの網でもよい）。 */
  private netHitShark(net: Net, hazard: Hazard): void {
    hazard.hits.push(net.owner);
    hazard.lastHit = this.time;
    hazard.phase = 'rest';
    hazard.timer = SHARK_REST;
    hazard.vx = 0;
    hazard.vy = 0;
    const x = round2(hazard.x);
    const y = round2(hazard.y);
    if (hazard.hits.length >= SHARK_NETS) {
      const by = [...new Set(hazard.hits)];
      this.caughtHazards.add(hazard.n);
      this.score += SHARK_POINTS;
      this.catches.push({ species: 'shark', by, points: SHARK_POINTS });
      this.emit({ k: 'catch', by, species: 'shark', points: SHARK_POINTS, x, y });
    } else {
      this.emit({
        k: 'struggle',
        species: 'shark',
        x,
        y,
        need: SHARK_NETS,
        got: hazard.hits.length,
      });
    }
  }

  private netTouches(net: Net, fish: Fish, reach: number): boolean {
    const rule = speciesById.get(fish.species);
    const radius = rule ? bodyOf[rule.size].radius : 1;
    return Math.hypot(net.x - fish.x, net.y - fish.y) < reach + radius;
  }

  /** 網が魚に当たった。小さな魚はすぐ、大物は要る数だけ当たったら捕まる。 */
  private netHit(net: Net, fish: Fish): void {
    const rule = speciesById.get(fish.species);
    if (!rule) return;
    const need = bodyOf[rule.size].nets;
    fish.hits.push(net.owner);
    fish.lastHit = this.time;
    // 巨大なものは、2人の網が要る（2人で遊んでいるとき）。
    const owners = new Set(fish.hits);
    const together = rule.size !== 'huge' || this.subs.length < 2 || owners.size >= 2;
    if (fish.hits.length >= need && together) {
      const by = [...owners];
      this.caughtIds.add(fish.n);
      this.score += rule.points;
      this.catches.push({ species: rule.id, by, points: rule.points });
      this.emit({
        k: 'catch',
        by,
        species: rule.id,
        points: rule.points,
        x: round2(fish.x),
        y: round2(fish.y),
      });
    } else {
      this.emit({
        k: 'struggle',
        species: rule.id,
        x: round2(fish.x),
        y: round2(fish.y),
        need,
        got: Math.min(fish.hits.length, need),
      });
    }
  }

  /** ぶつかったか（じゃまもの・ひろうもの）。 */
  private touch(): void {
    for (const sub of this.subs) {
      for (const hazard of this.hazards) {
        const rule = hazardRules[hazard.kind];
        const d = Math.hypot(sub.x - hazard.x, sub.y - hazard.y);
        let hit = d < rule.radius + SUB_RADIUS;
        let damage = rule.damage;
        if (hazard.kind === 'shock' && hazard.phase === 'zap' && d < SHOCK_RADIUS + SUB_RADIUS) {
          hit = true;
        } else if (hazard.kind === 'shock' && hazard.phase !== 'zap') {
          damage = hazardRules.jelly.damage;
        }
        if (hazard.kind === 'shark' && hazard.phase !== 'dash') damage = Math.round(damage / 2);
        if (hit) this.damage(sub, damage, hazard);
      }
      for (const item of this.items) {
        // 鉱石は、さわってもとれない（網でとる）。
        if (oreById.has(item.kind as OreKind)) continue;
        if (Math.hypot(sub.x - item.x, sub.y - item.y) > 2) continue;
        if (item.kind === 'repair') {
          sub.hull = Math.min(sub.hullMax, sub.hull + 25);
          this.emit({ k: 'repair', who: sub.id, x: round2(item.x), y: round2(item.y) });
        } else if (!this.treasureTaken) {
          this.treasureTaken = true;
          this.score += 3000;
          this.catches.push({ species: 'treasure', by: [sub.id], points: 3000 });
          this.emit({
            k: 'treasure',
            who: sub.id,
            points: 3000,
            x: round2(item.x),
            y: round2(item.y),
          });
        }
        item.n = -1;
      }
      this.items = this.items.filter((item) => item.n >= 0);
    }
  }

  private damage(sub: Sub, base: number, hazard: Hazard): void {
    if (sub.invulnerable > 0 || sub.emergency) return;
    // 装甲が強いほど、傷は小さい。ぶつかると酸素も少しもれる。
    const amount = Math.max(1, Math.round(base * sub.armor));
    sub.hull = Math.max(0, sub.hull - amount);
    sub.oxygen = Math.max(0, sub.oxygen - amount * OXYGEN_PER_DAMAGE);
    sub.invulnerable = INVULNERABLE;
    // はじかれる。
    const dx = sub.x - hazard.x;
    const dy = sub.y - hazard.y;
    const length = Math.hypot(dx, dy) || 1;
    sub.vx = (dx / length) * 12;
    sub.vy = (dy / length) * 12;
    this.emit({
      k: 'hit',
      who: sub.id,
      by: hazard.kind,
      damage: amount,
      x: round2(sub.x),
      y: round2(sub.y),
    });
    if (hazard.kind === 'shark' && hazard.phase === 'dash') {
      hazard.phase = 'rest';
      hazard.timer = SHARK_REST;
    }
    if (sub.oxygen <= 0 && sub.y > SURFACE_Y) this.startEmergency(sub);
  }

  /** まわりに魚・じゃまもの・修理の箱を出し、遠くのものは消す。深いほどじゃまものが多い。 */
  private spawn(dt: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 0.25;
    const center = this.center();
    const near = (y: number) => Math.abs(y - center.y) < VIEW_H * 1.6;
    this.fish = this.fish.filter((fish) => near(fish.y));
    this.hazards = this.hazards.filter((hazard) => near(hazard.y));
    this.items = this.items.filter((item) => item.kind !== 'repair' || near(item.y));
    const depth = center.y;
    this.stockCaves(center.y);
    // 画面の外（上か下の、少し先）に出す。岩の中には出さない。
    const place = (): { x: number; y: number } | null => {
      for (let tries = 0; tries < 6; tries++) {
        const below = this.random() < 0.7;
        const y = clamp(
          center.y + (below ? 1 : -1) * (VIEW_H * 0.6 + this.random() * VIEW_H * 0.7),
          2,
          FLOOR - 2,
        );
        const at = { x: 2 + this.random() * (WORLD_W - 4), y };
        if (!this.blocked(at.x, at.y, 2.5)) return at;
      }
      return null;
    };
    if (this.fish.length < 12) {
      const at = place();
      const pick = at ? this.pickSpecies(at.y) : null;
      if (at && pick) {
        this.fish.push({
          n: this.next(),
          species: pick.id,
          x: at.x,
          y: at.y,
          dir: this.random() < 0.5 ? 1 : -1,
          hits: [],
          lastHit: 0,
          wobble: this.random() * 10,
        });
      }
    }
    // じゃまもの：深いほど多い（浅瀬は少なく、深海は3倍）。
    const want = Math.round(2 + Math.min(1, depth / 600) * 7);
    const hazardAt = this.hazards.length < want && depth > 5 ? place() : null;
    if (hazardAt) {
      const at = hazardAt;
      const kinds = (Object.keys(hazardRules) as HazardKind[]).filter((kind) => {
        const range = hazardRules[kind].depth;
        return at.y >= range[0] && at.y <= range[1];
      });
      if (kinds.length > 0) {
        const kind = kinds[Math.floor(this.random() * kinds.length)] as HazardKind;
        this.hazards.push({
          n: this.next(),
          kind,
          x: at.x,
          y: at.y,
          dir: this.random() < 0.5 ? 1 : -1,
          phase: kind === 'shark' ? 'patrol' : 'charge',
          timer: kind === 'shock' ? this.random() * SHOCK_CHARGE : 0,
          vx: 0,
          vy: 0,
          home: at.y,
          hits: [],
          lastHit: 0,
        });
      }
    }
    // 修理の箱：ときどき。
    if (
      this.items.filter((item) => item.kind === 'repair').length < 1 &&
      this.random() < 0.02 &&
      depth > 20
    ) {
      const at = place();
      if (at) this.items.push({ n: this.next(), kind: 'repair', x: at.x, y: at.y });
    }
  }

  /** 近くへ来た洞窟に、鉱石（2〜4つ、部屋の床やかべぎわ）と、ときどき魚を1匹入れる。 */
  private stockCaves(centerY: number): void {
    for (const rock of this.rocks) {
      if (rock.stocked || rock.caves.length === 0) continue;
      if (rock.y > centerY + VIEW_H * 2 || rock.y + rock.h < centerY - VIEW_H * 2) continue;
      rock.stocked = true;
      const room = rock.caves[0]!;
      const count = 2 + Math.floor(this.random() * 3);
      for (let i = 0; i < count; i++) {
        const x = room.x + 1.5 + this.random() * (room.w - 3);
        const floor = this.random() < 0.6;
        const y = floor ? room.y + room.h - 0.9 : room.y + 1.5 + this.random() * (room.h - 3);
        this.items.push({ n: this.next(), kind: this.pickOre(y), x, y });
      }
      if (this.random() < 0.6) {
        const pick = this.pickSpecies(room.y + room.h / 2, ['small', 'medium']);
        if (pick) {
          this.fish.push({
            n: this.next(),
            species: pick.id,
            x: room.x + room.w / 2,
            y: room.y + room.h / 2,
            dir: this.random() < 0.5 ? 1 : -1,
            hits: [],
            lastHit: 0,
            wobble: this.random() * 10,
          });
        }
      }
    }
  }

  private pickOre(depth: number): OreKind {
    const list = ores.filter((entry) => depth >= entry.from);
    const total = list.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = this.random() * total;
    for (const entry of list) {
      roll -= entry.weight;
      if (roll <= 0) return entry.id;
    }
    return list[list.length - 1]?.id ?? 'ore-copper';
  }

  private pickSpecies(depth: number, sizes?: Size[]): Species | null {
    const list = species.filter(
      (entry) =>
        depth >= entry.depth[0] &&
        depth <= entry.depth[1] &&
        (!sizes || sizes.includes(entry.size)),
    );
    const total = list.reduce((sum, entry) => sum + entry.weight, 0);
    if (total <= 0) return null;
    let roll = this.random() * total;
    for (const entry of list) {
      roll -= entry.weight;
      if (roll <= 0) return entry;
    }
    return list[list.length - 1] ?? null;
  }

  /** 終わりか：どちらかの船体が壊れた、または2人そろって海面へ戻った。 */
  private checkEnd(): void {
    if (this.subs.some((sub) => sub.hull <= 0)) {
      this.finish('broken');
      return;
    }
    const dived = this.subs.every((sub) => sub.deepest > 15);
    if (dived && this.subs.every((sub) => sub.y < 1.2)) this.finish('returned');
  }

  private finish(result: SubdiveResult): void {
    if (this.status === 'over') return;
    this.status = 'over';
    this.result = result;
    this.finalScore = Math.round(this.score * (result === 'returned' ? RETURN_BONUS : 1));
    this.onFinish?.(this.view());
  }

  /** 開発とテスト用：魚・じゃまもの・鉱石を、決めた所に置く。 */
  place(kind: 'fish' | 'ore' | HazardKind, id: string, x: number, y: number): number {
    const n = this.next();
    if (kind === 'fish') {
      this.fish.push({ n, species: id, x, y, dir: 1, hits: [], lastHit: 0, wobble: 0 });
    } else if (kind === 'ore') {
      this.items.push({
        n,
        kind: oreById.has(id as OreKind) ? (id as OreKind) : 'ore-copper',
        x,
        y,
      });
    } else {
      this.hazards.push({
        n,
        kind,
        x,
        y,
        dir: 1,
        phase: kind === 'shark' ? 'patrol' : 'charge',
        timer: kind === 'shock' ? SHOCK_CHARGE : 0,
        vx: 0,
        vy: 0,
        home: y,
        hits: [],
        lastHit: 0,
      });
    }
    return n;
  }

  /** 開発とテスト用：まわりに何も出さない（決めた所に置いたものだけで試す）。 */
  quiet(): void {
    this.spawnTimer = Number.POSITIVE_INFINITY;
  }

  view(): SubdiveState {
    const center = this.center();
    const near = (top: number, bottom: number) =>
      top < center.y + VIEW_H * 2 && bottom > center.y - VIEW_H * 2;
    return {
      status: this.status,
      t: round2(this.time),
      subs: this.subs.map((sub) => ({
        id: sub.id,
        name: sub.name,
        x: round2(sub.x),
        y: round2(sub.y),
        vx: round2(sub.vx),
        vy: round2(sub.vy),
        face: sub.face,
        hull: Math.round(sub.hull),
        hullMax: sub.hullMax,
        inv: sub.invulnerable > 0,
        cd: round2(sub.cooldown),
        deepest: Math.round(sub.deepest),
        oxygen: Math.round(sub.oxygen * 10) / 10,
        oxygenMax: sub.oxygenMax,
        emergency: sub.emergency,
        speed: sub.speed,
        lv: SUB_UPGRADE_KINDS.map((kind) => sub.levels[kind]),
      })),
      fish: this.fish.map((fish) => [
        fish.n,
        fish.species,
        round2(fish.x),
        round2(fish.y),
        fish.dir,
        fish.hits.length,
      ]),
      hazards: this.hazards.map((hazard) => [
        hazard.n,
        hazard.kind,
        round2(hazard.x),
        round2(hazard.y),
        hazard.dir,
        hazard.phase,
      ]),
      nets: this.nets.map((net) => [
        net.n,
        net.owner,
        round2(net.x),
        round2(net.y),
        net.open >= 0 ? 1 : 0,
        round2(net.radius),
      ]),
      items: this.items
        .filter((item) => !oreById.has(item.kind as OreKind) || near(item.y, item.y))
        .map((item) => [item.n, item.kind, round2(item.x), round2(item.y)]),
      rocks: this.rocks
        .filter((rock) => near(rock.y, rock.y + rock.h))
        .map((rock) => [
          rock.n,
          ...[rock, ...rock.caves].flatMap((rect) => [
            round2(rect.x),
            round2(rect.y),
            round2(rect.w),
            round2(rect.h),
          ]),
        ]),
      events: [...this.events],
      score: this.score,
      catches: [...this.catches],
      result: this.result,
      finalScore: this.finalScore,
    };
  }
}
