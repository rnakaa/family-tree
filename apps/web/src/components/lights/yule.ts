import { fieldShape, GRAIN, hash, rough, type Shape, sample, TINT } from './lattice';

/**
 * 最初の演出の、クリスマスツリーとプレゼントの箱。
 *
 * 木（firShape）と、飾り（starShape・trimShape・箱）は、別々の形にしてある。季節が過ぎたら、
 * 飾りを灯さなければ、ふつうの木の演出になる。どの形も、同じ大きさの枠（Yard）の中に描くので、
 * 重ねるだけで位置が合う。となりの形と同じ目に点を置かないよう、重なる所は、木のほうを抜いておく。
 */
export interface Yard {
  /** 枠の大きさ（目）。 */
  width: number;
  height: number;
  /** 開く箱（ふたと本体）の、枠の中での位置と大きさ（目）。 */
  gift: { x: number; y: number; width: number; height: number; lid: number; bow: number };
}

/** 木の高さ（目）から、枠と箱の大きさを決める。左右対称になるよう、幅はどれも奇数にする。 */
export function yardOf(height: number): Yard {
  const odd = (value: number) => Math.round((value - 1) / 2) * 2 + 1;
  const width = odd(height * 0.84);
  const wide = Math.max(13, odd(height * 0.25));
  const lid = Math.max(3, Math.round(height * 0.05));
  const bow = Math.max(4, Math.round(height * 0.075));
  const body = Math.max(8, Math.round(wide * 0.55));
  const total = bow + lid + 1 + body;
  return {
    width,
    height,
    gift: { x: (width - wide) / 2, y: height - total, width: wide, height: total, lid, bow },
  };
}

const STAR = 0.13;
/** いちばん下の枝の裾（高さを1とする）。その下に、幹が少しのぞく。 */
const FOOT = 0.86;
/** 木のいちばん暗い所。深い緑の光だけが見える程度で、黒い穴にはしない。 */
export const DEEP = 0.34;

/** 枝の段。裾の高さ（こずえから、いちばん下の裾までを1とする）と、左右それぞれの広がり（高さを1とする）。 */
const TIERS = [
  { hem: 0.25, left: 0.112, right: 0.128 },
  { hem: 0.44, left: 0.196, right: 0.182 },
  { hem: 0.63, left: 0.252, right: 0.268 },
  { hem: 0.82, left: 0.338, right: 0.322 },
  { hem: 1, left: 0.392, right: 0.404 },
];

/** 玉（まん中からの x・y。高さを1とする）。顔に見えないよう、同じ高さに2つ並べない。 */
const BAUBLES: [number, number, 'red' | 'white'][] = [
  [0.035, 0.275, 'red'],
  [-0.085, 0.37, 'white'],
  [0.11, 0.425, 'red'],
  [-0.02, 0.47, 'red'],
  [-0.175, 0.535, 'red'],
  [0.185, 0.575, 'white'],
  [0.045, 0.59, 'white'],
  [-0.115, 0.645, 'white'],
  [0.2, 0.715, 'red'],
  [-0.25, 0.7, 'red'],
  [-0.2, 0.8, 'white'],
  [0.3, 0.795, 'white'],
];

/** 電飾の列（左の端と右の端の高さ、たるみ。高さを1とする）。どれも、ゆるく斜めに渡す。 */
const STRINGS: [number, number, number][] = [
  [0.285, 0.365, 0.022],
  [0.44, 0.54, 0.032],
  [0.6, 0.72, 0.036],
];

const inside = ({ width, height }: Yard, x: number, y: number) =>
  x >= 0 && y >= 0 && x < width && y < height;

/** 開く箱（ふた・リボン・本体）が占める目か。lidShape と boxShape の形に合わせる。 */
function inGift({ gift }: Yard, x: number, y: number): boolean {
  const { width, lid, bow } = gift;
  const [dx, dy] = [x - gift.x, y - gift.y];
  if (dy < 0 || dx < 0 || dx >= width) return false;
  // 本体は、ふたより左右に1目ずつ狭い。
  if (dy > bow + lid) return dx >= 1 && dx < width - 1;
  if (dy >= bow) return true;
  // 結び目と、左右の輪（三角）。
  const across = Math.abs(dx + 0.5 - width / 2);
  const down = dy + 0.5;
  if (down > bow - 2 && across < width * 0.07 + 1) return true;
  const upper = bow * (1 - across / (width * 0.3));
  const lower = bow * (1 - (0.25 * across) / (width * 0.34));
  return across < width * 0.34 && down > upper - 0.4 && down < lower + 0.4;
}

