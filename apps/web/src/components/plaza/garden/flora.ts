import { type FlowerId, flowers, type Stem, varietyOf } from '@family-tree/plaza';
import * as THREE from 'three';
import { BED_D, BED_W, type PlacedBed, SOIL_TOP, seeded } from './layout';
import { type PetalShape, Sculptor } from './sculptor';

/**
 * 花の形と、花壇への植え方（#45）。種類ごとに、茎・葉・花びらの形も育ち方もちがう。
 * 形は種類ごとに1つだけ作り、1本ずつの色・大きさ・開き具合を変えて並べる。
 */

/** 形の種類。plant＝土から生えた株、cut＝花びんにさす1本。 */
export type FloraKey = `${FlowerId}:${'plant' | 'cut'}` | 'sprout' | 'tuft' | 'mound' | 'birthday';

const TAU = Math.PI * 2;
const green = {
  stem: new THREE.Color('#4c8a3a'),
  leaf: new THREE.Color('#3f8a3c'),
  leafTip: new THREE.Color('#7dbb55'),
  dark: new THREE.Color('#2c6b3a'),
  darkTip: new THREE.Color('#4f9350'),
  blue: new THREE.Color('#4b8a66'),
  blueTip: new THREE.Color('#86b98a'),
  fresh: new THREE.Color('#69b844'),
  freshTip: new THREE.Color('#b3de72'),
};

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 位置と向き（Y → X → Z の順に回す）と大きさ。 */
function pose(
  at: THREE.Vector3,
  [rx, ry, rz]: readonly [number, number, number] = [0, 0, 0],
  scale: number | THREE.Vector3 = 1,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    at,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale,
  );
}

/** 根もとから先まで、なめらかに曲がる茎。 */
function stalk(from: THREE.Vector3, to: THREE.Vector3, bow: THREE.Vector3, steps = 6) {
  const middle = from.clone().lerp(to, 0.5).add(bow);
  return new THREE.QuadraticBezierCurve3(from, middle, to).getPoints(steps);
}

const rounded = (t: number) => Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.86)) ** 0.7;
const slender = (t: number) => Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.83)) ** 0.8;
const pointed = (t: number) => Math.min(1, t * 3.2 + 0.25) * (1 - t ** 2.6) ** 0.8;
const broad = (t: number) =>
  t < 0.72
    ? 0.32 + 0.68 * Math.sin((t / 0.72) * Math.PI * 0.5)
    : 1 - ((t - 0.72) / 0.28) ** 2 * 0.75;

/** 形の細かさ。軽い端末では、花びらの分け方を粗くする。 */
export type FloraDetail = 0 | 1;

