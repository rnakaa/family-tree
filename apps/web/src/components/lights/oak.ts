import { fieldShape, hash, type Shape } from './lattice';

/**
 * 根を張った大きな木。枝をいっぱいに広げた樹冠と、地面の下に広がる根が、ゆるく対になる。
 *
 * 長さは、こずえから根の先までの高さを1とする。x は幹のまん中が0、y は上から下へ。
 * 形は決まった乱数から作るので、いつも同じになる。左右は、わざとそろえていない。
 */
const GROUND = 0.7;
/** 葉のいちばん暗い所。だいだい色の光だけが見える程度で、黒い穴にはしない。 */
export const DARKEST = 0.36;
/** 絵の横幅。 */
const SPAN = 1.3;

interface Limb {
  x: number;
  y: number;
  /** 太さの半分。 */
  r: number;
  /** 灯る順（0＝根の先、1＝葉の先）。 */
  order: number;
  light: number;
}

/** 葉のかたまり（まん中と半径）。後ろのものから並べる。下の枝が見えるように、あいだをあける。 */
const CLUMPS: [number, number, number][] = [
  [-0.05, 0.118, 0.085],
  [0.12, 0.105, 0.075],
  [-0.21, 0.145, 0.09],
  [0.27, 0.15, 0.09],
  [0.04, 0.165, 0.1],
  [-0.36, 0.215, 0.085],
  [0.41, 0.225, 0.09],
  [-0.12, 0.22, 0.095],
  [0.2, 0.235, 0.1],
  [-0.48, 0.3, 0.08],
  [0.53, 0.315, 0.075],
  [-0.27, 0.285, 0.09],
  [0.36, 0.315, 0.085],
  [0.05, 0.285, 0.085],
  [-0.4, 0.365, 0.07],
  [0.46, 0.385, 0.06],
  [-0.1, 0.33, 0.06],
  [0.2, 0.345, 0.06],
];

/** 枝か根を1本のばし、その先を、だんだん細く枝分かれさせる。 */
function grow(
  out: Limb[],
  from: Limb,
  angle: number,
  length: number,
  depth: number,
  seed: number,
  root: boolean,
) {
  const steps = 14;
  let { x, y, r } = from;
  let turn = angle;
  const thin = r * (depth === 0 ? 0.35 : 0.62);
  const bend = (hash(seed) - 0.5) * 0.9;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    turn += bend / steps + Math.sin(k * 6 + seed) * 0.035;
    // 根は、先へ行くほど横へ寝る。枝は、先で少し上を向く。
    if (root) turn += (Math.sign(turn) * 1.2 - turn) * 0.03;
    turn = Math.max(-1.38, Math.min(1.38, turn));
    x += (Math.sin(turn) * length) / steps;
    y += ((root ? 1 : -1) * Math.cos(turn) * length) / steps;
    const far = from.order + (root ? -1 : 1) * 0.16 * k;
    const light = root
      ? Math.max(0.62, from.light - 0.2 * k)
      : Math.max(0.8, from.light - 0.12 * k);
    out.push({ x, y, r: from.r + (thin - from.r) * k, order: far, light });
  }
  r = thin;
  if (depth === 0) return;
  const tip = out[out.length - 1]!;
  const fork = (root ? 0.36 : 0.34) + hash(seed + 0.3) * 0.2;
  for (const [index, side] of [-1, 1].entries())
    grow(
      out,
      { ...tip, r: r * (index === 0 ? 0.92 : 0.78) },
      turn + side * fork,
      length * (0.62 + hash(seed + index + 0.6) * 0.2),
      depth - 1,
      seed * 2.3 + index + 1,
      root,
    );
}

function skeleton(): Limb[] {
  const out: Limb[] = [];
  // 幹。生え際で、すそが広がる。
  for (let i = 0; i <= 40; i++) {
    const k = i / 40;
    out.push({
      x: Math.sin(k * 2.6) * 0.012,
      y: GROUND + 0.015 - k * 0.25,
      r: 0.034 + 0.034 * (1 - k) ** 5,
      order: 0.4 + k * 0.12,
      light: 1.5 - 0.45 * k,
    });
  }
  const top = out[out.length - 1]!;
  for (const [angle, length, r, down, seed] of [
    [-1.12, 0.2, 0.02, 0.05, 3],
    [-0.62, 0.21, 0.023, 0.01, 8],
    [-0.12, 0.2, 0.022, 0, 5],
    [0.46, 0.22, 0.024, 0, 12],
    [1.05, 0.23, 0.02, 0.03, 7],
  ] as const)
    grow(out, { ...top, y: top.y + down, r }, angle, length, 2, seed, false);
  for (const [x, angle, length, r, seed] of [
    [-0.04, -1.2, 0.2, 0.022, 4],
    [-0.025, -0.72, 0.15, 0.02, 9],
    [0, -0.1, 0.12, 0.02, 6],
    [0.025, 0.62, 0.14, 0.02, 13],
    [0.04, 1.14, 0.22, 0.022, 2],
  ] as const)
    grow(out, { x, y: GROUND + 0.01, r, order: 0.4, light: 1.35 }, angle, length, 2, seed, true);
  return out;
}