/** 星のうしろに隠れる目か。 */
function inStar(yard: Yard, x: number, y: number): boolean {
  const r = starSize(yard);
  const [dx, dy] = [x + 0.5 - yard.width / 2, y - r];
  const turn = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) * 5;
  const off = Math.abs(turn - Math.round(turn)) * 2;
  return Math.hypot(dx, dy) < r * (1 - 0.5 * off) + 0.3;
}

interface Dot {
  x: number;
  y: number;
  light: number;
  tint: number;
}

/** 枝に下げる玉の点。左上に小さな照りを、右下に影を付けて、丸く見せる。 */
function baublesOf(yard: Yard): Dot[][] {
  const { width, height } = yard;
  const size = height >= 58 ? 4 : 3;
  return BAUBLES.map(([dx, dy, color]) => {
    const [left, top] = [
      Math.round(width / 2 + dx * height - size / 2),
      Math.round(dy * height - size / 2),
    ];
    const dots: Dot[] = [];
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        if (size === 4 && i % 3 === 0 && j % 3 === 0) continue;
        const shine = i === 1 && j === 1 && size === 4;
        const light = 1.2 - (i + j) * (0.36 / (size - 1));
        dots.push({
          x: left + i,
          y: top + j,
          light: shine ? 1.5 : light,
          tint: shine || color === 'white' ? TINT.gold : TINT.red,
        });
      }
    return dots;
  }).filter((dots) => dots.every(({ x, y }) => inside(yard, x, y) && !inGift(yard, x, y - 1)));
}

/** 枝ぶり。段ごとに、上は明るく、裾と右は深い緑に沈む。返すのは明るさ（0 なら木の外）。 */
function boughs(yard: Yard): Float32Array {
  const { width, height } = yard;
  const light = new Float32Array(width * height);
  const middle = width / 2;
  // こずえは、星の足のあいだから、細くとがって出る。
  const tip = starSize(yard) * 1.42;
  const span = height * FOOT - tip;
  for (let y = Math.floor(tip); y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - middle;
      const side = dx < 0 ? 0 : 1;
      for (const [i, tier] of TIERS.entries()) {
        const above = i === 0 ? 0 : TIERS[i - 1]!.hem;
        const head = tip + span * (i === 0 ? 0 : above - 0.1);
        const reach = (side ? tier.right : tier.left) * height;
        // 裾は、枝先の長さがまちまち。
        const comb = rough(x * 0.62 + i * 9.1, i * 3.7) * 0.75 + hash(x * 3.1 + i * 17) * 0.25;
        const hem = tip + span * tier.hem + (comb - 0.55) * height * 0.052;
        const k = (y + 0.5 - head) / (hem - head);
        if (k < 0 || k > 1) continue;
        // 縁は、下向きの枝先が、2〜3目おきに飛び出す。
        const row = y + side * 1.4 + i;
        const barb = (row % 3) * 0.5 + (hash(Math.floor(row / 3) * 5.3 + side * 11) - 0.5) * 1.8;
        const base = i === 0 ? 0.35 : reach * 0.42;
        const half =
          base +
          (reach - base) * k ** (i === 0 ? 1.15 : 0.9) +
          (k > (i === 0 ? 0.35 : 0.18) ? barb : 0);
        if (Math.abs(dx) > half) continue;
        const from = tip + span * above;
        const fall = Math.max(0, Math.min(1, (y + 0.5 - from) / (hem - from)));
        // 枝の筋は、幹から外へ、斜め下に流れる。
        const needle = rough(Math.abs(dx) * 0.34 - y * 0.55 + i * 4, dx * 0.2 + y * 0.3) - 0.5;
        const lit = 1.12 - fall ** 1.25 * 0.72 - (dx / reach) * 0.24 + needle * 0.5;
        light[y * width + x] = Math.max(DEEP, Math.min(1.3, lit));
        break;
      }
    }
  return light;
}