/** 花（頭）を1つ、matrix の位置に作る。 */
function head(
  s: Sculptor,
  flower: FlowerId,
  matrix: THREE.Matrix4,
  detail: FloraDetail,
  key: number,
) {
  const random = seeded(`${flower}:${key}`);
  const seg = (rows: number, columns: number): [number, number] =>
    detail ? [rows, columns] : [Math.max(2, rows - 2), Math.max(2, columns - 2)];
  const dome = (radius: number, height: number, grain: (y: number, i: number) => number) => {
    const shape = new THREE.SphereGeometry(
      1,
      detail ? 12 : 8,
      detail ? 6 : 4,
      0,
      TAU,
      0,
      Math.PI / 2,
    );
    s.solid(
      shape,
      matrix.clone().multiply(pose(v(0, 0.004, 0), [0, 0, 0], v(radius, height, radius))),
      { center: grain },
      0.35,
      v(0, 0, 0).applyMatrix4(matrix),
    );
    shape.dispose();
  };
  const ring = (
    count: number,
    open: PetalShape,
    closed: PetalShape,
    options: {
      outline: (t: number) => number;
      segments: [number, number];
      offset?: number;
      notch?: number;
      ruffle?: number;
      tone?: readonly [number, number];
      wild?: number;
    },
  ) => {
    const wild = options.wild ?? 0.1;
    for (let i = 0; i < count; i++) {
      const vary = 1 + (random() - 0.5) * wild;
      const tilt = (random() - 0.5) * wild * 1.6;
      s.petal(
        {
          open: { ...open, length: open.length * vary, to: open.to + tilt, from: open.from + tilt },
          closed,
          angle: ((i + (options.offset ?? 0)) / count) * TAU + (random() - 0.5) * wild * 0.8,
          outline: options.outline,
          notch: options.notch,
          ruffle: options.ruffle,
          segments: options.segments,
          tone: options.tone,
          shade: 0.93 + random() * 0.1,
        },
        matrix,
      );
    }
  };
  switch (flower) {
    case 'wild': {
      ring(
        detail ? 15 : 11,
        { length: 0.07, width: 0.0125, from: 1.25, to: 1.72, radius: 0.012, cup: 0.3 },
        { length: 0.045, width: 0.009, from: 0.5, to: -0.35, radius: 0.008, cup: 0.6 },
        { outline: slender, segments: seg(4, 2), wild: 0.16 },
      );
      dome(0.021, 0.015, (y, i) => 0.78 + y * 0.25 + (i % 3) * 0.05);
      break;
    }
    case 'cosmos': {
      ring(
        8,
        { length: 0.115, width: 0.043, from: 1.2, to: 1.62, radius: 0.012, cup: 0.18 },
        { length: 0.06, width: 0.022, from: 0.55, to: -0.4, radius: 0.008, cup: 0.9 },
        { outline: broad, notch: detail ? 0.13 : 0, segments: seg(4, 6), wild: 0.12, ruffle: 0.1 },
      );
      dome(0.019, 0.016, (y, i) => 0.7 + y * 0.3 + (i % 2) * 0.1);
      break;
    }
    case 'tulip': {
      const shut = (radius: number): PetalShape => ({
        length: 0.15,
        width: 0.052,
        from: 0.95,
        to: -0.42,
        curve: 0.45,
        radius,
        cup: 0.85,
      });
      const wide = (radius: number, lean: number): PetalShape => ({
        length: 0.165,
        width: 0.064,
        from: 1.25,
        to: -0.14 + lean,
        curve: 0.42,
        radius,
        cup: 0.72,
      });
      const options = {
        outline: (t: number) =>
          Math.sin(Math.PI * (0.16 + t * 0.8)) ** 0.62 * (t > 0.8 ? 1 - (t - 0.8) * 1.6 : 1),
        segments: seg(8, 4),
        wild: 0.08,
      };
      ring(3, wide(0.004, 0), shut(0.003), options);
      ring(3, wide(0.008, 0.12), shut(0.006), { ...options, offset: 0.5 });
      dome(0.014, 0.05, (y) => 0.7 + y * 0.4);
      break;
    }
    case 'sunflower': {
      const closed: PetalShape = {
        length: 0.1,
        width: 0.018,
        from: 0.9,
        to: -0.7,
        radius: 0.075,
        cup: 0.4,
      };
      ring(
        17,
        {
          length: 0.145,
          width: 0.027,
          from: 1.32,
          to: 1.85,
          radius: 0.085,
          lift: -0.008,
          cup: 0.35,
        },
        closed,
        { outline: pointed, segments: seg(5, 2), wild: 0.2 },
      );
      ring(
        16,
        { length: 0.125, width: 0.026, from: 1.05, to: 1.5, radius: 0.082, lift: 0.002, cup: 0.35 },
        closed,
        { outline: pointed, segments: seg(5, 2), offset: 0.5, wild: 0.2, tone: [0.1, 1] },
      );
      // 種：ひまわりの芯は、金色の角度（137.5度）で並ぶ。
      dome(0.1, 0.022, (y) => 0.75 + y * 0.35);
      const seed = new THREE.OctahedronGeometry(1, 0);
      const count = detail ? 90 : 34;
      for (let i = 0; i < count; i++) {
        const r = 0.096 * Math.sqrt((i + 0.5) / count);
        const a = i * 2.39996;
        const y = 0.026 * Math.sqrt(Math.max(0, 1 - (r / 0.105) ** 2));
        const light = r < 0.04 ? 1.25 : r > 0.078 ? 2.6 : 1.7;
        s.solid(
          seed,
          matrix
            .clone()
            .multiply(pose(v(Math.cos(a) * r, y + 0.004, Math.sin(a) * r), [0, a, 0], 0.0075)),
          { center: () => light },
          0.4,
          v(0, 0, 0).applyMatrix4(matrix),
        );
      }
      seed.dispose();
      // うしろのがく。
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        s.leaf(
          matrix
            .clone()
            .multiply(pose(v(0, -0.014, 0), [0, a, 0]))
            .multiply(pose(v(0, 0, 0.05), [1.45, 0, 0])),
          {
            length: 0.075,
            width: 0.024,
            bend: -0.3,
            color: green.leaf,
            tip: green.leafTip,
            segments: [3, 2],
          },
        );
      }
      break;
    }
    case 'hydrangea': {
      // 小さな4枚花が、まりのように集まる。
      const count = detail ? 54 : 34;
      const radius = 0.132;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / count) * 1.45;
        const a = i * 2.39996;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const normal = v(Math.cos(a) * r, y, Math.sin(a) * r);
        const spot = normal
          .clone()
          .multiplyScalar(radius * (0.94 + random() * 0.1))
          .add(v(0, 0.02, 0));
        const turn = new THREE.Matrix4().compose(
          spot,
          new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), normal),
          v(1, 1, 1),
        );
        const local = matrix.clone().multiply(turn);
        const tone = 0.15 + random() * 0.55 + Math.max(0, y) * 0.3;
        const spin = random() * TAU;
        for (let p = 0; p < 4; p++) {
          const open: PetalShape = {
            length: detail ? 0.043 : 0.052,
            width: detail ? 0.022 : 0.027,
            from: 1.25,
            to: 1.6,
            radius: 0.002,
            cup: 0.2,
          };
          const bud: PetalShape = {
            length: 0.012,
            width: 0.007,
            from: 0.6,
            to: 0,
            radius: 0.001,
            cup: 0.4,
            lift: -0.02,
          };
          s.petal(
            {
              open,
              closed: bud,
              angle: spin + (p / 4) * TAU,
              outline: rounded,
              segments: [2, 2],
              tone: [Math.max(0, tone - 0.3), tone],
              shade: 0.8 + Math.max(-0.2, y) * 0.22,
            },
            local,
          );
        }
        if (detail) {
          const dot = new THREE.TetrahedronGeometry(0.006, 0);
          s.solid(
            dot,
            local.clone().multiply(pose(v(0, 0.003, 0))),
            { center: () => 1 },
            0.5,
            spot.clone().applyMatrix4(matrix),
          );
          dot.dispose();
        }
      }
      break;
    }
    case 'rose': {
      // 内側ほど立って巻き、外側ほど開いて反る。
      const layers: [number, number, number, number, number, number][] = [
        // 枚数・長さ・幅・根もとの向き・先の向き・真ん中からの距離
        [3, 0.066, 0.03, 0.25, -0.55, 0.004],
        [4, 0.074, 0.038, 0.45, -0.28, 0.009],
        [5, 0.082, 0.046, 0.75, 0.05, 0.013],
        [6, 0.09, 0.052, 1.05, 0.55, 0.016],
        ...(detail
          ? ([[7, 0.094, 0.055, 1.3, 1.25, 0.018]] as [
              number,
              number,
              number,
              number,
              number,
              number,
            ][])
          : []),
      ];
      layers.forEach(([count, length, width, from, to, radius], layer) => {
        ring(
          count,
          {
            length,
            width,
            from,
            to: to + 0.25,
            curve: 0.7,
            radius,
            cup: 0.75,
            lift: 0.012 - layer * 0.003,
          },
          {
            length: length * 0.72,
            width: width * 0.55,
            from: 0.4,
            to: -0.45,
            curve: 0.6,
            radius: radius * 0.45,
            cup: 1,
          },
          {
            outline: broad,
            segments: seg(5, 4),
            offset: layer * 0.37,
            wild: 0.14,
            ruffle: 0.12,
            tone: [layer * 0.1, 0.42 + layer * 0.15],
          },
        );
      });
      for (let i = 0; i < 5; i++) {
        s.leaf(
          matrix
            .clone()
            .multiply(pose(v(0, 0, 0), [0, (i / 5) * TAU, 0]))
            .multiply(pose(v(0, 0, 0.01), [1.5, 0, 0])),
          {
            length: 0.055,
            width: 0.012,
            bend: 0.8,
            color: green.dark,
            tip: green.leafTip,
            segments: [3, 2],
          },
        );
      }
      break;
    }
    case 'moonflower': {
      const shut: PetalShape = {
        length: 0.15,
        width: 0.022,
        from: 0.42,
        to: -0.34,
        radius: 0.006,
        cup: 0.8,
      };
      ring(
        14,
        { length: 0.2, width: 0.014, from: 0.5, to: 2.15, curve: 1.2, radius: 0.012, cup: 0.2 },
        shut,
        { outline: pointed, segments: seg(6, 2), wild: 0.2, tone: [0, 0.35] },
      );
      ring(
        11,
        { length: 0.185, width: 0.033, from: 0.45, to: 1.5, curve: 0.9, radius: 0.012, cup: 0.4 },
        shut,
        { outline: pointed, segments: seg(6, 4), offset: 0.4, wild: 0.14 },
      );
      ring(
        9,
        { length: 0.16, width: 0.034, from: 0.35, to: 0.95, curve: 0.8, radius: 0.01, cup: 0.6 },
        shut,
        { outline: pointed, segments: seg(6, 4), offset: 0.1, wild: 0.12 },
      );
      // おしべ。
      const grain = new THREE.OctahedronGeometry(0.0055, 0);
      for (let i = 0; i < (detail ? 26 : 12); i++) {
        const a = random() * TAU;
        const r = 0.02 + random() * 0.03;
        s.solid(
          grain,
          matrix
            .clone()
            .multiply(pose(v(Math.cos(a) * r, 0.08 + random() * 0.03, Math.sin(a) * r))),
          { center: () => 1 },
          0.3,
          v(0, 0.05, 0).applyMatrix4(matrix),
        );
      }
      grain.dispose();
      break;
    }
  }
}

