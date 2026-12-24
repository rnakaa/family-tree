import * as THREE from 'three';

/**
 * 花の形を、三角形から作る道具（#45）。花びら・葉・茎を1つの形にまとめ、1種類の花を1回で描く。
 * 開いた形と閉じた形を同じ点の並びで持ち、シェーダーがそのあいだを動かす（花が開く・夜に閉じる）。
 *
 * 点ごとに持つもの
 * - position / normal：開いた形
 * - aClosed：閉じた形の位置
 * - color：茎や葉の色。花びらと芯では、明るさ（かげ・すじ）
 * - aPaint：x は塗り方（0＝color のまま、1＝花びら、2＝芯）、y は花びらの根もと0〜先1
 */

export type Vec3 = [number, number, number];

export interface PetalShape {
  /** 長さと、いちばん広いところの幅の半分。 */
  length: number;
  width: number;
  /** 根もとと先の向き。0＝まっすぐ上、π/2＝外へ水平。 */
  from: number;
  to: number;
  /** 曲がり方（1＝一定、大きいほど先で曲がる）。 */
  curve?: number;
  /** 左右のふちが内側へ起き上がる量（幅に対して）。 */
  cup?: number;
  /** 花の真ん中からの距離と高さ。 */
  radius?: number;
  lift?: number;
}

export interface PetalOptions {
  open: PetalShape;
  closed: PetalShape;
  /** 花の真ん中のまわりの角度。 */
  angle: number;
  /** 幅の形：t（0〜1）→ 0〜1。 */
  outline: (t: number) => number;
  /** 先のぎざぎざ（コスモス）。0〜1 の長さに対する割合。 */
  notch?: number;
  /** ふちの波。 */
  ruffle?: number;
  /** 縦と横の分け方。 */
  segments: readonly [number, number];
  /** 明るさ（1本ずつ少し変える）。 */
  shade?: number;
  /** 塗りの、先の濃さ（0〜1）。 */
  tone?: readonly [number, number];
  /** この花びらだけの色（誕生日の花）。ふつうは、1本ずつの色で塗る。 */
  color?: THREE.Color;
}

const IDENTITY = new THREE.Matrix4();

export class Sculptor {
  private readonly position: number[] = [];
  private readonly closed: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly paint: number[] = [];
  private readonly index: number[] = [];
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();

  private vertex(
    point: THREE.Vector3,
    shut: THREE.Vector3,
    normal: THREE.Vector3,
    color: Vec3,
    paint: [number, number],
  ): number {
    this.position.push(point.x, point.y, point.z);
    this.closed.push(shut.x, shut.y, shut.z);
    this.normal.push(normal.x, normal.y, normal.z);
    this.color.push(...color);
    this.paint.push(...paint);
    return this.position.length / 3 - 1;
  }