/** 電飾の点。枝の上だけを通り、玉と箱のうしろには置かない。 */
function stringsOf(yard: Yard, light: Float32Array): Dot[] {
  const { width, height } = yard;
  const taken = new Set(
    baublesOf(yard)
      .flat()
      .flatMap(({ x, y }) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${x + i},${y + j}`))),
  );
  const dots: Dot[] = [];
  for (const [from, to, sag] of STRINGS)
    for (let x = 1; x < width; x += 2) {
      const u = ((x + 0.5 - width / 2) / height) * 1.7;
      const y = Math.round(
        ((from + to) / 2 + (u * (to - from)) / 1.1 + sag * (1 - 4 * u * u)) * height,
      );
      // 縁の枝先には置かない（宙に浮いて見える）。
      if ([-2, 0, 2].some((i) => !inside(yard, x + i, y) || light[y * width + x + i] === 0))
        continue;
      if (taken.has(`${x},${y}`) || inGift(yard, x, y) || inGift(yard, x, y + 1)) continue;
      dots.push({ x, y, light: 1.45, tint: TINT.gold });
    }
  return dots;
}

const upward = ({ width, height }: Yard) =>
  Float32Array.from({ length: width * height }, (_, at) => 1 - Math.floor(at / width) / height);

/** もみの木。5段の枝と、短い幹。飾りを付けるなら、玉と電飾を置く所をあけておく。 */
export function firShape(yard: Yard, trimmed = true): Shape {
  const { width, height, gift } = yard;
  const light = boughs(yard);
  const tint = new Float32Array(width * height).fill(TINT.fir);
  // 幹。箱のうしろに立ち、両脇から少しだけのぞく。奥にあるので、根もとは箱の底より少し上。
  const half = gift.width / 2 + 2;
  const ground = height - Math.max(2, Math.round(height * 0.035));
  const foot = Math.floor(height * FOOT) - 2;
  for (let y = foot; y < ground; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2;
      const at = y * width + x;
      if (Math.abs(dx) > half || light[at]! > 0) continue;
      light[at] = (dx < 0 ? 0.64 : 0.46) - (hash(x * 7 + (y >> 1)) - 0.5) * 0.12;
      tint[at] = TINT.gold;
    }
  }
  if (trimmed) {
    const drop = (x: number, y: number, by: number) => {
      if (!inside(yard, x, y)) return;
      const at = y * width + x;
      if (light[at]! > 0) light[at] = Math.max(DEEP, light[at]! * by);
    };
    const balls = baublesOf(yard).flat();
    // 玉の右下と、箱のまわりの枝は、影に沈めて、手前のものを浮き立たせる。
    for (const { x, y } of balls)
      for (const [i, j] of [
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const)
        drop(x + i, y + j, 0.72);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const near = Math.min(
          ...[1, 2, 3].filter((n) =>
            [
              [n, 0],
              [-n, 0],
              [0, n],
            ].some(([i, j]) => inGift(yard, x + i!, y + j!)),
          ),
          4,
        );
        if (near < 4) drop(x, y, 0.4 + near * 0.15);
        if (inGift(yard, x, y) || inStar(yard, x, y)) light[y * width + x] = 0;
      }
    // 飾りと同じ目には、枝の点を置かない。
    const { grains } = trimShape(yard);
    for (let i = 0; i < grains.length; i += GRAIN) light[grains[i + 1]! * width + grains[i]!] = 0;
  }
  // 下の枝から、こずえへ灯っていく。
  return fieldShape(width, height, 'twinkle', light, upward(yard), tint);
}

const starSize = (yard: Yard) => Math.max(4.5, yard.height * STAR * 0.62);

/** てっぺんの星。いちばん最後に灯る。 */
export function starShape(yard: Yard): Shape {
  const r = starSize(yard);
  return sample(
    yard.width,
    yard.height,
    'twinkle',
    (ctx) => {
      const [cx, cy] = [yard.width / 2, r + 0.5];
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const long = i % 2 === 0 ? r : r * 0.45;
        ctx.lineTo(cx + Math.cos(a) * long, cy + Math.sin(a) * long);
      }
      ctx.fill();
    },
    (x, y) => Math.hypot(x - 0.5, y) * 2,
    () => TINT.white,
  );
}

/** 枝の飾り。赤と金の玉と、電飾。両脇の小さな箱も、ここに入れる。 */
export function trimShape(yard: Yard): Shape {
  const { width, height, gift } = yard;
  const middle = width / 2;
  const light = new Float32Array(width * height);
  const tint = new Float32Array(width * height).fill(TINT.gold);
  const put = ({ x, y, light: v, tint: color }: Dot) => {
    if (!inside(yard, x, y)) return;
    light[y * width + x] = v;
    tint[y * width + x] = color;
  };
  for (const dot of [...stringsOf(yard, boughs(yard)), ...baublesOf(yard).flat()]) put(dot);
  const block = (left: number, top: number, w: number, h: number, color: number) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) put({ x: left + i, y: top + j, light: 1, tint: color });
  };
  // 両脇の小さな箱。
  const small = Math.max(7, Math.round(height * 0.12));
  for (const [x, wide, tall, color] of [
    [middle - gift.width / 2 - small * 1.75, small, Math.round(small * 0.85), TINT.fir],
    [middle + gift.width / 2 + small * 0.6, small + 2, Math.round(small * 0.68), TINT.red],
  ] as const) {
    const left = Math.round(x);
    const top = height - tall;
    block(left, top, wide, tall, TINT.gold);
    block(left + (wide >> 1) - 1, top, 2, tall, color);
    block(left + (wide >> 1) - 3, top - 2, 2, 1, color);
    block(left + (wide >> 1) + 1, top - 2, 2, 1, color);
    block(left + (wide >> 1) - 1, top - 1, 2, 1, color);
  }
  return fieldShape(width, height, 'twinkle', light, upward(yard), tint);
}

/** 開く箱の本体。赤いリボンが、まん中を縦に通る。 */
export function boxShape({ gift }: Yard): Shape {
  const tall = gift.height - gift.bow - gift.lid - 1;
  const band = Math.max(1, Math.round(gift.width * 0.07));
  const middle = (gift.width - 1) / 2;
  return sample(
    gift.width,
    tall,
    'twinkle',
    (ctx) => ctx.fillRect(1, 0, gift.width - 2, tall),
    (_x, y) => 1 - y,
    (x) => (Math.abs(x - middle) <= band ? TINT.red : TINT.gold),
  );
}

/** ふたと、リボンの結び目。本体より、左右へ1目ずつ広い。 */
export function lidShape({ gift }: Yard): Shape {
  const { width, lid, bow } = gift;
  const band = Math.max(1, Math.round(width * 0.07));
  const middle = (width - 1) / 2;
  return sample(
    width,
    lid + bow,
    'twinkle',
    (ctx) => {
      ctx.fillRect(0, bow, width, lid);
      // 左右の輪は、外へふくらむ三角にする（丸い輪は、目のように見える）。
      const c = width / 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(c, bow);
        ctx.lineTo(c + side * width * 0.3, 0);
        ctx.lineTo(c + side * width * 0.34, bow * 0.75);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillRect(c - band - 0.5, bow - 2, band * 2 + 1, 2);
    },
    (_x, y) => 1 - y,
    (x, y) => (y < bow || Math.abs(x - middle) <= band ? TINT.red : TINT.gold),
  );
}

/** 箱からあふれる光の1粒。 */
export interface Spark {
  /** 飛び出す時刻（あふれはじめてからの割合、0〜1）と、着くまでの秒数。 */
  born: number;
  life: number;
  /** 箱の口での左右の位置（-1〜1）と、いちばん高く上がる所（箱の幅を1とした、口からの x・y）。 */
  from: number;
  apexX: number;
  apexY: number;
  /** 着く先の番号（0〜1）。 */
  goal: number;
  h: number;
}

export function sparksOf(count: number): Spark[] {
  return Array.from({ length: count }, (_, i) => {
    const [a, b, c, d] = [hash(i + 0.21), hash(i + 0.47), hash(i + 0.69), hash(i + 0.93)];
    return {
      born: i / count,
      life: 2 + a * 0.8,
      from: b * 2 - 1,
      // 左右へ、同じ数ずつ。
      apexX: (i % 2 === 0 ? -1 : 1) * c * 2.3,
      apexY: -(1.5 + d * 2.6),
      goal: hash(i + 0.05),
      h: a,
    };
  });
}

/**
 * 飛んでいる粒の位置。k は、飛び出してから着くまでの割合（0〜1）。
 * 口から吹き上がり、頂で少しただよってから、次の形のほうへ引き寄せられていく。
 */
export function sparkAt(
  spark: Spark,
  k: number,
  mouth: { x: number; y: number; width: number },
  goal: { x: number; y: number },
): { x: number; y: number } {
  const start = { x: mouth.x + spark.from * mouth.width * 0.4, y: mouth.y };
  const apex = {
    x: mouth.x + spark.apexX * mouth.width,
    // 画面の上へ飛び出さない高さまで。
    y: mouth.y + spark.apexY * Math.min(mouth.width, mouth.y / 4.3),
  };
  // 頂までは、行き先と関わりなく左右へ均等に吹き上がり、そこから行き先へ向かう。
  const rise = 1 - (1 - Math.min(1, k / 0.55)) ** 2;
  const leave = Math.max(0, (k - 0.45) / 0.55);
  const home = leave * leave * (3 - 2 * leave);
  const sway = Math.sin(k * Math.PI) * Math.sin(k * 7 + spark.h * 6.283) * mouth.width * 0.1;
  return {
    x: start.x + (apex.x - start.x) * rise + (goal.x - apex.x) * home + sway,
    y: start.y + (apex.y - start.y) * rise + (goal.y - apex.y) * home,
  };
}