/** 株（茎・葉・花）を1つ作る。高さは、咲いたときの本当の大きさ（m）。 */
function plantShape(flower: FlowerId, detail: FloraDetail): THREE.BufferGeometry {
  const s = new Sculptor();
  const random = seeded(`plant:${flower}`);
  const height = flowers[flower].height;
  const leafAt = (
    at: THREE.Vector3,
    turn: number,
    lean: number,
    look: Parameters<Sculptor['leaf']>[1],
  ) => s.leaf(pose(at, [0, turn, 0]).multiply(pose(v(0, 0, 0), [lean, 0, 0])), look);
  const stemTo = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    bow: THREE.Vector3,
    thick: number,
    color = green.stem,
  ) => {
    const points = stalk(from, to, bow, detail ? 7 : 4);
    s.tube(points, thick, thick * 0.65, color, detail ? 6 : 4);
    return points;
  };
  switch (flower) {
    case 'wild': {
      const tops: [number, number, number][] = [
        [0, 1, 0.02],
        [0.09, 0.78, 0.05],
        [-0.085, 0.86, -0.02],
        [0.03, 0.62, 0.1],
      ];
      tops.forEach(([x, h, z], i) => {
        const top = v(x, height * h, z);
        stemTo(v(x * 0.15, 0, z * 0.15), top, v(x * 0.25, 0, 0), 0.0055);
        head(
          s,
          'wild',
          pose(top, [0.75 + (i % 2) * 0.15, x * 5, 0], i === 3 ? 0.82 : 1),
          detail,
          i,
        );
      });
      for (let i = 0; i < 11; i++) {
        leafAt(v(0, 0.01, 0), random() * TAU, 0.35 + random() * 0.55, {
          length: 0.14 + random() * 0.1,
          width: 0.014,
          bend: 0.9,
          color: green.leaf,
          tip: green.leafTip,
          segments: [4, 2],
        });
      }
      break;
    }
    case 'cosmos': {
      const tops: [number, number, number][] = [
        [0.02, 1, 0.02],
        [0.13, 0.82, 0.04],
        [-0.12, 0.88, 0],
        [-0.03, 0.66, 0.11],
      ];
      tops.forEach(([x, h, z], i) => {
        const top = v(x, height * h, z);
        const points = stemTo(v(x * 0.1, 0, z * 0.1), top, v(-x * 0.2, 0, 0), 0.006);
        head(
          s,
          'cosmos',
          pose(top, [0.8 + (i % 2) * 0.2, x * 4, 0], i === 3 ? 0.85 : 1),
          detail,
          i,
        );
        // 糸のように細い葉。
        for (const point of points.slice(1, -2)) {
          for (let k = 0; k < 4; k++) {
            leafAt(point, random() * TAU, 0.7 + random() * 0.5, {
              length: 0.09 + random() * 0.05,
              width: 0.0045,
              bend: 0.5,
              color: green.fresh,
              tip: green.freshTip,
              segments: [3, 2],
              outline: (t) => 1 - t * 0.8,
            });
          }
        }
      });
      break;
    }
    case 'tulip': {
      const top = v(0.01, height, 0.015);
      stemTo(v(0, 0, 0), top, v(0.012, 0, 0), 0.0105, green.fresh);
      head(s, 'tulip', pose(top, [0.12, 0, 0]), detail, 0);
      const outline = (t: number) => Math.sin(Math.PI * (0.18 + t * 0.8)) ** 0.8;
      [0.4, 2.5, 4.4].forEach((turn, i) => {
        leafAt(v(0, 0.005, 0), turn, 0.16 + i * 0.1, {
          length: 0.36 - i * 0.05,
          width: 0.036,
          bend: 0.75 + i * 0.2,
          fold: 0.9,
          color: green.blue,
          tip: green.blueTip,
          outline,
          segments: [7, 4],
        });
      });
      break;
    }
    case 'sunflower': {
      const top = v(0, height, 0.05);
      const points = stemTo(v(0, 0, 0), top, v(0.02, 0.1, -0.05), 0.019);
      // 少しうつむいて、前を向く。
      head(s, 'sunflower', pose(top.clone().add(v(0, 0.01, 0.025)), [1.22, 0, 0]), detail, 0);
      const heart = (t: number) =>
        t < 0.3
          ? Math.sin((t / 0.3) * Math.PI * 0.5)
          : Math.cos(((t - 0.3) / 0.7) * Math.PI * 0.5) ** 0.85;
      points.slice(1, -2).forEach((point, i) => {
        for (const side of [0, 1]) {
          leafAt(point, i * 1.3 + side * Math.PI + 0.7, 1.0, {
            length: 0.27 - i * 0.03,
            width: 0.085 - i * 0.007,
            bend: 0.9,
            fold: 0.25,
            color: green.leaf,
            tip: green.leafTip,
            outline: heart,
            segments: [6, 4],
          });
        }
      });
      break;
    }
    case 'hydrangea': {
      const tops: [number, number, number, number][] = [
        [0, 1, 0.02, 1],
        [0.2, 0.72, 0.07, 0.9],
        [-0.2, 0.76, 0.05, 0.93],
        [0.02, 0.56, 0.2, 0.8],
      ];
      const oval = (t: number) => Math.sin(Math.PI * t ** 0.75) ** 0.75;
      tops.forEach(([x, h, z, size], i) => {
        const top = v(x, height * h * 0.8, z);
        stemTo(v(x * 0.2, 0, z * 0.2), top, v(x * 0.2, 0, 0), 0.0095, green.dark);
        head(s, 'hydrangea', pose(top, [0.32 + z, x * 2, -x], size), detail, i);
        for (let k = 0; k < 6; k++) {
          leafAt(v(x * 0.85, height * h * (0.38 + (k % 3) * 0.13), z), (k / 6) * TAU + i, 1.05, {
            length: 0.17,
            width: 0.055,
            bend: 0.75,
            fold: 0.3,
            color: green.dark,
            tip: green.darkTip,
            outline: oval,
            segments: [5, 4],
          });
        }
      });
      break;
    }
    case 'rose': {
      const tops: [number, number, number, number][] = [
        [0, 1, 0.03, 1.05],
        [0.15, 0.76, 0.06, 0.95],
        [-0.14, 0.82, 0.03, 1],
        [0.03, 0.56, 0.15, 0.85],
      ];
      const oval = (t: number) => Math.sin(Math.PI * t ** 0.8) ** 0.8;
      tops.forEach(([x, h, z, size], i) => {
        const top = v(x, height * h * 0.9, z);
        const points = stemTo(v(x * 0.15, 0, z * 0.15), top, v(x * 0.3, 0, 0), 0.0085, green.dark);
        head(s, 'rose', pose(top, [0.55 + z, x * 3.4, 0], size), detail, i);
        // 3枚ずつの葉。
        points.slice(2, -1).forEach((point, k) => {
          const turn = k * 2.4 + i;
          for (const [offset, length] of [
            [0, 0.09],
            [0.75, 0.07],
            [-0.75, 0.07],
          ] as const) {
            leafAt(point, turn + offset, 1.0, {
              length,
              width: 0.027,
              bend: 0.7,
              fold: 0.4,
              color: green.dark,
              tip: green.darkTip,
              outline: oval,
              segments: [4, 2],
            });
          }
        });
      });
      break;
    }
    case 'moonflower': {
      const tops: [number, number, number, number][] = [
        [0.1, 1, 0.1, 1],
        [-0.13, 0.76, 0.12, 0.88],
      ];
      // 平たく長い葉（くじゃくサボテンの仲間）。
      for (let i = 0; i < 9; i++) {
        leafAt(v(0, 0, 0), (i / 9) * TAU + 0.2, 0.2 + (i % 3) * 0.2, {
          length: 0.42 - (i % 3) * 0.06,
          width: 0.034,
          bend: 0.95,
          fold: 0.15,
          color: green.dark,
          tip: green.leafTip,
          outline: (t) => (1 - t ** 5) * (0.75 + 0.25 * Math.abs(Math.sin(t * 13))),
          segments: [detail ? 12 : 6, 2],
        });
      }
      tops.forEach(([x, h, z, size], i) => {
        const top = v(x, height * h, z);
        stemTo(v(0, 0.05, 0), top, v(x * 0.5, 0.1, 0.03), 0.009, green.fresh);
        head(s, 'moonflower', pose(top, [0.85, x * 3, 0], size), detail, i);
      });
      break;
    }
  }
  return s.build();
}