  /** 縦×横の点を面にする。points は [縦][横]。 */
  private sheet(
    rows: number,
    columns: number,
    at: (row: number, column: number) => { open: THREE.Vector3; shut: THREE.Vector3 },
    look: (row: number, column: number) => { color: Vec3; paint: [number, number] },
    matrix: THREE.Matrix4,
  ): void {
    const open: THREE.Vector3[] = [];
    const shut: THREE.Vector3[] = [];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const point = at(row, column);
        open.push(point.open.applyMatrix4(matrix));
        shut.push(point.shut.applyMatrix4(matrix));
      }
    }
    const id = (row: number, column: number) => row * (columns + 1) + column;
    const start = this.position.length / 3;
    const du = new THREE.Vector3();
    const dv = new THREE.Vector3();
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        dv.copy(open[id(Math.min(rows, row + 1), column)]!).sub(
          open[id(Math.max(0, row - 1), column)]!,
        );
        du.copy(open[id(row, Math.min(columns, column + 1))]!).sub(
          open[id(row, Math.max(0, column - 1))]!,
        );
        this.n.crossVectors(dv, du);
        if (this.n.lengthSq() < 1e-14) this.n.set(0, 1, 0);
        this.n.normalize();
        const { color, paint } = look(row, column);
        this.vertex(open[id(row, column)]!, shut[id(row, column)]!, this.n, color, paint);
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = start + id(row, column);
        const b = start + id(row, column + 1);
        const c = start + id(row + 1, column);
        const d = start + id(row + 1, column + 1);
        this.index.push(a, c, b, b, c, d);
      }
    }
  }

  /** 花びら。matrix は花の真ん中（+y が花の向く方）。 */
  petal(options: PetalOptions, matrix: THREE.Matrix4 = IDENTITY): void {
    const [rows, columns] = options.segments;
    const shade = options.shade ?? 1;
    const [toneFrom, toneTo] = options.tone ?? [0, 1];
    const spine = (shape: PetalShape) => {
      const steps = 24;
      const points: { r: number; y: number; angle: number }[] = [];
      let r = shape.radius ?? 0;
      let y = shape.lift ?? 0;
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const angle = shape.from + (shape.to - shape.from) * t ** (shape.curve ?? 1);
        points.push({ r, y, angle });
        r += (Math.sin(angle) * shape.length) / steps;
        y += (Math.cos(angle) * shape.length) / steps;
      }
      return points;
    };
    const spines = { open: spine(options.open), closed: spine(options.closed) };
    const cos = Math.cos(options.angle);
    const sin = Math.sin(options.angle);
    const place = (shape: PetalShape, line: ReturnType<typeof spine>, t: number, s: number) => {
      const along = Math.min(
        1,
        t * (1 - (options.notch ?? 0) * Math.cos(s * Math.PI * 3) ** 2 * t),
      );
      const index = along * (line.length - 1);
      const low = line[Math.floor(index)]!;
      const high = line[Math.min(line.length - 1, Math.floor(index) + 1)]!;
      const mix = index - Math.floor(index);
      const angle = low.angle + (high.angle - low.angle) * mix;
      const half = shape.width * options.outline(t);
      // ふちほど、花の内側へ起こす。
      const raise =
        half * (shape.cup ?? 0) * s * s +
        (options.ruffle ?? 0) * half * t * Math.sin(s * 5 + options.angle * 3) * Math.abs(s);
      const r = low.r + (high.r - low.r) * mix - Math.cos(angle) * raise;
      const y = low.y + (high.y - low.y) * mix + Math.sin(angle) * raise;
      const x = half * s;
      return new THREE.Vector3(r * sin + x * cos, y, r * cos - x * sin);
    };
    this.sheet(
      rows,
      columns,
      (row, column) => {
        const t = row / rows;
        const s = columns === 0 ? 0 : (column / columns) * 2 - 1;
        return {
          open: place(options.open, spines.open, t, s),
          shut: place(options.closed, spines.closed, t, s),
        };
      },
      (row, column) => {
        const t = row / rows;
        const s = (column / columns) * 2 - 1;
        // 根もとは花の奥なので暗く、真ん中のすじは少し濃く。
        const light = shade * (0.72 + 0.28 * Math.min(1, t * 1.8)) * (0.94 + 0.06 * Math.abs(s));
        const own = options.color;
        return {
          color: own ? [own.r * light, own.g * light, own.b * light] : [light, light, light],
          paint: [1, toneFrom + (toneTo - toneFrom) * t],
        };
      },
      matrix,
    );
  }

  /** 葉（根もとが原点、+y へのび、+z が表）。 */
  leaf(
    matrix: THREE.Matrix4,
    options: {
      length: number;
      width: number;
      bend: number;
      fold?: number;
      color: THREE.Color;
      tip?: THREE.Color;
      outline?: (t: number) => number;
      segments?: readonly [number, number];
    },
  ): void {
    const [rows, columns] = options.segments ?? [4, 2];
    const outline = options.outline ?? ((t) => Math.sin(Math.PI * t ** 0.8) ** 0.9);
    const tip = options.tip ?? options.color;
    this.sheet(
      rows,
      columns,
      (row, column) => {
        const t = row / rows;
        const s = (column / columns) * 2 - 1;
        const half = options.width * outline(t);
        const angle = options.bend * t;
        const reach = options.bend === 0 ? t : Math.sin(angle) / options.bend;
        const drop = options.bend === 0 ? 0 : (1 - Math.cos(angle)) / options.bend;
        const point = new THREE.Vector3(
          half * s,
          reach * options.length,
          drop * options.length + Math.abs(s) * half * (options.fold ?? 0.35),
        );
        return { open: point, shut: point.clone() };
      },
      (row, column) => {
        const t = row / rows;
        const s = Math.abs((column / columns) * 2 - 1);
        const light = 0.8 + 0.2 * t + (s < 0.1 ? 0.12 : 0);
        const mix = (a: number, b: number) => (a + (b - a) * t) * light;
        return {
          color: [
            mix(options.color.r, tip.r),
            mix(options.color.g, tip.g),
            mix(options.color.b, tip.b),
          ],
          paint: [0, 0],
        };
      },
      matrix,
    );
  }

  /** 点をつなぐ管（茎）。 */
  tube(points: readonly THREE.Vector3[], from: number, to: number, color: THREE.Color, sides = 5) {
    const frames = points.map((point, index) => {
      const next = points[Math.min(points.length - 1, index + 1)]!;
      const before = points[Math.max(0, index - 1)]!;
      const forward = next.clone().sub(before).normalize();
      const side = new THREE.Vector3(1, 0, 0).addScaledVector(forward, -forward.x).normalize();
      return { point, side, up: forward.clone().cross(side) };
    });
    const rows = points.length - 1;
    this.sheet(
      rows,
      sides,
      (row, column) => {
        const frame = frames[row]!;
        const radius = from + (to - from) * (row / rows);
        const angle = -(column / sides) * Math.PI * 2;
        const point = frame.point
          .clone()
          .addScaledVector(frame.side, Math.cos(angle) * radius)
          .addScaledVector(frame.up, Math.sin(angle) * radius);
        return { open: point, shut: point.clone() };
      },
      (row) => {
        const light = 0.72 + 0.28 * (row / rows);
        return { color: [color.r * light, color.g * light, color.b * light], paint: [0, 0] };
      },
      IDENTITY,
    );
  }

  /** できあいの形を足す（芯・つぶ）。paint を渡さなければ、その色のまま。 */
  solid(
    geometry: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    look: { color: THREE.Color } | { center: (y: number, index: number) => number; tone?: number },
    shutScale = 1,
    pivot: THREE.Vector3 = new THREE.Vector3(),
  ): void {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
    this.normalMatrix.getNormalMatrix(matrix);
    const start = this.position.length / 3;
    for (let i = 0; i < position.count; i++) {
      this.v.fromBufferAttribute(position, i);
      const y = this.v.y;
      const point = this.v.applyMatrix4(matrix).clone();
      const shut = point.clone().sub(pivot).multiplyScalar(shutScale).add(pivot);
      this.n.fromBufferAttribute(normal, i).applyMatrix3(this.normalMatrix).normalize();
      if ('color' in look) {
        this.vertex(point, shut, this.n, [look.color.r, look.color.g, look.color.b], [0, 0]);
      } else {
        const light = look.center(y, i);
        this.vertex(point, shut, this.n, [light, light, light], [2, look.tone ?? 0]);
      }
    }
    const index = geometry.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.index.push(start + index.getX(i));
    else for (let i = 0; i < position.count; i++) this.index.push(start + i);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const set = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    set('position', this.position, 3);
    set('aClosed', this.closed, 3);
    set('normal', this.normal, 3);
    set('color', this.color, 3);
    set('aPaint', this.paint, 2);
    geometry.setIndex(this.index);
    return geometry;
  }
}
