/**
 * 灯りの粒の並びと、出番の時刻。
 *
 * 電球は正方形の格子に固定されていて、動くのは明るさだけ。粒は段（横の並び）を守ったまま
 * 横へ流れ、同じ電球に重なったところほど明るくなる。動きの計算は GPU（lattice-gl.ts）でするので、
 * ここでは、絵を格子の目に写し取ることと、いつ集まって、いつほどけるかだけを決める。
 */

/** 粒ひとつにつき、x・y（目）・明るさ・灯る順・乱数3つ・細い線の点か（1か0）を並べた数。 */
export const GRAIN = 8;

export interface Shape {
  /** still は決まった粒の並び、globe は回る地球（粒は円の中の全部の目）。 */
  kind: 'still' | 'globe';
  grains: Float32Array;
  count: number;
  /** そろっているあいだに光の波が走る向き。 */
  sweep: 'down' | 'across' | 'twinkle';
  /** 絵の大きさ（目）。粒の座標は、この枠の左上から数える。 */
  width: number;
  height: number;
}

/** 集まる・とどまる・ほどける、それぞれの秒数。 */
export interface Beats {
  gather: number;
  hold: number;
  scatter: number;
}

/** 出番。start は、始まりから数えた秒。 */
export interface Cue extends Beats {
  start: number;
}

/**
 * 扉を初めて開いたときの流れ（秒）。
 * 紋 → 題字（そろってから、下に小さく作者の名前）→ 帯 → 最初の形（地球）→ ログイン欄。
 * 前の形がうすい帯になって残っているうちに、次の形がその帯から集まりはじめる。
 */
export const OPENING = {
  crest: { start: 0, gather: 1.8, hold: 1.4, scatter: 1.5 },
  title: { start: 3.8, gather: 2.1, hold: 2.5, scatter: 1.5 },
  credit: { start: 5.8, gather: 1, hold: 1.6, scatter: 1.1 },
  /** 最初の形が集まりはじめる時刻。 */
  finale: 9.2,
  /** ログイン欄が静かに出はじめる時刻。題字がほどけきってから出す。 */
  reveal: 9.9,
} as const satisfies Record<string, Cue | number>;

/** 扉で、かわるがわる灯る形の時間。ゆらぎ（breath.ts）が見えるだけ、長くとどめる。 */
export const LOOP = {
  globe: { gather: 1.9, hold: 9, scatter: 1.6 },
  tree: { gather: 1.8, hold: 14, scatter: 1.6 },
  town: { gather: 1.8, hold: 8, scatter: 1.6 },
} as const satisfies Record<string, Beats>;

/** 次の形が、前の形の終わりより、これだけ早く集まりはじめる（秒）。 */
export const OVERLAP = 0.8;

export const spanOf = (beats: Beats) => beats.gather + beats.hold + beats.scatter;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 出番が始まってからの秒数で、そろい具合（0＝そろっている、1＝ほどけきった）を返す。
 * lattice-gl.ts の loose() と同じ式。GPU の中は確かめにくいので、こちらを単体テストで見張る。
 */
export function looseness(order: number, h: number, t: number, beats: Beats): number {
  if (t < beats.gather) {
    const wait = beats.gather * (order * 0.12 + h * 0.1);
    return (1 - clamp01((t - wait) / (beats.gather * 0.78))) ** 1.45;
  }
  const s = t - beats.gather - beats.hold;
  if (s <= 0) return 0;
  return clamp01((s / beats.scatter - h * 0.08) / 0.92) ** 1.25;
}

/** かわるがわる灯る形のうち、時刻 t に見えているもの（重なるあいだは2つ）。 */
export function onStage(t: number, order: Beats[]): { index: number; t: number }[] {
  if (t < 0 || order.length === 0) return [];
  const steps = order.map((beats) => spanOf(beats) - OVERLAP);
  const round = steps.reduce((sum, step) => sum + step, 0);
  const lap = Math.floor(t / round);
  let from = t - lap * round;
  let index = 0;
  while (from >= steps[index]!) from -= steps[index++]!;
  const now = [{ index, t: from }];
  const before = (index + order.length - 1) % order.length;
  const late = from + steps[before]!;
  if ((index > 0 || lap > 0) && late < spanOf(order[before]!)) now.push({ index: before, t: late });
  return now;
}

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** 絵を格子の目の細かさで写し取り、光っている目を粒にする。 */
function sample(
  width: number,
  height: number,
  sweep: Shape['sweep'],
  paint: Paint,
  order: (x: number, y: number) => number,
): Shape {
  const over = 4;
  const canvas = document.createElement('canvas');
  canvas.width = width * over;
  canvas.height = height * over;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const grains: number[] = [];
  if (ctx) {
    ctx.scale(over, over);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    paint(ctx, width, height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let j = 0; j < over; j++)
          for (let i = 0; i < over; i++)
            sum += data[((y * over + j) * canvas.width + x * over + i) * 4 + 3]!;
        const v = sum / (255 * over * over);
        if (v < 0.3) continue;
        pushGrain(grains, x, y, Math.min(1, 0.35 + v * 0.75), order(x / width, y / height));
      }
    }
  }
  return shapeOf('still', grains, sweep, width, height);
}

function pushGrain(grains: number[], x: number, y: number, v: number, order: number) {
  const seed = y * 512 + x;
  grains.push(x, y, v, clamp01(order), hash(seed), hash(seed + 0.37), hash(seed + 0.71), 0);
}

/**
 * 細い線（左右か上下の、どちらのとなりにも点がない所）の点に、印を付ける。
 * list は、点ひとつにつき stride 個の数で、はじめの2つが x・y（整数の目）。印は mark 番目に書く。
 */
