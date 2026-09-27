import type { GardenBed } from '@family-tree/plaza';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type PlazaPalette, toon } from '@/components/plaza/palette';
import type { QualitySettings } from '@/components/plaza/quality';
import {
  BED_D,
  BED_W,
  buildPlants,
  type PartKind,
  partKinds,
  plantMatrix,
  SOIL_TOP,
  seeded,
} from './plants';

/**
 * みんなの花壇の庭（#45）。花壇は1ページ分ずつ横に並べ、ページを変えるとカメラが横にすべる。
 * いまのページと、両どなりのページだけを描く。
 */

export interface GardenLayout {
  columns: number;
  rows: number;
}

/** 縦長の画面は2列×3段、横長は4列×3段。 */
export function gardenLayout(portrait: boolean): GardenLayout {
  return portrait ? { columns: 2, rows: 3 } : { columns: 4, rows: 3 };
}

const GAP_X = 0.95;
const GAP_Z = 1.35;
const PAGE_GAP = 3.2;

function pageWidth(layout: GardenLayout): number {
  return layout.columns * BED_W + (layout.columns - 1) * GAP_X;
}

function pageDepth(layout: GardenLayout): number {
  return layout.rows * BED_D + (layout.rows - 1) * GAP_Z;
}

/** 何番目の花壇が、庭のどこにあるか。 */
export function bedPosition(index: number, layout: GardenLayout): { x: number; z: number } {
  const size = layout.columns * layout.rows;
  const page = Math.floor(index / size);
  const within = index % size;
  const column = within % layout.columns;
  const row = Math.floor(within / layout.columns);
  return {
    x:
      page * (pageWidth(layout) + PAGE_GAP) + (column - (layout.columns - 1) / 2) * (BED_W + GAP_X),
    z: (row - (layout.rows - 1) / 2) * (BED_D + GAP_Z),
  };
}

export interface PlacedBed {
  bed: GardenBed;
  index: number;
  x: number;
  z: number;
}

/** いまのページと、両どなりのページの花壇（描くのはこれだけ）。 */
export function placeBeds(beds: GardenBed[], page: number, layout: GardenLayout): PlacedBed[] {
  const size = layout.columns * layout.rows;
  const from = Math.max(0, (page - 1) * size);
  const to = Math.min(beds.length, (page + 2) * size);
  return beds.slice(from, to).map((bed, offset) => {
    const index = from + offset;
    return { bed, index, ...bedPosition(index, layout) };
  });
}

/** 何番目の花壇が、どのページにあるか。 */
export function pageOf(index: number, layout: GardenLayout): number {
  return Math.floor(index / (layout.columns * layout.rows));
}

/** 名札の位置（花壇の手前の杭の上）。 */
export function tagPoint(placed: PlacedBed): THREE.Vector3 {
  return new THREE.Vector3(placed.x - BED_W / 2 + 0.25, 0.62, placed.z + BED_D / 2 + 0.02);
}

/** 名札（HTML）を、花壇の杭の位置へ動かす係の入れ物。 */
export class TagRegistry {
  readonly elements = new Map<string, HTMLElement>();
  set(id: string, element: HTMLElement | null): void {
    if (element) this.elements.set(id, element);
    else this.elements.delete(id);
  }
}

/** 水をやった・咲いた・起きたときの動き（花壇ごと）。 */
export interface BedEvent {
  personId: string;
  kind: 'water' | 'bloom' | 'wake' | 'grow';
  at: number;
}

const WOOD = '#b07f55';
const WOOD_DARK = '#8d6240';
const SOIL_DRY = new THREE.Color('#8a5b3c');
const SOIL_WET = new THREE.Color('#553522');

/* 花壇の枠と土 ------------------------------------------------------------- */