/** 花びんにさす1本：花と、短い茎と葉。原点は花びんの口。 */
const cutScale: Record<FlowerId, number> = {
  wild: 0.95,
  cosmos: 0.8,
  tulip: 0.72,
  sunflower: 0.5,
  hydrangea: 0.55,
  rose: 0.9,
  moonflower: 0.5,
};

function cutShape(flower: FlowerId, detail: FloraDetail): THREE.BufferGeometry {
  const s = new Sculptor();
  const top = v(0, 0.17, 0);
  s.tube([v(0, -0.06, 0), v(0, 0.06, 0), top], 0.006, 0.005, green.stem, 5);
  head(s, flower, pose(top, [0, 0, 0], cutScale[flower]), detail, 0);
  for (let i = 0; i < 2; i++) {
    s.leaf(pose(v(0, 0.05, 0), [0, i * 2.7 + 0.5, 0]).multiply(pose(v(0, 0, 0), [0.8, 0, 0])), {
      length: 0.11,
      width: 0.02,
      bend: 0.8,
      color: green.leaf,
      tip: green.leafTip,
    });
  }
  return s.build();
}

function sproutShape(): THREE.BufferGeometry {
  const s = new Sculptor();
  s.tube([v(0, 0, 0), v(0.004, 0.05, 0), v(0, 0.1, 0.005)], 0.006, 0.0045, green.fresh, 5);
  const oval = (t: number) => Math.sin(Math.PI * t ** 0.85) ** 0.65;
  for (const [turn, y, length] of [
    [0.3, 0.1, 0.095],
    [3.45, 0.1, 0.09],
    [1.9, 0.055, 0.06],
    [5, 0.05, 0.055],
  ] as const) {
    s.leaf(pose(v(0, y, 0), [0, turn, 0]).multiply(pose(v(0, 0, 0), [0.75, 0, 0])), {
      length,
      width: length * 0.3,
      bend: 0.9,
      color: green.fresh,
      tip: green.freshTip,
      outline: oval,
      segments: [5, 4],
    });
  }
  return s.build();
}

