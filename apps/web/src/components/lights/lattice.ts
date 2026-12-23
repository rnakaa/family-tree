/**
 * 灯りの粒の動き。
 *
 * そろっているあいだ、粒は正方形の格子にぴったり並ぶ。ほどけるときは、段を守ったまま
 * 横へ流れて、うすい帯になって消える。どの時刻の絵も時刻だけから計算できる（途中の状態を持たない）。
 */

/** 形を作っている粒ひとつ。座標は格子の目。 */
export interface Grain {
  x: number;
  y: number;
  /** 明るさ（0〜1）。 */
  v: number;
  /** 集まりはじめる順（0が最初、1が最後）。 */
  order: number;
  h1: number;
  h2: number;
  h3: number;
}

export interface Shape {
  grains: Grain[];
  /** そろっているあいだに光の波が走る向き。 */
  sweep: 'down' | 'across' | 'twinkle';
  x0: number;
  y0: number;
  width: number;
  height: number;
  /** ほどけきるまでに、まとまって動く先（目の数）。題字の帯を、次の形のほうへ流す。 */
  drift?: { x: number; y: number };
}

export interface Stage {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const GATHER = 2.4;
export const HOLD = 4;
export const SCATTER = 2.6;
/** 前の形がうすい帯になって残っているうちに、次の形が集まりはじめる。 */
export const OVERLAP = 1.1;
export const CYCLE = GATHER + HOLD + SCATTER - OVERLAP;
/** 扉を開いた最初に、題字がそろったまま灯っている秒数。 */
export const INTRO_HOLD = 1.25;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** なめらかなゆらぎ（-1〜1）。近くの粒は同じ向きに流れ、段が離れると向きが変わる。 */
function flow(x: number, y: number, t: number): number {
  return (
    Math.sin(x * 0.045 + y * 0.21 + t * 1.1) * 0.52 +
    Math.sin(x * 0.03 - y * 0.37 + t * 0.7 + 1.7) * 0.3 +
    Math.sin(x * 0.11 + y * 0.71 + t * 1.5 + 4.1) * 0.18
  );
}

/** 集まりはじめてからの秒数で、そろい具合（0＝そろっている、1＝ほどけきった）を返す。 */
export function looseness(
  grain: Pick<Grain, 'order' | 'h1'>,
  t: number,
  hold: number = HOLD,
): number {
  if (t < GATHER) {
    const delay = grain.order * 0.45 + grain.h1 * 0.3;
    return (1 - clamp01((t - delay) / (GATHER - 0.75))) ** 1.9;
  }
  const s = t - GATHER - hold;
  if (s <= 0) return 0;
  return clamp01((s - grain.h1 * 0.25) / (SCATTER - 0.25)) ** 1.35;
}

/** 描く粒ひとつにつき、横の位置・段・明るさの3つを並べた表。 */
export interface Sparks {
  data: Float32Array;
  count: number;
}

export function pushSpark(sparks: Sparks, x: number, y: number, v: number) {
  const at = sparks.count * 3;
  if (at + 3 > sparks.data.length) return;
  sparks.data[at] = x;
  sparks.data[at + 1] = y;
  sparks.data[at + 2] = v;
  sparks.count++;
}

/**
 * ある時刻の形を描く。粒は sparks に、粒のまわりを満たす光は明るさの格子 light に足し込む。
 *
 * ほどけるとき、粒は段（横の並び）に乗ったまま横へ流れる。まず波のようにゆがみ、
 * 形がわからなくなると、横に長いうすい帯へつぶれていく。集まるときは、その逆をたどる。
 */
export function splat(
  shape: Shape,
  t: number,
  light: Float32Array,
  cols: number,
  rows: number,
  sparks: Sparks,
  hold: number = HOLD,
) {
  if (t < 0 || t > GATHER + hold + SCATTER) return;
  const held = t - GATHER;
  const cx = shape.x0 + shape.width / 2;
  const cy = shape.y0 + shape.height / 2;
  const reach = Math.min(shape.width, 130);
  for (let i = 0; i < shape.grains.length; i++) {
    const grain = shape.grains[i]!;
    const e = looseness(grain, t, hold);
    if (e >= 1) continue;

    let x = grain.x;
    let row = grain.y;
    // 多くの粒は先に消え、一部だけが帯になって残る。
    let v = grain.v * (1 - e) ** (grain.h3 < 0.34 ? 0.8 : 1.7 + grain.h2 * 1.8);
    if (e > 0) {
      const flat = smooth(0.3, 0.92, e);
      const moved = smooth(0, 0.7, e);
      x +=
        (grain.x - cx) * e * e * 0.8 +
        flow(grain.x, grain.y, t) * e * reach * 0.3 +
        (grain.h2 - 0.5) * e * e * reach * 0.55 +
        (shape.drift?.x ?? 0) * moved;
      const band = cy + (grain.h1 - 0.5) * shape.height * 0.2;
      row = Math.round(
        grain.y +
          (band - grain.y) * flat * 0.86 +
          flow(grain.y * 1.7, grain.x * 0.6, t + 9) * e * 4 +
          (shape.drift?.y ?? 0) * moved,
      );
      // そろう直前（とほどけはじめ）に、粒が重なって一瞬だけ白く光る。
      const d = (e - 0.05) / 0.045;
      v *= 1 + 0.8 * Math.exp(-d * d);
    }

    // そろっているあいだも、電球らしくわずかに明滅する。
    v *= 0.88 + 0.1 * Math.sin(t * (1.1 + grain.h1 * 1.6) + grain.h2 * 6.283);
    if (e === 0 && held > 0) {
      if (shape.sweep === 'twinkle') {
        const beat = Math.sin(t * (0.5 + grain.h2) + grain.order * 40);
        v *= 0.86 + 0.3 * Math.max(0, beat) ** 6;
      } else {
        const along =
          shape.sweep === 'down'
            ? (grain.y - shape.y0) / shape.height
            : (grain.x - shape.x0) / shape.width;
        const front = (held / hold) * 1.7 - 0.3;
        const d = (along - front) / 0.13;
        v *= 1 + 0.45 * Math.exp(-d * d);
      }
    }
    if (v < 0.01 || row < 0 || row >= rows) continue;
    pushSpark(sparks, x, row, v);

    // まわりの光は、左右の目に分けて足す（横へなめらかに流れて見える）。
    const left = Math.floor(x);
    if (left < 0 || left + 1 >= cols) continue;
    const share = x - left;
    const at = row * cols + left;
    light[at] = light[at]! + v * (1 - share);
    light[at + 1] = light[at + 1]! + v * share;
  }
}

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** 絵を格子の目の細かさで写し取り、光っている目を粒にする。 */
function sample(
  stage: Stage,
  sweep: Shape['sweep'],
  paint: Paint,
  order: (x: number, y: number) => number,
): Shape {
  const over = 4;
  const canvas = document.createElement('canvas');
  canvas.width = stage.width * over;
  canvas.height = stage.height * over;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const grains: Grain[] = [];
  if (ctx) {
    ctx.scale(over, over);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    paint(ctx, stage.width, stage.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < stage.height; y++) {
      for (let x = 0; x < stage.width; x++) {
        let sum = 0;
        for (let j = 0; j < over; j++)
          for (let i = 0; i < over; i++)
            sum += data[((y * over + j) * canvas.width + x * over + i) * 4 + 3]!;
        const v = sum / (255 * over * over);
        if (v < 0.3) continue;
        const seed = y * stage.width + x;
        grains.push({
          x: stage.x + x,
          y: stage.y + y,
          v: Math.min(1, 0.35 + v * 0.75),
          order: clamp01(order(x / stage.width, y / stage.height)),
          h1: hash(seed),
          h2: hash(seed + 0.37),
          h3: hash(seed + 0.71),
        });
      }
    }
  }
  return {
    grains,
    sweep,
    x0: stage.x,
    y0: stage.y,
    width: stage.width,
    height: stage.height,
  };
}

/** 3世代の家系図。夫婦を結ぶ線と、子へ下りる線。上の世代から灯る。 */
export function treeShape(stage: Stage): Shape {
  return sample(
    stage,
    'down',
    (ctx, width, height) => {
      const s = Math.min(width / 540, height / 360);
      const px = (x: number) => width / 2 + (x - 330) * s;
      const py = (y: number) => height / 2 + (y - 210) * s;
      const r = Math.max(2.6, 23 * s);
      const heads: [number, number][] = [
        [120, 60],
        [240, 60],
        [420, 60],
        [540, 60],
        [90, 210],
        [255, 210],
        [405, 210],
        [570, 210],
        [210, 360],
        [330, 360],
        [450, 360],
      ];
      ctx.lineWidth = Math.max(1, 5 * s);
      const line = (...points: [number, number][]) => {
        ctx.beginPath();
        for (const [index, [x, y]] of points.entries()) {
          // 線を格子の目に合わせて、1列の電球できれいに並べる。
          const at: [number, number] = [Math.floor(px(x)) + 0.5, Math.floor(py(y)) + 0.5];
          if (index === 0) ctx.moveTo(...at);
          else ctx.lineTo(...at);
        }
        ctx.stroke();
      };
      // 祖父母の夫婦が2組、その子どうしが結ばれ、孫が3人。全員がひとつにつながる。
      line([120, 60], [240, 60]);
      line([420, 60], [540, 60]);
      line([180, 60], [180, 135]);
      line([90, 210], [90, 135], [255, 135], [255, 210]);
      line([480, 60], [480, 135]);
      line([405, 210], [405, 135], [570, 135], [570, 210]);
      line([255, 210], [405, 210]);
      line([330, 210], [330, 360]);
      line([210, 360], [210, 288], [450, 288], [450, 360]);
      for (const [x, y] of heads) {
        const cx = Math.floor(px(x)) + 0.5;
        const cy = Math.floor(py(y)) + 0.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    (_x, y) => y,
  );
}

/** アプリの名前。画面の言語に合わせ、長い名前は2行に分ける。 */
export function wordShape(stage: Stage, text: string): Shape {
  return sample(
    stage,
    'across',
    (ctx, width, height) => {
      const lines = text.includes(' ') ? text.split(' ') : [text];
      const font = (size: number) =>
        `700 ${size}px "Noto Sans JP", "Noto Sans CJK JP", "Inter", system-ui, sans-serif`;
      ctx.font = font(100);
      const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
      const size = Math.min((width * 0.94 * 100) / widest, (height * 0.86) / (lines.length * 1.05));
      ctx.font = font(size);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [index, line] of lines.entries())
        ctx.fillText(line, width / 2, height / 2 + (index - (lines.length - 1) / 2) * size * 1.05);
    },
    (x) => x * 0.6,
  );
}

/** 夜の家並み。屋根の輪郭と、灯りのついた窓。 */
export function townShape(stage: Stage): Shape {
  return sample(
    stage,
    'twinkle',
    (ctx, width, height) => {
      const u = Math.min(width / 100, height / 56);
      const ox = (width - 100 * u) / 2;
      const ground = Math.floor((height + 46 * u) / 2);
      const px = (x: number) => Math.floor(ox + x * u);
      const cell = Math.max(1, Math.round(2 * u));
      // 左端・幅・壁の高さ・屋根の高さ・窓の列と段
      const houses: [number, number, number, number, number, number][] = [
        [1, 17, 14, 9, 2, 1],
        [20, 14, 25, 7, 2, 3],
        [37, 26, 18, 14, 3, 2],
        [66, 13, 28, 6, 2, 3],
        [81, 18, 15, 9, 2, 1],
      ];
      ctx.lineWidth = 1;
      for (const [x, w, wall, roof, across, up] of houses) {
        const left = px(x) + 0.5;
        const right = px(x + w) + 0.5;
        const eaves = Math.floor(ground - wall * u) + 0.5;
        const top = Math.floor(eaves - roof * u) + 0.5;
        ctx.beginPath();
        ctx.moveTo(left, ground);
        ctx.lineTo(left, eaves);
        ctx.lineTo((left + right) / 2, top);
        ctx.lineTo(right, eaves);
        ctx.lineTo(right, ground);
        ctx.stroke();
        for (let i = 0; i < across; i++)
          for (let j = 0; j < up; j++) {
            const wx = Math.round(left + ((i + 1) * (right - left)) / (across + 1) - cell / 2);
            const wy = Math.round(eaves + ((j + 0.6) * (ground - eaves)) / (up + 0.3) - cell / 2);
            ctx.fillRect(wx, wy, cell, cell);
          }
      }
      ctx.fillRect(px(0), ground, Math.floor(100 * u), 1);
    },
    (x, y) => (1 - y) * 0.5 + hash(Math.floor(x * 6)) * 0.5,
  );
}