/** なめらかなでこぼこ（0〜1）。葉のかたまりの縁と、葉の濃淡に使う。 */
function rough(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const ease = (f: number) => f * f * (3 - 2 * f);
  const [u, v] = [ease(x - i), ease(y - j)];
  const at = (a: number, b: number) => hash(a * 7.13 + b * 31.7 + 0.5);
  const top = at(i, j) * (1 - u) + at(i + 1, j) * u;
  return top * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

export function oakShape(across: number, down: number): Shape {
  const size = Math.min(down, across / SPAN);
  const width = Math.floor(size * SPAN);
  const height = Math.floor(size);
  const light = new Float32Array(width * height);
  const order = new Float32Array(width * height);
  const unit = 1 / size;

  // 枝と幹と根。細い先も、1目の幅は残す。
  for (const limb of skeleton()) {
    // こずえの上へ、枝先が突き出さないように。
    if (limb.y < 0.24) continue;
    const cx = (limb.x + SPAN / 2) * size;
    const cy = limb.y * size;
    const r = Math.max(0.5, limb.r * size);
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const side = (x + 0.5 - cx) / r;
        const thin = r < 0.75;
        if (
          thin
            ? x !== Math.floor(cx) || y !== Math.floor(cy)
            : Math.hypot(side, (y + 0.5 - cy) / r) > 1
        )
          continue;
        const at = y * width + x;
        // 太い所は、左寄りを明るく、右の縁を暗くして、丸みを出す。
        const round = r < 1.6 ? 1 : 1.05 - 0.72 * Math.max(0, side + 0.05) ** 1.2;
        const lit = Math.max(0.5, limb.light * round);
        if (light[at] === 0 || lit > light[at]!) {
          light[at] = lit;
          order[at] = limb.order;
        }
      }
  }

  // 葉。光は左上から当たり、かたまりの右下と奥は、濃いだいだい色に沈む。
  // 小さい画面では点が少ないので、こぼれる葉を減らして、形をはっきりさせる。
  const stray = size < 60 ? 0.05 : 0.24;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const px = (x + 0.5) * unit - SPAN / 2;
      const py = (y + 0.5) * unit;
      const at = y * width + x;
      const grain = rough(px * 48 + 9, py * 48) - 0.5;
      const high = Math.min(1, 0.76 + (0.45 - py) * 0.5);
      let shade = 0;
      let near = 9;
      for (let i = CLUMPS.length - 1; i >= 0; i--) {
        const [cx, cy, r] = CLUMPS[i]!;
        const [dx, dy] = [(px - cx) / r, (py - cy) / (r * 0.86)];
        const wave =
          rough(px * 16 + i * 5, py * 16) * 0.44 + rough(px * 42, py * 42 + i) * 0.34 - 0.3;
        const d = Math.hypot(dx, dy) - wave;
        near = Math.min(near, d);
        // 縁の葉を、ところどころ抜いて、丸い段々に見えないようにする。
        if (size >= 60 && d > 0.86 && d <= 1 && hash(y * 97 + x * 13 + i) < 0.3) continue;
        if (d > 1) {
          // 手前のかたまりの右下は、後ろの葉に影を落とす。
          if (dx * 0.5 + dy * 0.75 > 0.1) shade = Math.max(shade, 1 - (d - 1) / 0.42);
          continue;
        }
        const toward = -dx * 0.5 - dy * 0.75;
        const depth = (i / CLUMPS.length) * 0.16;
        const lit = 0.68 + depth + toward * 0.78 + grain * 0.36 - shade * 0.5;
        // 影の濃い所では、奥の枝がのぞく。
        if (light[at]! > 0 && (shade > 0.35 || toward < -0.42)) {
          light[at] = 1;
          near = 0;
          break;
        }
        light[at] = Math.min(1.4, Math.max(DARKEST, lit));
        order[at] = high;
        break;
      }
      // 縁から、葉が少しだけこぼれる。
      if (light[at] === 0 && near > 1 && near < 1.4) {
        if (hash(y * 311 + x * 7 + 0.7) > stray * (1.45 - near) * 2.2) continue;
        light[at] = 0.6 + grain * 0.4;
        order[at] = high;
      }
    }
  return fieldShape(width, height, 'up', light, order);
}