/** 芝の、ひとかたまり。色は1本ずつの値から（根もと・先）。 */
function tuftShape(): THREE.BufferGeometry {
  const s = new Sculptor();
  const random = seeded('tuft');
  for (let i = 0; i < 7; i++) {
    const length = 0.07 + random() * 0.07;
    const lean = 0.15 + random() * 0.5;
    const shape: PetalShape = {
      length,
      width: 0.0065,
      from: lean,
      to: lean + 0.5,
      radius: random() * 0.03,
    };
    s.petal({
      open: shape,
      closed: shape,
      angle: random() * TAU,
      outline: (t) => 1 - t * 0.92,
      segments: [2, 1],
    });
  }
  return s.build();
}

/** 誕生日の人の花壇に、その日だけ咲く、虹色の大きな花。 */
function birthdayShape(detail: FloraDetail): THREE.BufferGeometry {
  const s = new Sculptor();
  const top = v(0, 0.98, 0.06);
  s.tube(stalk(v(0, 0, 0), top, v(0.05, 0.08, -0.04), 8), 0.016, 0.01, green.fresh, 6);
  for (const [turn, y] of [
    [0.8, 0.22],
    [2.9, 0.34],
    [4.9, 0.46],
  ] as const) {
    s.leaf(pose(v(0, y, 0), [0, turn, 0]).multiply(pose(v(0, 0, 0), [0.8, 0, 0])), {
      length: 0.26,
      width: 0.05,
      bend: 1,
      color: green.fresh,
      tip: green.freshTip,
      segments: [6, 4],
    });
  }
  const matrix = pose(top, [0.95, 0, 0]);
  const layers: [number, number, number, number, number][] = [
    [14, 0.25, 0.045, 1.2, 1.75],
    [12, 0.19, 0.042, 0.9, 1.35],
    [9, 0.13, 0.034, 0.55, 0.85],
  ];
  layers.forEach(([count, length, width, from, to], layer) => {
    for (let i = 0; i < count; i++) {
      const shape: PetalShape = { length, width, from, to, radius: 0.02, cup: 0.45 };
      s.petal(
        {
          open: shape,
          closed: { ...shape, from: 0.3, to: -0.2 },
          angle: ((i + layer * 0.5) / count) * TAU,
          outline: rounded,
          segments: detail ? [7, 4] : [4, 2],
          color: new THREE.Color().setHSL(
            (i / count + layer * 0.08) % 1,
            0.88,
            0.62 + layer * 0.06,
          ),
        },
        matrix,
      );
    }
  });
  const gold = new THREE.IcosahedronGeometry(0.036, 1);
  s.solid(gold, matrix.clone().multiply(pose(v(0, 0.02, 0))), { center: (y) => 0.9 + y * 4 });
  gold.dispose();
  return s.build();
}