function Beds({ placed, onBed }: { placed: PlacedBed[]; onBed: (personId: string) => void }) {
  const planks = useRef<THREE.InstancedMesh>(null);
  const soil = useRef<THREE.InstancedMesh>(null);
  const stakes = useRef<THREE.InstancedMesh>(null);
  const materials = useMemo(
    () => ({ wood: toon(WOOD), dark: toon(WOOD_DARK), soil: toon('#ffffff') }),
    [],
  );
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  useEffect(
    () => () => {
      geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
    [geometry, materials],
  );

  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    placed.forEach((entry, index) => {
      const { x, z } = entry;
      const wet = entry.bed.wateredToday.length > 0;
      // 枠：手前・奥・左・右の板。
      const boards: [number, number, number, number][] = [
        [x, z - BED_D / 2 + 0.05, BED_W, 0.1],
        [x, z + BED_D / 2 - 0.05, BED_W, 0.1],
        [x - BED_W / 2 + 0.05, z, 0.1, BED_D - 0.2],
        [x + BED_W / 2 - 0.05, z, 0.1, BED_D - 0.2],
      ];
      boards.forEach(([bx, bz, w, d], board) => {
        matrix.compose(
          new THREE.Vector3(bx, 0.11, bz),
          new THREE.Quaternion(),
          new THREE.Vector3(w, 0.22, d),
        );
        planks.current?.setMatrixAt(index * 4 + board, matrix);
      });
      matrix.compose(
        new THREE.Vector3(x, SOIL_TOP / 2, z),
        new THREE.Quaternion(),
        new THREE.Vector3(BED_W - 0.2, SOIL_TOP, BED_D - 0.2),
      );
      soil.current?.setMatrixAt(index, matrix);
      soil.current?.setColorAt(index, color.copy(wet ? SOIL_WET : SOIL_DRY));
      // 名札の杭。
      matrix.compose(
        new THREE.Vector3(x - BED_W / 2 + 0.25, 0.25, z + BED_D / 2 + 0.02),
        new THREE.Quaternion(),
        new THREE.Vector3(0.06, 0.5, 0.06),
      );
      stakes.current?.setMatrixAt(index, matrix);
    });
    for (const mesh of [planks.current, soil.current, stakes.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [placed]);

  // ドラッグ（ページめくり）のあとは押したことにしない。板は1つの花壇に4枚ある。
  const tap = (event: ThreeEvent<MouseEvent>, per = 1) => {
    if (event.delta > 8 || event.instanceId === undefined) return;
    const entry = placed[Math.floor(event.instanceId / per)];
    if (!entry) return;
    event.stopPropagation();
    onBed(entry.bed.personId);
  };

  const count = Math.max(1, placed.length);
  return (
    <group>
      {/* 花壇（3Dの物）を押して選ぶ。キーボードや読み上げでは、名札（HTML のボタン）から選べる。 */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 3Dの物。名札のボタンでも選べる */}
      <instancedMesh
        key={`planks-${count}`}
        ref={planks}
        args={[geometry, materials.wood, count * 4]}
        onClick={(event) => tap(event, 4)}
      />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 3Dの物。名札のボタンでも選べる */}
      <instancedMesh
        key={`soil-${count}`}
        ref={soil}
        args={[geometry, materials.soil, count]}
        onClick={(event) => tap(event)}
      />
      <instancedMesh
        key={`stakes-${count}`}
        ref={stakes}
        args={[geometry, materials.dark, count]}
      />
    </group>
  );
}

/* 花 ------------------------------------------------------------------------ */

/** 部品の色を、1本ずつ入れる。 */
function paint(mesh: THREE.InstancedMesh, parts: { color: THREE.Color }[]): void {
  for (const [index, part] of parts.entries()) mesh.setColorAt(index, part.color);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function Flowers({
  placed,
  night,
  events,
}: {
  placed: PlacedBed[];
  night: boolean;
  events: React.RefObject<Map<string, BedEvent>>;
}) {
  const build = useMemo(() => buildPlants(placed, night), [placed, night]);
  const meshes = useRef<Partial<Record<PartKind, THREE.InstancedMesh | null>>>({});
  const geometries = useMemo(() => {
    const stem = new THREE.CylinderGeometry(1, 1, 1, 6);
    stem.translate(0, 0.5, 0);
    const round = new THREE.SphereGeometry(1, 10, 8);
    return { stem, round };
  }, []);
  const materials = useMemo(
    () => ({
      stem: toon('#ffffff'),
      leaf: toon('#ffffff'),
      petal: toon('#ffffff'),
      center: toon('#ffffff'),
      mound: toon('#ffffff'),
      glow: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geometries.stem.dispose();
      geometries.round.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
    [geometries, materials],
  );

  // 色は組み立てたときに一度だけ入れる。
  useEffect(() => {
    for (const kind of partKinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      paint(mesh, build.parts[kind]);
    }
  }, [build]);

  const base = useMemo(() => new THREE.Matrix4(), []);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const droops = useRef(new Map<string, number>());
  useFrame(({ clock }, delta) => {
    const time = clock.elapsedTime;
    const now = performance.now();
    const roots = build.plants.map((plant) => {
      // しおれ具合は、なめらかに近づける（水をやると、ゆっくり起き上がる）。
      const target = plant.sleeping ? 1 : 0;
      const current = droops.current.get(plant.bed) ?? target;
      const next = current + (target - current) * Math.min(1, delta * 1.6);
      droops.current.set(plant.bed, next);
      const event = events.current?.get(plant.bed);
      const age = event ? (now - event.at) / 1000 : Infinity;
      // 育ったときは、少し縮んでから、ぽんと伸びる。
      const grow =
        event && (event.kind === 'grow' || event.kind === 'bloom') && age < 0.9
          ? 0.75 +
            0.25 * Math.sin(Math.min(1, age / 0.9) * Math.PI * 0.5) +
            Math.sin(age * 9) * 0.04 * (1 - age / 0.9)
          : 1;
      return plantMatrix(plant, time, next, grow, base).clone();
    });
    for (const kind of partKinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      const parts = build.parts[kind];
      for (let index = 0; index < parts.length; index++) {
        const part = parts[index]!;
        mesh.setMatrixAt(index, matrix.multiplyMatrices(roots[part.plant]!, part.local));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {partKinds.map((kind) => {
        const count = build.parts[kind].length;
        if (count === 0) return null;
        return (
          <instancedMesh
            key={`${kind}-${count}-${build.plants.length}`}
            ref={(mesh) => {
              meshes.current[kind] = mesh;
              if (mesh) {
                paint(mesh, build.parts[kind]);
                mesh.frustumCulled = false;
              }
            }}
            args={[kind === 'stem' ? geometries.stem : geometries.round, materials[kind], count]}
          />
        );
      })}
    </group>
  );
}

/* 誕生日の花 ------------------------------------------------------------- */

/** 誕生日の人の花壇に、その日だけ咲く大きな虹色の花。 */
function BirthdayBloom({ x, z }: { x: number; z: number }) {
  const group = useRef<THREE.Group>(null);
  const parts = useMemo(() => {
    const petals = Array.from({ length: 12 }, (_, index) => {
      const hue = index / 12;
      return {
        angle: (index / 12) * Math.PI * 2,
        material: new THREE.MeshBasicMaterial({
          color: new THREE.Color().setHSL(hue, 0.85, 0.68),
          toneMapped: false,
        }),
      };
    });
    return {
      petals,
      gold: new THREE.MeshBasicMaterial({ color: '#ffd24a', toneMapped: false }),
      stem: toon('#4f9a45'),
      sparkle: new THREE.PointsMaterial({
        color: '#fff6c8',
        size: 0.07,
        transparent: true,
        depthWrite: false,
      }),
      sparkles: (() => {
        const random = seeded(`${x}:${z}`);
        const positions = new Float32Array(24 * 3);
        for (let index = 0; index < 24; index++) {
          positions[index * 3] = (random() - 0.5) * 1.2;
          positions[index * 3 + 1] = 0.6 + random() * 0.9;
          positions[index * 3 + 2] = (random() - 0.5) * 0.8;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return geometry;
      })(),
    };
  }, [x, z]);
  useEffect(
    () => () => {
      for (const petal of parts.petals) petal.material.dispose();
      parts.gold.dispose();
      parts.stem.dispose();
      parts.sparkle.dispose();
      parts.sparkles.dispose();
    },
    [parts],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (!group.current) return;
    const head = group.current.children[1];
    if (head) head.rotation.y = t * 0.4;
    parts.sparkle.opacity = 0.55 + Math.sin(t * 3) * 0.35;
    const points = group.current.children[2];
    if (points) points.rotation.y = -t * 0.2;
  });
  return (
    <group ref={group} position={[x, SOIL_TOP, z]}>
      <mesh material={parts.stem} position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.025, 0.03, 0.9, 6]} />
      </mesh>
      <group position={[0, 0.92, 0.02]} rotation={[0.5, 0, 0]}>
        {parts.petals.map((petal) => (
          <mesh
            key={petal.angle}
            material={petal.material}
            rotation={[0, petal.angle, 0]}
            position={[Math.cos(petal.angle) * 0.14, 0, -Math.sin(petal.angle) * 0.14]}
            scale={[0.13, 0.02, 0.055]}
          >
            <sphereGeometry args={[1, 10, 6]} />
          </mesh>
        ))}
        <mesh material={parts.gold} scale={[0.07, 0.04, 0.07]} position={[0, 0.02, 0]}>
          <sphereGeometry args={[1, 12, 8]} />
        </mesh>
      </group>
      <points geometry={parts.sparkles} material={parts.sparkle} />
    </group>
  );
}

/* じょうろ ------------------------------------------------------------------- */

/** 水をやると、花壇の上にじょうろが出て、水のしずくが落ちる。 */
function WateringCan({ target, at }: { target: { x: number; z: number } | null; at: number }) {
  const can = useRef<THREE.Group>(null);
  const drops = useRef<THREE.Points>(null);
  const assets = useMemo(() => {
    const count = 60;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const random = seeded('drops');
    const seeds = Array.from({ length: count }, () => ({
      delay: random() * 1.1,
      dx: (random() - 0.5) * 0.9,
      dz: (random() - 0.5) * 0.5,
      speed: 2.4 + random() * 1.2,
    }));
    return {
      geometry,
      seeds,
      water: new THREE.PointsMaterial({
        color: '#9fdcff',
        size: 0.06,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
      body: toon('#6fb7e0'),
      trim: toon('#e8f4fb'),
    };
  }, []);
  useEffect(
    () => () => {
      assets.geometry.dispose();
      assets.water.dispose();
      assets.body.dispose();
      assets.trim.dispose();
    },
    [assets],
  );
  useFrame(() => {
    if (!can.current || !drops.current) return;
    const age = (performance.now() - at) / 1000;
    const active = target !== null && age >= 0 && age < 2.4;
    can.current.visible = active;
    drops.current.visible = active;
    if (!active || !target) return;
    // 出てきて、かたむけて、戻る。
    const fadeIn = Math.min(1, age / 0.3);
    const tilt =
      Math.min(1, Math.max(0, (age - 0.25) / 0.3)) *
      (age > 1.9 ? Math.max(0, (2.3 - age) / 0.4) : 1);
    can.current.position.set(target.x + 0.75, 1.25 + (1 - fadeIn) * 0.4, target.z - 0.1);
    can.current.rotation.set(0, 0, tilt * 0.7);
    can.current.scale.setScalar(fadeIn);
    const positions = assets.geometry.getAttribute('position') as THREE.BufferAttribute;
    assets.seeds.forEach((seed, index) => {
      const t = age - 0.45 - seed.delay;
      const alive = t > 0 && t < 0.5 && age < 2.0;
      const fall = alive ? t * seed.speed : -10;
      positions.setXYZ(
        index,
        target.x + 0.1 + seed.dx * 0.5 - fall * 0.1,
        alive ? 1.0 - fall : -10,
        target.z + seed.dz,
      );
    });
    positions.needsUpdate = true;
  });
  return (
    <group>
      <group ref={can} visible={false}>
        <mesh material={assets.body}>
          <cylinderGeometry args={[0.2, 0.22, 0.34, 14]} />
        </mesh>
        <mesh material={assets.trim} position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.21, 0.21, 0.04, 14]} />
        </mesh>
        <mesh material={assets.body} position={[-0.33, 0.12, 0]} rotation={[0, 0, 0.9]}>
          <cylinderGeometry args={[0.03, 0.045, 0.42, 8]} />
        </mesh>
        <mesh material={assets.trim} position={[-0.5, 0.26, 0]} rotation={[0, 0, 0.9]}>
          <cylinderGeometry args={[0.07, 0.04, 0.06, 10]} />
        </mesh>
        <mesh material={assets.body} position={[0.12, 0.26, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.14, 0.025, 6, 16, Math.PI]} />
        </mesh>
      </group>
      <points ref={drops} geometry={assets.geometry} material={assets.water} visible={false} />
    </group>
  );
}

/* 咲いたときの花吹雪 ------------------------------------------------------- */

function BloomBurst({ target, at }: { target: { x: number; z: number } | null; at: number }) {
  const points = useRef<THREE.Points>(null);
  const assets = useMemo(() => {
    const count = 48;
    const random = seeded('burst');
    const seeds = Array.from({ length: count }, () => ({
      angle: random() * Math.PI * 2,
      speed: 0.8 + random() * 1.2,
      up: 1.6 + random() * 1.4,
    }));
    const colors = new Float32Array(count * 3);
    const palette = ['#ff9ec4', '#ffd66e', '#c7a6ff', '#ffffff', '#8fdcf2'];
    seeds.forEach((_, index) => {
      const color = new THREE.Color(palette[index % palette.length]);
      colors.set([color.r, color.g, color.b], index * 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return {
      seeds,
      geometry,
      material: new THREE.PointsMaterial({
        size: 0.09,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      assets.geometry.dispose();
      assets.material.dispose();
    },
    [assets],
  );
  useFrame(() => {
    if (!points.current) return;
    const age = (performance.now() - at) / 1000;
    const active = target !== null && age >= 0 && age < 2.2;
    points.current.visible = active;
    if (!active || !target) return;
    const positions = assets.geometry.getAttribute('position') as THREE.BufferAttribute;
    assets.seeds.forEach((seed, index) => {
      const spread = seed.speed * age;
      positions.setXYZ(
        index,
        target.x + Math.cos(seed.angle) * spread * 0.6,
        0.6 + seed.up * age - 1.6 * age * age,
        target.z + Math.sin(seed.angle) * spread * 0.4,
      );
    });
    positions.needsUpdate = true;
    assets.material.opacity = Math.max(0, 1 - age / 2.2);
  });
  return (
    <points ref={points} geometry={assets.geometry} material={assets.material} visible={false} />
  );
}

/* ちょうちょ --------------------------------------------------------------- */

/** いま見ているページの上を、ちょうちょが何匹か飛ぶ。 */
function GardenButterflies({ count, centerX }: { count: number; centerX: number }) {
  const flyers = useMemo(() => {
    const random = seeded('butterflies');
    const colors = ['#ffd166', '#ff9ec4', '#a0c4ff', '#ffffff', '#caffbf'];
    return Array.from({ length: count }, (_, index) => ({
      dx: (random() - 0.5) * 8,
      dz: (random() - 0.5) * 5,
      speed: 0.3 + random() * 0.3,
      phase: random() * 100,
      material: new THREE.MeshBasicMaterial({
        color: colors[index % colors.length],
        side: THREE.DoubleSide,
      }),
    }));
  }, [count]);
  const wing = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([0, 0, -0.05, 0.12, 0, -0.08, 0.1, 0, 0.07]), 3),
    );
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  useEffect(
    () => () => {
      wing.dispose();
      for (const flyer of flyers) flyer.material.dispose();
    },
    [wing, flyers],
  );
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flyers.forEach((flyer, index) => {
      const group = refs.current[index];
      if (!group) return;
      const s = t * flyer.speed + flyer.phase;
      group.position.set(
        centerX + flyer.dx + Math.sin(s) * 1.6,
        1.1 + Math.sin(s * 3.1) * 0.3,
        flyer.dz + Math.cos(s * 0.8) * 1.2,
      );
      group.rotation.y = Math.atan2(Math.cos(s), -Math.sin(s * 0.8));
      const flap = Math.sin(t * 16 + flyer.phase) * 0.9;
      const [left, right] = group.children;
      if (left) left.rotation.z = flap;
      if (right) right.rotation.z = -flap;
    });
  });
  return (
    <group>
      {flyers.map((flyer, index) => (
        <group
          key={flyer.phase}
          ref={(group) => {
            refs.current[index] = group;
          }}
        >
          <mesh geometry={wing} material={flyer.material} />
          <mesh geometry={wing} material={flyer.material} scale={[-1, 1, 1]} />
        </group>
      ))}
    </group>
  );
}

/* 庭 ------------------------------------------------------------------------- */

function Lawn({ palette, from, to }: { palette: PlazaPalette; from: number; to: number }) {
  const assets = useMemo(
    () => ({
      grass: toon(palette.grass[0]),
      hedge: toon(palette.night ? '#2f5a45' : '#5f9f55'),
      hedgeTop: toon(palette.night ? '#386a4c' : '#74b366'),
    }),
    [palette],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  const width = to - from + 40;
  const center = (from + to) / 2;
  return (
    <group>
      <mesh material={assets.grass} rotation={[-Math.PI / 2, 0, 0]} position={[center, 0, 0]}>
        <planeGeometry args={[width, 60]} />
      </mesh>
      {/* 奥の生け垣。 */}
      <mesh material={assets.hedge} position={[center, 0.7, -5.6]}>
        <boxGeometry args={[width, 1.4, 0.9]} />
      </mesh>
      <mesh material={assets.hedgeTop} position={[center, 1.42, -5.6]}>
        <boxGeometry args={[width, 0.1, 0.95]} />
      </mesh>
    </group>
  );
}

/** 名札を、杭の上の位置へ動かす（React は描き直さず、style だけを書き換える）。 */
function TagProjector({ placed, tags }: { placed: PlacedBed[]; tags: TagRegistry }) {
  const { camera, size } = useThree();
  const point = useMemo(() => new THREE.Vector3(), []);
  const byId = useMemo(() => new Map(placed.map((entry) => [entry.bed.personId, entry])), [placed]);
  useFrame(() => {
    for (const [id, element] of tags.elements) {
      const entry = byId.get(id);
      if (!entry) {
        element.style.opacity = '0';
        continue;
      }
      point.copy(tagPoint(entry)).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const outside = point.z > 1 || x < -80 || x > size.width + 80;
      element.style.opacity = outside ? '0' : '1';
      element.style.pointerEvents = outside ? 'none' : 'auto';
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-20%, -100%)`;
    }
  });
  return null;
}

/** 画面の上と下で、ボタンやカードが重なっている高さ（px）。庭は、そのあいだに収める。 */
export interface GardenInsets {
  top: number;
  bottom: number;
  /** PC では、選んだ花壇のカードが右に出る。 */
  right: number;
}

/**
 * カメラ：いまのページの花壇が全部、上下のボタンやカードのあいだに入る距離から、少し見下ろす。
 * 選んだ花壇へは、少しだけ寄せる。
 */
function GardenCamera({
  layout,
  page,
  focus,
  insets,
}: {
  layout: GardenLayout;
  page: number;
  focus: { x: number; z: number } | null;
  insets: GardenInsets;
}) {
  const { camera, size } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const current = useRef<THREE.Vector3 | null>(null);
  const shift = useRef<{ x: number; y: number } | null>(null);
  useFrame((_, delta) => {
    const perspective = camera as THREE.PerspectiveCamera;
    const ease = 1 - Math.exp(-delta * 5);
    // 部品を避けた残りの真ん中に、庭の真ん中が来るよう、写す範囲をずらす。
    const usableW = Math.max(200, size.width - insets.right);
    const usableH = Math.max(160, size.height - insets.top - insets.bottom);
    const wanted = { x: -insets.right / 2, y: (insets.top - insets.bottom) / 2 };
    const now = shift.current ?? wanted;
    shift.current = {
      x: now.x + (wanted.x - now.x) * ease,
      y: now.y + (wanted.y - now.y) * ease,
    };
    perspective.setViewOffset(
      size.width,
      size.height,
      -shift.current.x,
      -shift.current.y,
      size.width,
      size.height,
    );

    const aspect = size.width / Math.max(1, size.height);
    const half = Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2));
    const pitch = 1.0;
    const halfW = pageWidth(layout) / 2 + 0.45;
    // 奥の列の花の高さ（ひまわり）も入れる。
    const halfD = pageDepth(layout) / 2 + 0.35;
    // 手前の列はカメラに近いぶん大きく写るので、横はその列で合わせる。
    const distance = Math.max(
      halfW / (half * aspect * (usableW / size.width)) + halfD * Math.cos(pitch),
      (halfD * Math.sin(pitch) + 0.55) / (half * (usableH / size.height)),
    );
    target.set(page * (pageWidth(layout) + PAGE_GAP), 0, 0.25);
    if (focus) target.lerp(new THREE.Vector3(focus.x, 0, focus.z), 0.18);
    desired.set(
      target.x,
      target.y + Math.sin(pitch) * distance,
      target.z + Math.cos(pitch) * distance,
    );
    if (!current.current) current.current = desired.clone();
    current.current.lerp(desired, ease);
    camera.position.copy(current.current);
    camera.lookAt(
      current.current.x,
      current.current.y - Math.sin(pitch) * distance,
      current.current.z - Math.cos(pitch) * distance,
    );
    camera.updateMatrixWorld();
  });
  return null;
}

export function GardenScene({
  placed,
  total,
  layout,
  page,
  palette,
  quality,
  selected,
  tags,
  events,
  watering,
  bloom,
  insets,
  onBed,
}: {
  /** 描く花壇（placeBeds）と、花壇の全部の数。 */
  placed: PlacedBed[];
  total: number;
  layout: GardenLayout;
  page: number;
  palette: PlazaPalette;
  quality: QualitySettings;
  selected: string | null;
  tags: TagRegistry;
  events: React.RefObject<Map<string, BedEvent>>;
  /** 水をやった花壇と時刻（じょうろを出す）。 */
  watering: { personId: string; at: number } | null;
  /** 咲いた花壇と時刻（花吹雪）。 */
  bloom: { personId: string; at: number } | null;
  insets: GardenInsets;
  onBed: (personId: string) => void;
}) {
  const at = (personId: string | null | undefined) =>
    placed.find((entry) => entry.bed.personId === personId) ?? null;
  const focus = at(selected);
  const lastX = bedPosition(Math.max(0, total - 1), layout).x;

  return (
    <Canvas
      flat
      dpr={quality.dpr}
      gl={{ antialias: quality.quality !== 'low', powerPreference: 'high-performance' }}
      camera={{ fov: 42, near: 0.1, far: 200, position: [0, 12, 12] }}
      className="garden-canvas"
    >
      <color attach="background" args={[palette.skyHorizon]} />
      <fog attach="fog" args={[palette.fog, 18, 60]} />
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, palette.hemiIntensity]} />
      <directionalLight
        position={[8, 16, 10]}
        intensity={palette.sunIntensity}
        color={palette.sun}
      />
      <GardenCamera layout={layout} page={page} focus={focus} insets={insets} />
      <Lawn palette={palette} from={-6} to={lastX + 6} />
      <Beds placed={placed} onBed={onBed} />
      <Flowers placed={placed} night={palette.night} events={events} />
      {placed
        .filter((entry) => entry.bed.birthday)
        .map((entry) => (
          <BirthdayBloom key={entry.bed.personId} x={entry.x + 0.2} z={entry.z} />
        ))}
      {focus && (
        <mesh position={[focus.x, 0.02, focus.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.18, 1.3, 48]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
        </mesh>
      )}
      <WateringCan target={at(watering?.personId)} at={watering?.at ?? 0} />
      <BloomBurst target={at(bloom?.personId)} at={bloom?.at ?? 0} />
      {quality.butterflies > 0 && (
        <GardenButterflies
          count={Math.min(5, quality.butterflies)}
          centerX={page * (pageWidth(layout) + PAGE_GAP)}
        />
      )}
      <TagProjector placed={placed} tags={tags} />
    </Canvas>
  );
}
