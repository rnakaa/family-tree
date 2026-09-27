import { type FlowerSpec, flowers, type GardenBed } from '@family-tree/plaza';
import * as THREE from 'three';

/**
 * 花壇の花を、部品（茎・葉・花びら…）ごとの InstancedMesh の中身に組み立てる（#45）。
 * 花壇が何十もあっても描く回数が増えないよう、同じ部品はまとめて1回で描く。
 * 1本ずつの揺れは、毎フレーム「根もと × 揺れ × 部品の形」をかけて作る。
 */

export type PartKind = 'stem' | 'leaf' | 'petal' | 'center' | 'glow' | 'mound';
export const partKinds: readonly PartKind[] = ['stem', 'leaf', 'petal', 'center', 'glow', 'mound'];

export interface Plant {
  /** 根もと（土の上）。 */
  x: number;
  y: number;
  z: number;
  phase: number;
  /** 揺れの大きさ。 */
  sway: number;
  /** しおれている（前にかたむく）。 */
  sleeping: boolean;
  /** どの花壇の花か（起きる・育つときの動き）。 */
  bed: string;
}

export interface Part {
  kind: PartKind;
  plant: number;
  /** 根もとから見た形。 */
  local: THREE.Matrix4;
  color: THREE.Color;
}

export interface PlantBuild {
  plants: Plant[];
  parts: Record<PartKind, Part[]>;
}

/** 花壇の大きさ（m）。枠の外まで。 */
export const BED_W = 1.9;
export const BED_D = 1.15;
/** 土の高さ（花の根もと）。 */
export const SOIL_TOP = 0.2;

const STEM = new THREE.Color('#4f9a45');
const LEAF = new THREE.Color('#62b04f');
const SPROUT = new THREE.Color('#7fcf5c');
const MOUND = new THREE.Color('#6a4630');
const WILTED = new THREE.Color('#a59a78');