/** 種をまいたところの、小さな土の山。 */
function moundShape(): THREE.BufferGeometry {
  const s = new Sculptor();
  const shape = new THREE.IcosahedronGeometry(1, 2);
  s.solid(shape, pose(v(0, 0, 0), [0, 0, 0], v(0.075, 0.034, 0.066)), {
    color: new THREE.Color('#6b442c'),
  });
  shape.dispose();
  return s.build();
}

/** 形を1度だけ作って、使い回す入れ物。 */
export class FloraShapes {
  private readonly made = new Map<FloraKey, THREE.BufferGeometry>();
  /** thrifty：三角形の多い花（あじさい・コスモス）だけ、粗い形にする（スマホ）。 */
  constructor(
    private readonly detail: FloraDetail,
    private readonly thrifty = false,
  ) {}
  get(key: FloraKey): THREE.BufferGeometry {
    const known = this.made.get(key);
    if (known) return known;
    const shape = this.make(key);
    this.made.set(key, shape);
    return shape;
  }
  private make(key: FloraKey): THREE.BufferGeometry {
    if (key === 'sprout') return sproutShape();
    if (key === 'tuft') return tuftShape();
    if (key === 'mound') return moundShape();
    if (key === 'birthday') return birthdayShape(this.detail);
    const [flower, part] = key.split(':') as [FlowerId, 'plant' | 'cut'];
    const detail =
      this.thrifty && (flower === 'hydrangea' || flower === 'cosmos') ? 0 : this.detail;
    return part === 'plant' ? plantShape(flower, detail) : cutShape(flower, detail);
  }
  dispose(): void {
    for (const shape of this.made.values()) shape.dispose();
    this.made.clear();
  }
}

/* 植え方 -------------------------------------------------------------------- */

/** 1本（1株）。 */
export interface FloraInstance {
  key: FloraKey;
  /** どの花壇のものか（花束や芝は null）。 */
  bed: string | null;
  /** 画面の外なら描かない、ひとまとまり（花壇か、芝の1区画）。 */
  area: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  scale: number;
  base: THREE.Color;
  tip: THREE.Color;
  center: THREE.Color;
  phase: number;
  droop: number;
  open: number;
  glow: number;
}