export function markThin(list: Float32Array, stride: number, mark: number): void {
  const key = (x: number, y: number) => y * 8192 + x;
  const lit = new Set<number>();
  for (let i = 0; i < list.length; i += stride) lit.add(key(list[i]!, list[i + 1]!));
  for (let i = 0; i < list.length; i += stride) {
    const [x, y] = [list[i]!, list[i + 1]!];
    const alone = (dx: number, dy: number) =>
      !lit.has(key(x - dx, y - dy)) && !lit.has(key(x + dx, y + dy));
    list[i + mark] = alone(1, 0) || alone(0, 1) ? 1 : 0;
  }
}

function shapeOf(
  kind: Shape['kind'],
  grains: number[],
  sweep: Shape['sweep'],
  width: number,
  height: number,
): Shape {
  const data = new Float32Array(grains);
  if (kind === 'still') markThin(data, GRAIN, 7);
  return { kind, grains: data, count: data.length / GRAIN, sweep, width, height };
}

/**
 * 扉のはじめに灯る紋。5つの輪が、となりどうしと結び合って、ひとつの花になる。
 * 日本の文様の「輪違い」の組み立て方で、家族のつながりを描いた、このアプリだけの形。
 */
export function crestShape(size: number): Shape {
  return sample(
    size,
    size,
    'twinkle',
    (ctx) => {
      const c = size / 2;
      const r = size / 2 - 1;
      const ring = r * 0.45;
      const width = Math.max(1.6, r * 0.09);
      const around = Array.from({ length: 5 }, (_, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        return { x: c + Math.cos(angle) * (r - ring), y: c + Math.sin(angle) * (r - ring), angle };
      });
      const arc = (at: { x: number; y: number }, from: number, to: number, wide: number) => {
        ctx.lineWidth = wide;
        ctx.beginPath();
        ctx.arc(at.x, at.y, ring - width / 2, from, to);
        ctx.stroke();
      };
      for (const at of around) arc(at, 0, Math.PI * 2, width);
      // 上を通る輪のまわりをひとすじ抜いて、鎖のように、くぐっているところを見せる。
      for (const at of around) {
        const [from, to] = [at.angle + 0.35, at.angle + 1.75];
        ctx.globalCompositeOperation = 'destination-out';
        arc(at, from, to, width + Math.max(2, r * 0.09));
        ctx.globalCompositeOperation = 'source-over';
        arc(at, from - 0.12, to + 0.12, width);
      }
      ctx.beginPath();
      ctx.arc(c, c, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    },
    (x, y) => Math.hypot(x - 0.5, y - 0.5) * 1.6,
  );
}

/** 5×7の点で描く小さな文字（「made by rnaka」に要る字だけ）。1段が1文字。 */
const TINY: Record<string, string[]> = {
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  b: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'],
  m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  n: ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#'],
  r: ['....', '....', '#.##', '##..', '#...', '#...', '#...'],
  y: ['.....', '.....', '#...#', '#...#', '.####', '....#', '.###.'],
};

/** 小さな文字の1行。題字の下に、作者の名前を添える。 */
export function tinyShape(text: string): Shape {
  const grains: number[] = [];
  let at = 0;
  for (const letter of text) {
    const rows = TINY[letter];
    if (!rows) {
      at += 4;
      continue;
    }
    for (const [y, row] of rows.entries())
      for (const [x, dot] of [...row].entries())
        if (dot === '#') pushGrain(grains, at + x, y, 1, 0.5);
    at += rows[0]!.length + 1;
  }
  return shapeOf('still', grains, 'across', at - 1, 7);
}

/** 回る地球。粒は円の中の全部の目で、どこが光るかは GPU が、いまの向きから決める。 */
export function globeShape(size: number): Shape {
  const grains: number[] = [];
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (Math.hypot(x - c, y - c) <= size / 2) pushGrain(grains, x, y, 1, x / size);
  return shapeOf('globe', grains, 'twinkle', size, size);
}

/** 3世代の家系図。夫婦を結ぶ線と、子へ下りる線。上の世代から灯る。 */
export function treeShape(across: number, down: number): Shape {
  return sample(
    across,
    down,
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

export const TITLE_FONT = '"Noto Sans JP", "Noto Sans CJK JP", "Inter", system-ui, sans-serif';

/** アプリの名前。画面の言語に合わせ、長い名前は2行に分ける。大きさは文字に合わせて決まる。 */
export function wordShape(text: string, across: number, down: number): Shape {
  const lines = text.includes(' ') ? text.split(' ') : [text];
  const probe = document.createElement('canvas').getContext('2d');
  let widest = 100;
  if (probe) {
    probe.font = `700 100px ${TITLE_FONT}`;
    widest = Math.max(...lines.map((line) => probe.measureText(line).width));
  }
  const leading = 1.08;
  const size = Math.min(((across - 2) * 100) / widest, (down - 2) / (lines.length * leading));
  return sample(
    Math.ceil((widest * size) / 100) + 2,
    Math.ceil(size * leading * lines.length) + 2,
    'across',
    (ctx, width, height) => {
      ctx.font = `700 ${size}px ${TITLE_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [index, line] of lines.entries())
        ctx.fillText(
          line,
          width / 2,
          height / 2 + (index - (lines.length - 1) / 2) * size * leading,
        );
    },
    (x) => x,
  );
}

/** 夜の家並み。屋根の輪郭と、灯りのついた窓。 */
export function townShape(across: number, down: number): Shape {
  return sample(
    across,
    down,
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