/** その花壇の人から決まる乱数（どの画面でも同じ並びになる）。 */
export function seeded(key: string): () => number {
  let hash = 2166136261;
  for (const char of key) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tmp = {
  a: new THREE.Matrix4(),
  b: new THREE.Matrix4(),
  q: new THREE.Quaternion(),
  e: new THREE.Euler(),
  v: new THREE.Vector3(),
  s: new THREE.Vector3(),
};

/** 平行移動・回転（XYZ の順）・大きさから行列を作る。 */
function compose(
  position: [number, number, number],
  rotation: [number, number, number],
  scale: [number, number, number],
): THREE.Matrix4 {
  tmp.e.set(rotation[0], rotation[1], rotation[2]);
  tmp.q.setFromEuler(tmp.e);
  return new THREE.Matrix4().compose(tmp.v.set(...position), tmp.q, tmp.s.set(...scale));
}

function mul(...matrices: THREE.Matrix4[]): THREE.Matrix4 {
  const out = new THREE.Matrix4();
  for (const matrix of matrices) out.multiply(matrix);
  return out;
}

function wilt(color: THREE.Color, sleeping: boolean): THREE.Color {
  return sleeping ? color.clone().lerp(WILTED, 0.5) : color.clone();
}

/** 花の顔（花びらと芯）。head は茎の先の位置と向き（花の向く方が +y）。 */
function addHead(
  out: PlantBuild,
  plant: number,
  spec: FlowerSpec,
  head: THREE.Matrix4,
  colorAt: (index: number) => THREE.Color,
  sleeping: boolean,
  night: boolean,
): void {
  const petal = (local: THREE.Matrix4, color: THREE.Color) => {
    const glow = spec.glow && night && !sleeping;
    out.parts[glow ? 'glow' : 'petal'].push({
      kind: glow ? 'glow' : 'petal',
      plant,
      local: mul(head, local),
      color: wilt(color, sleeping),
    });
  };
  const center = (local: THREE.Matrix4, color: string) =>
    out.parts.center.push({
      kind: 'center',
      plant,
      local: mul(head, local),
      color: wilt(new THREE.Color(color), sleeping),
    });
  const ring = (
    count: number,
    radius: number,
    tilt: number,
    size: [number, number, number],
    lift = 0,
    offset = 0,
  ) => {
    for (let index = 0; index < count; index++) {
      const angle = offset + (index / count) * Math.PI * 2;
      petal(
        mul(
          compose([0, lift, 0], [0, angle, 0], [1, 1, 1]),
          compose([radius, 0, 0], [0, 0, tilt], size),
        ),
        colorAt(index),
      );
    }
  };
  switch (spec.shape) {
    case 'daisy':
      ring(8, 0.05, 0.18, [0.048, 0.008, 0.02]);
      center(compose([0, 0.008, 0], [0, 0, 0], [0.024, 0.016, 0.024]), spec.center);
      break;
    case 'star':
      ring(8, 0.068, 0.12, [0.066, 0.008, 0.03]);
      center(compose([0, 0.01, 0], [0, 0, 0], [0.022, 0.018, 0.022]), spec.center);
      break;
    case 'sun':
      ring(16, 0.13, 0.08, [0.07, 0.01, 0.026]);
      ring(12, 0.1, 0.22, [0.05, 0.01, 0.024], 0.004, 0.2);
      center(compose([0, 0.012, 0], [0, 0, 0], [0.1, 0.028, 0.1]), spec.center);
      break;
    case 'cup':
      ring(5, 0.028, -0.3, [0.034, 0.072, 0.024], 0.05);
      center(compose([0, 0.03, 0], [0, 0, 0], [0.02, 0.03, 0.02]), spec.center);
      break;
    case 'ball': {
      // 小さな花がたくさん集まって、まるく咲く。
      const count = 16;
      for (let index = 0; index < count; index++) {
        const y = 1 - (index / (count - 1)) * 1.4;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const angle = index * 2.39996;
        petal(
          compose(
            [Math.cos(angle) * r * 0.085, 0.07 + y * 0.075, Math.sin(angle) * r * 0.085],
            [0, angle, 0],
            [0.034, 0.03, 0.034],
          ),
          colorAt(index),
        );
      }
      break;
    }
    case 'rose':
      // 内側ほど閉じて、外側ほど開く。
      ring(4, 0.014, -0.15, [0.026, 0.042, 0.022], 0.036);
      ring(5, 0.034, -0.45, [0.032, 0.042, 0.026], 0.026, 0.5);
      ring(6, 0.054, -0.9, [0.04, 0.04, 0.03], 0.012, 0.2);
      center(compose([0, 0.05, 0], [0, 0, 0], [0.018, 0.022, 0.018]), spec.center);
      break;
    case 'trumpet':
      // 細い花びらが、筒の先から上向きに開く（月下美人）。
      center(compose([0, 0.03, 0], [0, 0, 0], [0.024, 0.06, 0.024]), spec.center);
      ring(10, 0.05, 0.45, [0.06, 0.008, 0.018], 0.07);
      ring(6, 0.035, 0.9, [0.045, 0.008, 0.02], 0.075, 0.3);
      break;
  }
}

/** 1本の花（育ち方で、種の山・芽・つぼみ・花）。 */
function addPlant(
  out: PlantBuild,
  bed: GardenBed,
  base: [number, number, number],
  random: () => number,
  index: number,
  night: boolean,
): void {
  const plant = bed.plant;
  if (!plant) return;
  const spec = flowers[plant.flower];
  const { stage, sleeping } = plant.growth;
  const plantIndex = out.plants.length;
  out.plants.push({
    x: base[0],
    y: base[1],
    z: base[2],
    phase: random() * Math.PI * 2,
    sway: stage === 'bloom' ? 0.05 : 0.03,
    sleeping,
    bed: bed.personId,
  });
  const push = (kind: PartKind, local: THREE.Matrix4, color: THREE.Color) =>
    out.parts[kind].push({ kind, plant: plantIndex, local, color });

  if (stage === 'seed') {
    push('mound', compose([0, 0, 0], [0, random() * 3, 0], [0.08, 0.035, 0.07]), MOUND.clone());
    return;
  }
  const height =
    spec.height * (stage === 'bloom' ? 1 : stage === 'bud' ? 0.72 : 0.22) * (0.9 + random() * 0.2);
  push(
    'stem',
    compose([0, 0, 0], [0, 0, 0], [0.016, height, 0.016]),
    wilt(stage === 'sprout' ? SPROUT : STEM, sleeping),
  );
  const leaves = stage === 'sprout' ? 2 : 3;
  for (let leaf = 0; leaf < leaves; leaf++) {
    const y = stage === 'sprout' ? height * 0.92 : height * (0.18 + leaf * 0.16);
    const length = stage === 'sprout' ? 0.05 : 0.075 + random() * 0.02;
    push(
      'leaf',
      mul(
        compose([0, y, 0], [0, leaf * 2.4 + random(), 0], [1, 1, 1]),
        compose([length * 0.85, 0, 0], [0, 0, 0.35], [length, 0.012, length * 0.42]),
      ),
      wilt(stage === 'sprout' ? SPROUT : LEAF, sleeping),
    );
  }
  if (stage === 'sprout') return;

  const colorOf = (offset: number) =>
    new THREE.Color(spec.petals[(index + offset) % spec.petals.length]!);
  if (stage === 'bud') {
    const bud = colorOf(0).lerp(STEM, 0.35);
    push(
      'petal',
      compose([0, height + 0.03, 0], [0, 0, 0], [0.03, 0.055, 0.03]),
      wilt(bud, sleeping),
    );
    return;
  }
  // 花は、見る人の方（手前）へ少し向ける。ひまわりは大きく向ける。
  const face =
    spec.shape === 'sun' ? 1.05 : spec.shape === 'cup' || spec.shape === 'ball' ? 0.2 : 0.55;
  const head = compose([0, height, 0], [face, (random() - 0.5) * 0.6, 0], [1, 1, 1]);
  // 野の花は1本ずつ色が違う。ほかの花も、ときどき色を変える。
  const color = colorOf(0);
  addHead(
    out,
    plantIndex,
    spec,
    head,
    (petal) => (spec.shape === 'ball' ? colorOf(petal % 2 === 0 ? 0 : 1) : color),
    sleeping,
    night,
  );
}

/** 花壇の中の、花の場所（奥の列と手前の列）。背の高いひまわりは少なめ。 */
function spots(tall: boolean): [number, number][] {
  if (tall)
    return [
      [-0.55, -0.1],
      [0, 0.05],
      [0.55, -0.1],
    ];
  return [
    [-0.58, -0.22],
    [0, -0.24],
    [0.58, -0.22],
    [-0.3, 0.22],
    [0.3, 0.22],
    [0.72, 0.24],
  ];
}

/** 並んでいる花壇（中心の位置つき）から、花の部品を組み立てる。 */
export function buildPlants(
  beds: { bed: GardenBed; x: number; z: number }[],
  night: boolean,
): PlantBuild {
  const out: PlantBuild = {
    plants: [],
    parts: { stem: [], leaf: [], petal: [], center: [], glow: [], mound: [] },
  };
  for (const { bed, x, z } of beds) {
    if (!bed.plant) continue;
    const random = seeded(`${bed.personId}:${bed.plant.plantedAt}`);
    const tall = flowers[bed.plant.flower].shape === 'sun';
    spots(tall).forEach(([dx, dz], index) => {
      addPlant(
        out,
        bed,
        [x + dx + (random() - 0.5) * 0.12, SOIL_TOP, z + dz + (random() - 0.5) * 0.08],
        random,
        index,
        night,
      );
    });
  }
  return out;
}

/** 揺れとしおれを入れた、根もとの行列。droop は 0（まっすぐ）〜1（しおれている）。 */
export function plantMatrix(
  plant: Plant,
  time: number,
  droop: number,
  grow: number,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  const sway = Math.sin(time * 1.4 + plant.phase) * plant.sway * (1 - droop * 0.6);
  const lean = Math.sin(time * 0.9 + plant.phase * 1.7) * plant.sway * 0.6;
  tmp.e.set(droop * 0.75 + lean, 0, sway);
  tmp.q.setFromEuler(tmp.e);
  // しおれると、少し背が低くなる。育ったときは、ぽんと伸びる。
  const scale = (1 - droop * 0.2) * grow;
  return out.compose(tmp.v.set(plant.x, plant.y, plant.z), tmp.q, tmp.s.set(scale, scale, scale));
}