/** 花壇の中の、株の並び（真ん中が原点、m）。 */
const spots: Record<FlowerId, readonly (readonly [number, number])[]> = {
  wild: [
    [-0.66, -0.24],
    [-0.24, -0.27],
    [0.2, -0.24],
    [0.62, -0.26],
    [-0.46, 0.02],
    [0, 0.04],
    [0.44, 0.02],
    [-0.66, 0.27],
    [-0.22, 0.29],
    [0.24, 0.28],
    [0.67, 0.26],
  ],
  tulip: [
    [-0.7, -0.25],
    [-0.42, -0.28],
    [-0.12, -0.24],
    [0.18, -0.28],
    [0.46, -0.24],
    [0.72, -0.27],
    [-0.57, 0.01],
    [-0.27, 0.03],
    [0.03, 0],
    [0.32, 0.03],
    [0.6, 0.01],
    [-0.7, 0.28],
    [-0.4, 0.28],
    [-0.1, 0.27],
    [0.2, 0.29],
    [0.48, 0.27],
    [0.73, 0.29],
  ],
  cosmos: [
    [-0.62, -0.22],
    [-0.2, -0.26],
    [0.24, -0.23],
    [0.64, -0.24],
    [-0.42, 0.08],
    [0.02, 0.1],
    [0.44, 0.08],
    [-0.66, 0.27],
    [0.68, 0.28],
  ],
  sunflower: [
    [-0.62, -0.18],
    [-0.2, -0.24],
    [0.24, -0.2],
    [0.64, -0.2],
    [-0.4, 0.18],
    [0.04, 0.2],
    [0.46, 0.18],
  ],
  hydrangea: [
    [-0.55, -0.12],
    [0.02, -0.18],
    [0.56, -0.12],
    [-0.28, 0.2],
    [0.3, 0.2],
  ],
  rose: [
    [-0.6, -0.2],
    [-0.14, -0.24],
    [0.32, -0.2],
    [0.68, -0.18],
    [-0.38, 0.16],
    [0.08, 0.18],
    [0.52, 0.18],
  ],
  moonflower: [
    [-0.55, -0.12],
    [0, -0.18],
    [0.55, -0.12],
    [-0.28, 0.2],
    [0.29, 0.2],
  ],
};

const WHITE = new THREE.Color('#ffffff');
const BUD_BASE = new THREE.Color('#6aa34c');
const BUD_TIP = new THREE.Color('#cfe3a4');

/** 色を、1本ずつほんの少し変える。 */
function vary(color: THREE.Color, random: () => number): THREE.Color {
  return color.clone().offsetHSL((random() - 0.5) * 0.02, 0, (random() - 0.5) * 0.05);
}

export interface GardenHour {
  hour: number;
  /** 夕方から夜。 */
  evening: boolean;
}

/** 花の開き具合。チューリップは夜に閉じ、月下美人は夜に開く。 */
export function openness(flower: FlowerId, evening: boolean): number {
  if (flower === 'moonflower') return evening ? 1 : 0.2;
  if (flower === 'tulip') return evening ? 0.12 : 0.85;
  if (flower === 'cosmos' || flower === 'wild') return evening ? 0.8 : 1;
  return 1;
}

/** 1つの花壇の花。 */
export function plantBed(entry: PlacedBed, now: GardenHour): FloraInstance[] {
  const { bed, x, z } = entry;
  const plant = bed.plant;
  if (!plant) return [];
  const { growth, flower } = plant;
  const random = seeded(`${bed.personId}:${flower}`);
  const colors = varietyOf(flower, plant.variety);
  const seen = {
    base: new THREE.Color(colors?.base ?? '#dfe8c0'),
    tip: new THREE.Color(colors?.tip ?? '#f4f6df'),
    center: new THREE.Color(colors?.center ?? '#d8c77a'),
  };
  return spots[flower].map(([px, pz]) => {
    const phase = random() * 100;
    const size = 0.88 + random() * 0.24;
    const jitterX = (random() - 0.5) * 0.08;
    const jitterZ = (random() - 0.5) * 0.07;
    const turn = (random() - 0.5) * 0.9;
    const stage = growth.stage;
    const total = Math.max(1, growth.wateredDays + growth.daysLeft);
    const grown = growth.wateredDays / total;
    // つぼみのあいだも、水をやるたびに少しずつ背がのびる。
    const scale =
      stage === 'bloom'
        ? size
        : stage === 'bud'
          ? size * (0.62 + grown * 0.26)
          : size * (0.9 + grown * 0.9);
    // つぼみは緑。前に咲いたことがあれば、先にその色がのぞく。
    const bud = stage === 'bud';
    const base = bud
      ? BUD_BASE.clone().lerp(seen.base, colors ? 0.25 : 0)
      : vary(seen.base, random);
    const tip = bud ? BUD_TIP.clone().lerp(seen.tip, colors ? 0.75 : 0.15) : vary(seen.tip, random);
    return {
      key: stage === 'seed' ? 'mound' : stage === 'sprout' ? 'sprout' : `${flower}:plant`,
      bed: bed.personId,
      area: bed.personId,
      x: x + px + jitterX,
      y: SOIL_TOP + 0.012,
      z: z + pz + jitterZ,
      // ひまわりは、朝は東（右）、夕方は西（左）と、日を追って向きを変える。
      yaw:
        flower === 'sunflower' && stage !== 'seed'
          ? THREE.MathUtils.clamp((12.5 - now.hour) / 6, -1, 1) * 0.85 + turn * 0.12
          : turn,
      pitch: (random() - 0.5) * 0.08,
      roll: (random() - 0.5) * 0.1,
      scale,
      base,
      tip,
      center: seen.center,
      phase,
      droop: growth.sleeping && stage !== 'seed' ? 0.85 + random() * 0.15 : 0,
      open: stage === 'bloom' ? openness(flower, now.evening) * (0.94 + random() * 0.06) : 0,
      glow:
        flower === 'moonflower' && stage === 'bloom' && now.evening && !growth.sleeping
          ? 1
          : plant.variety && colors?.rarity === 'dream' && stage === 'bloom' && now.evening
            ? 0.45
            : 0,
    } satisfies FloraInstance;
  });
}

