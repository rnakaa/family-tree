import * as THREE from 'three';

export const HEAD_RADIUS = 0.38;

/** 顔の絵を貼る範囲（頭の前側。あごまで入るよう少し下へ広い）。 */
export const FACE_SPAN = { phi: 1.5, thetaStart: Math.PI / 2 - 0.62, theta: 1.55 };

interface HeadShape {
  sx: number;
  sy: number;
  sz: number;
  /** 角ばり（0で球、大きいほど四角い）。 */
  square: number;
  /** あごの細さ。 */
  jaw: number;
  /** ほっぺのふくらみ。 */
  cheek: number;
  /** 頭のてっぺんの細さ（たまご形）。 */
  top: number;
}

const shape = (
  sx: number,
  sy: number,
  sz: number,
  square = 0,
  jaw = 0,
  cheek = 0,
  top = 0,
): HeadShape => ({ sx, sy, sz, square, jaw, cheek, top });

/** 12種類の輪郭。 */
export const headShapes: HeadShape[] = [
  shape(1, 1, 1),
  shape(0.95, 1.07, 0.98, 0, 0.12),
  shape(1.1, 0.95, 1, 0, 0, 0.05),
  shape(0.92, 1.12, 0.96, 0, 0.18),
  shape(1.02, 0.98, 1, 0.35),
  shape(1, 1.02, 1, 0, 0.38, 0.04),
  shape(1.08, 0.97, 1.04, 0, -0.1, 0.1),
  shape(0.98, 1.05, 1, 0, 0.05, 0, 0.16),
  shape(1.03, 1, 1, 0.2, 0.05, 0.05),
  shape(1, 1, 1, 0, 0.26),
  shape(1.05, 0.95, 1.02, 0, 0, 0.14),
  shape(0.9, 1.1, 0.95, 0, 0.3),
];

const scratch = new THREE.Vector3();

/** 球の上の1点を、輪郭の形に動かす。 */
export function deformPoint(point: THREE.Vector3, radius: number, s: HeadShape): THREE.Vector3 {
  const n = scratch.copy(point).normalize();
  let length = 1;
  if (s.square > 0) {
    const p = 2 + s.square * 8;
    const cube = 1 / (Math.abs(n.x) ** p + Math.abs(n.y) ** p + Math.abs(n.z) ** p) ** (1 / p);
    length = 1 + (cube - 1) * 0.9;
  }
  const lower = Math.max(0, -n.y);
  const taper = 1 - s.jaw * lower ** 1.4 * 0.45;
  const cheek = 1 + s.cheek * Math.exp(-(((n.y + 0.3) / 0.5) ** 2));
  const upper = Math.max(0, n.y);
  const narrowTop = 1 - s.top * upper ** 2;
  return point.set(
    n.x * length * taper * cheek * narrowTop * s.sx * radius,
    n.y * length * s.sy * radius,
    n.z * length * taper * (0.5 + cheek * 0.5) * narrowTop * s.sz * radius,
  );
}

function deformed(
  geometry: THREE.BufferGeometry,
  radius: number,
  s: HeadShape,
): THREE.BufferGeometry {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    deformPoint(point, radius, s);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const cache = new Map<number, { head: THREE.BufferGeometry; face: THREE.BufferGeometry }>();

/** 輪郭ごとの頭と、顔の絵を貼る面（頭よりほんの少し外側）。 */
export function headGeometry(index: number): {
  head: THREE.BufferGeometry;
  face: THREE.BufferGeometry;
} {
  const cached = cache.get(index);
  if (cached) return cached;
  const s = headShapes[index] ?? headShapes[0]!;
  const head = deformed(new THREE.SphereGeometry(1, 40, 30), HEAD_RADIUS, s);
  const face = deformed(
    new THREE.SphereGeometry(
      1,
      36,
      32,
      Math.PI / 2 - FACE_SPAN.phi / 2,
      FACE_SPAN.phi,
      FACE_SPAN.thetaStart,
      FACE_SPAN.theta,
    ),
    HEAD_RADIUS + 0.004,
    s,
  );
  const entry = { head, face };
  cache.set(index, entry);
  return entry;
}

/** 髪を輪郭に合わせて大きさだけそろえる。 */
export function headScale(index: number): [number, number, number] {
  const s = headShapes[index] ?? headShapes[0]!;
  return [s.sx * (1 + s.cheek * 0.3), s.sy, s.sz];
}
