import { hash, type Shape, sample, TINT } from './lattice';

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

type Ctx = CanvasRenderingContext2D;

const tierCount = 4;

/** 木の、上からの割合 p（0＝こずえ、1＝いちばん下の枝）での、幹からの幅（高さを1とする）。 */
function reachOf(p: number): number {
  const step = p * tierCount;
  const tier = Math.min(tierCount - 1, Math.floor(step));
  const within = step - tier;
  // 段ごとに、上の段の裾より少し内側から始まり、裾へ広がる。
  const foot = 0.13 + 0.086 * tier;
  const head = tier === 0 ? 0 : foot * 0.5;
  return head + (foot - head) * within ** 0.85;
}

const STAR = 0.13;
const FOOT = 0.85;

/** 枝の先（段の裾）の y と、左右の幅。飾りを付ける場所にも使う。 */
const skirt = (yard: Pick<Yard, 'width' | 'height'>, tier: number) => {
  const top = yard.height * STAR * 0.75;
  const long = yard.height * FOOT - top;
  return { y: top + (long * (tier + 1)) / tierCount, reach: (0.13 + 0.086 * tier) * yard.height };
};

/** 箱のまわりは、木の点を抜いて、箱の形をはっきり見せる。 */
function clearGift(ctx: Ctx, { gift }: Yard) {
  const [middle, half] = [gift.x + gift.width / 2, gift.width * 0.36 + 1];
  ctx.clearRect(Math.floor(middle - half), gift.y - 1, Math.ceil(half * 2), gift.bow + 1);
  ctx.clearRect(gift.x - 1, gift.y + gift.bow - 1, gift.width + 2, gift.height);
}

/** 枝に下げる玉（左上の目と、大きさ・色）。段の裾に沿って、赤と金を交互に下げる。 */
function baublesOf({ width, height, gift }: Yard) {
  const size = Math.max(2, Math.round(height * 0.04));
  return Array.from({ length: tierCount }, (_, tier) => {
    const { y, reach } = skirt({ width, height }, tier);
    const count = tier + 2;
    return Array.from({ length: count }, (_, i) => {
      const along = (i / (count - 1)) * 2 - 1;
      const sag = (1 - along * along) * height * 0.03;
      return {
        x: Math.round(width / 2 + along * (reach - size) * 0.72 - size / 2),
        y: Math.round(y - size * 1.5 - height * 0.03 + sag),
        size,
        tint: (i + tier) % 2 === 0 ? TINT.red : TINT.white,
      };
    });
  })
    .flat()
    .filter(
      // 箱に隠れる所には下げない。
      ({ x, y }) => y + size < gift.y - 1 || x + size < gift.x - 2 || x > gift.x + gift.width + 1,
    );
}

/** もみの木。4段の枝と、幹。飾りを付けるなら、玉を下げる所をあけておく。 */
export function firShape(yard: Yard, trimmed = true): Shape {
  const { width, height } = yard;
  const middle = width / 2;
  return sample(
    width,
    height,
    'twinkle',
    (ctx) => {
      const top = Math.round(height * STAR * 0.75);
      const foot = Math.round(height * FOOT);
      for (let y = top; y < foot; y++) {
        const half = Math.round(reachOf((y + 0.5 - top) / (foot - top)) * height);
        ctx.fillRect(middle - half - 0.5, y, half * 2 + 1, 1);
      }
      const trunk = Math.max(2, Math.round(height * 0.035));
      ctx.fillRect(middle - trunk - 0.5, foot, trunk * 2 + 1, height - foot);
      // 段と段の境に、暗い筋を入れて、枝の重なりを見せる。
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 1.2;
      for (let tier = 0; tier < tierCount - 1; tier++) {
        const { y, reach } = skirt(yard, tier);
        ctx.beginPath();
        ctx.moveTo(middle - reach * 0.8, y + 0.5);
        ctx.quadraticCurveTo(middle, y + height * 0.05, middle + reach * 0.8, y + 0.5);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      if (!trimmed) return;
      // 星のうしろの枝先も、あけておく。
      ctx.clearRect(0, 0, width, Math.ceil(starSize(yard) * 1.85) + 1);
      for (const { x, y, size } of baublesOf(yard)) {
        ctx.clearRect(x - 1, y, size + 2, size);
        ctx.clearRect(x, y - 1, size, size + 2);
      }
      clearGift(ctx, yard);
    },
    // 下の枝から、こずえへ灯っていく。
    (_x, y) => 1 - y,
    () => TINT.fir,
  );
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

/** 枝の飾り。赤と金の玉。両脇の小さな箱も、ここに入れる。 */
export function trimShape(yard: Yard): Shape {
  const { width, height } = yard;
  const middle = width / 2;
  const tint = new Map<string, number>();
  const put = (ctx: Ctx, x: number, y: number, w: number, h: number, color: number) => {
    const [left, top] = [Math.round(x), Math.round(y)];
    ctx.fillRect(left, top, w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) tint.set(`${left + i},${top + j}`, color);
  };
  return sample(
    width,
    height,
    'twinkle',
    (ctx) => {
      for (const { x, y, size, tint: color } of baublesOf(yard)) put(ctx, x, y, size, size, color);
      clearGift(ctx, yard);
      // 両脇の小さな箱。
      const small = Math.max(7, Math.round(height * 0.12));
      for (const [x, wide, tall, color] of [
        [middle - yard.gift.width / 2 - small * 1.75, small, Math.round(small * 0.85), TINT.fir],
        [middle + yard.gift.width / 2 + small * 0.6, small + 2, Math.round(small * 0.68), TINT.red],
      ] as const) {
        const left = Math.round(x);
        const top = height - tall;
        put(ctx, left, top, wide, tall, TINT.gold);
        put(ctx, left + (wide >> 1) - 1, top, 2, tall, color);
        put(ctx, left + (wide >> 1) - 3, top - 2, 2, 1, color);
        put(ctx, left + (wide >> 1) + 1, top - 2, 2, 1, color);
        put(ctx, left + (wide >> 1) - 1, top - 1, 2, 1, color);
      }
    },
    (_x, y) => 1 - y,
    (x, y) => tint.get(`${x},${y}`) ?? TINT.gold,
  );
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
      apexX: (c - 0.5) * 4.6,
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
  // はじめは速く、頂のあたりで遅く、着くまえに、もう一度なめらかに。
  const e = k < 0.5 ? 0.5 * (1 - (1 - 2 * k) ** 2) : 0.5 + 0.5 * (2 * k - 1) ** 2;
  const [p, q, r] = [(1 - e) ** 2, 2 * e * (1 - e), e * e];
  const sway = Math.sin(k * Math.PI) * Math.sin(k * 7 + spark.h * 6.283) * mouth.width * 0.1;
  return {
    x: p * start.x + q * apex.x + r * goal.x + sway,
    y: p * start.y + q * apex.y + r * goal.y,
  };
}