/** 誕生日の花（花壇の真ん中、いちばん前）。 */
export function birthdayBloom(entry: PlacedBed): FloraInstance {
  return {
    key: 'birthday',
    bed: null,
    area: `birthday:${entry.bed.personId}`,
    x: entry.x + 0.05,
    y: SOIL_TOP,
    z: entry.z + 0.12,
    yaw: 0,
    pitch: 0,
    roll: 0,
    scale: 1,
    base: WHITE,
    tip: WHITE,
    center: new THREE.Color('#ffd24a'),
    phase: 3,
    droop: 0,
    open: 1,
    glow: 0.35,
  };
}

/** 花束を飾る花びんの場所（花壇の右わき、手前から）。 */
export function vaseSpots(entry: PlacedBed): { x: number; z: number }[] {
  const x = entry.x + BED_W / 2 + 0.3;
  return entry.bed.bouquets.map((_, index) => ({
    x,
    z: entry.z + BED_D / 2 - 0.16 - index * 0.42,
  }));
}

/** 花びんの口の高さ。 */
export const VASE_TOP = 0.47;

/** 花束1つ分の花（真ん中の1本を、まわりが囲む）。 */
export function arrange(
  stems: readonly Stem[],
  at: { x: number; y: number; z: number },
  area: string,
): FloraInstance[] {
  return stems.flatMap((stem, index) => {
    const colors = varietyOf(stem.flower, stem.variety);
    if (!colors) return [];
    const around = index === 0 ? 0 : ((index - 1) / Math.max(1, stems.length - 1)) * TAU + 0.5;
    const lean = index === 0 ? 0.12 : 0.62;
    return [
      {
        key: `${stem.flower}:cut` as const,
        bed: null,
        area,
        x: at.x + Math.sin(around) * (index === 0 ? 0 : 0.02),
        y: at.y + (index === 0 ? 0.03 : 0),
        z: at.z + Math.cos(around) * (index === 0 ? 0 : 0.02),
        yaw: around,
        pitch: lean,
        roll: 0,
        scale: 0.95,
        base: new THREE.Color(colors.base),
        tip: new THREE.Color(colors.tip),
        center: new THREE.Color(colors.center),
        phase: index * 1.7,
        droop: 0,
        open: 1,
        glow: 0,
      } satisfies FloraInstance,
    ];
  });
}

/** 花壇のまわりの芝。色は季節の色（先は明るく）。 */
export function lawnTufts(
  beds: readonly { x: number; z: number }[],
  area: { id: string; x: number; width: number; from: number; to: number },
  count: number,
  colors: { base: string; tip: string },
): FloraInstance[] {
  const random = seeded(`lawn:${Math.round(area.x)}`);
  const out: FloraInstance[] = [];
  const base = new THREE.Color(colors.base);
  const tip = new THREE.Color(colors.tip);
  for (let i = 0; i < count; i++) {
    const x = area.x + (random() - 0.5) * area.width;
    const z = area.from + random() * (area.to - area.from);
    const inside = beds.some(
      (bed) => Math.abs(x - bed.x) < BED_W / 2 + 0.03 && Math.abs(z - bed.z) < BED_D / 2 + 0.03,
    );
    if (inside) continue;
    out.push({
      key: 'tuft',
      bed: null,
      area: area.id,
      x,
      y: 0,
      z,
      yaw: random() * TAU,
      pitch: 0,
      roll: 0,
      scale: 0.6 + random() * 0.8,
      base: vary(base, random),
      tip: vary(tip, random).lerp(WHITE, random() * 0.08),
      center: base,
      phase: random() * 100,
      droop: 0,
      open: 1,
      glow: 0,
    });
  }
  return out;
}
