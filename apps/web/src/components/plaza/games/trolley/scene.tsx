import { type AvatarConfig, trolley } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Pose } from '@/lib/plaza/state';
import { Avatar, type EmoteSignal } from '../../avatar/Avatar';
import { toon } from '../../palette';
import { textOf } from '../../ui/ItemIcon';
import {
  BOULDER_AT,
  BOULDER_RADIUS,
  BRANCH_WIDTH,
  BREAK_AT,
  BYPASS_LENGTH,
  bypass,
  bypassSlope,
  CRASH_AT,
  MAGMA_Y,
  RAIL_GAUGE,
  resolveDistance,
  SPEED,
  sideSign,
} from './track';

/* 動き：状態と時計から、トロッコと坑道の今を出す ----------------------------- */

export interface Motion {
  /** 流れた距離（枕木や柱をずらす）。 */
  s: number;
  /** 分かれ道の位置（z）。なければ null。 */
  forkZ: number | null;
  cartX: number;
  cartY: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** 割れて離れていく度合い（0〜1）。 */
  split: number;
  /** ぶつかった／落ちた時刻（performance.now）。 */
  crashAt: number | null;
  splashAt: number | null;
  /** 間違えた線路の先が崩れる度合い（0〜1）と、その側。 */
  collapse: number;
  side: number;
  /** ゴールの宝箱の位置（z）。 */
  chestZ: number | null;
  chestOpen: number;
  shake: number;
  /** 線路が途切れて、マグマへ落ちている（カメラが追う）。 */
  falling: boolean;
  /** 全員が決めて加速している度合い（0〜1）。画角を広げ、火の粉を流す。 */
  boost: number;
}

export function createMotion(): Motion {
  return {
    s: 0,
    forkZ: null,
    cartX: 0,
    cartY: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    split: 0,
    crashAt: null,
    splashAt: null,
    collapse: 0,
    side: 0,
    chestZ: null,
    chestOpen: 0,
    shake: 0,
    falling: false,
    boost: 0,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * 毎フレーム、場面と残り時間からトロッコの動きを決める（ほかの部品より先に動く）。
 */
export function MotionDriver({
  state,
  serverNow,
  motion,
  tilt,
}: {
  state: trolley.TrolleyState;
  serverNow: () => number;
  motion: Motion;
  /** 乗っている人の寄り具合（-1〜1）。多い方へ傾く。 */
  tilt: () => number;
}) {
  const stateRef = useRef(state);
  stateRef.current = state;
  /** 分かれ道の、いま見せている位置（加速が始まると、残りの道のりを一気につめる）。 */
  const fork = useRef<{ z: number; round: number; launch: { z: number; left: number } | null }>({
    z: 0,
    round: -1,
    launch: null,
  });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const now = serverNow();
    const st = stateRef.current;
    const m = motion;
    let speed = SPEED;
    m.forkZ = null;
    m.chestZ = null;
    m.cartX = 0;
    m.cartY = 0;
    m.yaw = 0;
    m.pitch = 0;
    m.split = 0;
    m.collapse = 0;
    m.side = 0;
    m.falling = false;

    const resolving =
      st.phase === 'resolve' ||
      (st.phase === 'over' && (st.result === 'magma' || st.result === 'crash'));
    if (st.phase === 'question') {
      const remaining = Math.max(0, st.phaseEndsAt - now) / 1000;
      const at = fork.current;
      if (at.round !== st.round) {
        at.round = st.round;
        at.launch = null;
        at.z = -remaining * SPEED;
      }
      const before = at.z;
      if (st.launched) {
        at.launch ??= { z: at.z, left: Math.max(0.05, remaining) };
        const { z, left } = at.launch;
        // 締め切りちょうどで足元に来て、いつもの速さにもどる。
        const extra = z + SPEED * left;
        at.z = -remaining * SPEED + extra * (remaining / left) ** 2;
      } else {
        at.z = -remaining * SPEED;
      }
      m.forkZ = Math.min(-0.001, at.z);
      // 加速しているあいだは、坑道も同じだけ速く流す。
      if (dt > 0) speed = Math.max(0, (at.z - before) / dt);
      m.crashAt = null;
      m.splashAt = null;
    } else if (resolving && st.outcome) {
      // 締め切り（resolve のはじまり）からの時間。落ちた・ぶつかったあと（over）も続けて数える。
      const start = st.phaseEndsAt - trolley.RESOLVE_MS;
      const t = Math.max(0, (now - start) / 1000);
      const d = resolveDistance(t, st.outcome);
      m.forkZ = d;
      speed = 0;
      if (st.outcome === 'correct' || st.outcome === 'wrong') {
        const side = st.decision === 'left' || st.decision === 'right' ? sideSign(st.decision) : 0;
        m.side = side;
        const onRail = st.outcome === 'correct' || d < BREAK_AT;
        if (onRail) {
          m.cartX = side * BRANCH_WIDTH * bypass(d);
          m.yaw = -Math.atan(side * BRANCH_WIDTH * bypassSlope(d));
        } else {
          // 線路が途切れた：前へ飛び出して、マグマへ落ちる。
          const tf = t - BREAK_AT / SPEED;
          m.cartX = side * BRANCH_WIDTH * bypass(BREAK_AT) + side * tf * 0.6;
          m.yaw = -Math.atan(side * BRANCH_WIDTH * bypassSlope(BREAK_AT));
          m.cartY = Math.max(MAGMA_Y - 0.4 - tf * 0.15, 0.6 * tf - 4.9 * tf * tf);
          m.pitch = Math.min(1.1, tf * 1.4);
          m.falling = true;
          if (m.cartY <= MAGMA_Y + 0.3 && m.splashAt === null) m.splashAt = performance.now();
        }
        if (st.outcome === 'wrong') m.collapse = clamp01((d - (BREAK_AT - 2.5)) / 2);
      } else {
        // 同じ数・時間切れ：まっすぐ岩へ。ぶつかったら真っ二つ。
        const hit = t >= CRASH_AT / SPEED;
        if (hit && m.crashAt === null) m.crashAt = performance.now();
        if (m.crashAt !== null) {
          const k = (performance.now() - m.crashAt) / 1000;
          m.split = clamp01(k / 0.45);
          m.cartY = k > 0.5 ? Math.max(MAGMA_Y - 0.6, -2.4 * (k - 0.5) * (k - 0.5) * 3) : 0;
          m.shake = Math.max(0, 0.6 - k) * 0.5;
        }
      }
    } else if (st.phase === 'fact') {
      // うんちくを読むあいだは、まっすぐの線路をゆっくり走る。通りすぎた分かれ道は、うしろへ流す。
      m.crashAt = null;
      m.splashAt = null;
      speed = SPEED * 0.6;
      const at = fork.current;
      if (st.outcome === 'correct' && at.z < 30) {
        at.z = Math.max(at.z, resolveDistance(trolley.RESOLVE_MS / 1000, 'correct')) + speed * dt;
        m.forkZ = at.z;
      }
    } else if (st.phase === 'goal') {
      // ゆっくり止まって、宝箱の前へ。
      const t = Math.max(0, (now - st.phaseEndsAt) / 1000);
      const brake = 2.6;
      speed = SPEED * Math.max(0, 1 - t / brake);
      const traveled = SPEED * Math.min(t, brake) - (SPEED * Math.min(t, brake) ** 2) / (2 * brake);
      const stop = (SPEED * brake) / 2;
      m.chestZ = -(stop - traveled) - 3.2;
      m.chestOpen = clamp01((t - brake) / 0.8);
    } else if (st.phase === 'over') {
      speed = 0;
    }
    m.s += speed * dt;
    m.roll = THREE.MathUtils.lerp(m.roll, resolving ? 0 : -tilt() * 0.14, 1 - Math.exp(-6 * dt));
    m.shake = Math.max(st.launched ? 0.035 : 0, m.shake - dt * 0.8);
    m.boost = THREE.MathUtils.lerp(m.boost, st.launched ? 1 : 0, 1 - Math.exp(-7 * dt));
  });
  return null;
}

/* 坑道 -------------------------------------------------------------------- */

function magmaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d6400f';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 90; i++) {
    const x = random() * 256;
    const y = random() * 256;
    const r = 8 + random() * 26;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    const hot = random() < 0.5;
    gradient.addColorStop(0, hot ? 'rgba(255, 226, 120, 0.95)' : 'rgba(120, 24, 8, 0.8)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    for (const dx of [-256, 0, 256]) {
      for (const dy of [-256, 0, 256]) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 18);
  return texture;
}

/** マグマ（光る面と、ぽこぽこ上がる泡）。 */
function Magma({ motion }: { motion: Motion }) {
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: magmaTexture() }), []);
  const bubbles = useRef<THREE.InstancedMesh>(null);
  const count = 26;
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        x: (index % 2 === 0 ? -1 : 1) * (1.5 + ((index * 37) % 90) / 10),
        z: -((index * 53) % 70) + 10,
        phase: (index * 0.37) % 1,
        speed: 0.35 + ((index * 13) % 10) / 20,
      })),
    [],
  );
  const bubbleMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffb347' }), []);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
      bubbleMaterial.dispose();
    },
    [material, bubbleMaterial],
  );
  useFrame(({ clock }) => {
    if (material.map) {
      material.map.offset.set(clock.elapsedTime * 0.01, (motion.s / 300) % 1);
    }
    if (!bubbles.current) return;
    seeds.forEach((seed, index) => {
      const k = (clock.elapsedTime * seed.speed + seed.phase) % 1;
      const z = ((seed.z + motion.s + 80) % 90) - 80;
      const size = k < 0.8 ? 0.15 + k * 0.35 : Math.max(0, (1 - k) * 2.4) * 0.45;
      matrix.makeScale(size, size * 0.7, size);
      matrix.setPosition(seed.x, MAGMA_Y + size * 0.2, z);
      bubbles.current!.setMatrixAt(index, matrix);
    });
    bubbles.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh material={material} rotation={[-Math.PI / 2, 0, 0]} position={[0, MAGMA_Y, -40]}>
        <planeGeometry args={[160, 200]} />
      </mesh>
      <instancedMesh ref={bubbles} args={[undefined, bubbleMaterial, count]}>
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>
    </group>
  );
}

/** 流れる物（枕木・柱・支え木）を、流れた距離にあわせて並べ直す。 */
function useScrolling(
  mesh: RefObject<THREE.InstancedMesh | null>,
  count: number,
  spacing: number,
  place: (matrix: THREE.Matrix4, z: number, index: number) => boolean,
  motion: Motion,
) {
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const hidden = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);
  useFrame(() => {
    if (!mesh.current) return;
    const offset = motion.s % spacing;
    for (let index = 0; index < count; index++) {
      const z = 12 - index * spacing + offset;
      matrix.identity();
      mesh.current.setMatrixAt(index, place(matrix, z, index) ? matrix : hidden);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
}

/** 分かれ道のあいだ（岩のある区間）は、まっすぐの線路を置かない。 */
function inBypass(z: number, forkZ: number | null): boolean {
  return forkZ !== null && z < forkZ && z > forkZ - BYPASS_LENGTH;
}

/** まっすぐの線路（レール・枕木・橋げた）。 */
function MainTrack({ motion, assets }: { motion: Motion; assets: TrackAssets }) {
  const sleepers = useRef<THREE.InstancedMesh>(null);
  const posts = useRef<THREE.InstancedMesh>(null);
  const railsNear = useRef<THREE.Group>(null);
  const railsFar = useRef<THREE.Group>(null);
  useScrolling(
    sleepers,
    150,
    0.9,
    (matrix, z) => {
      if (inBypass(z, motion.forkZ)) return false;
      matrix.setPosition(0, -0.06, z);
      return true;
    },
    motion,
  );
  useScrolling(
    posts,
    40,
    4,
    (matrix, z) => {
      if (inBypass(z, motion.forkZ)) return false;
      matrix.setPosition(0, (MAGMA_Y - 0.1) / 2, z);
      return true;
    },
    motion,
  );
  useFrame(() => {
    if (!railsNear.current || !railsFar.current) return;
    const fork = motion.forkZ;
    // 手前：カメラの後ろから分かれ道まで。先：1本に戻ったところから奥まで。
    const nearEnd = fork ?? -120;
    const nearLength = Math.max(0.01, 14 - nearEnd);
    railsNear.current.position.z = 14 - nearLength / 2;
    railsNear.current.scale.z = nearLength;
    railsFar.current.visible = fork !== null;
    if (fork !== null) {
      const farStart = fork - BYPASS_LENGTH;
      const farLength = farStart + 130;
      railsFar.current.position.z = farStart - farLength / 2;
      railsFar.current.scale.z = Math.max(0.01, farLength);
    }
  });
  const rails = (
    <>
      {[-RAIL_GAUGE, RAIL_GAUGE].map((x) => (
        <mesh key={x} material={assets.metal} position={[x, 0.04, 0]}>
          <boxGeometry args={[0.08, 0.1, 1]} />
        </mesh>
      ))}
    </>
  );
  return (
    <group>
      <group ref={railsNear}>{rails}</group>
      <group ref={railsFar}>{rails}</group>
      <instancedMesh ref={sleepers} args={[undefined, assets.wood, 150]}>
        <boxGeometry args={[1.7, 0.1, 0.28]} />
      </instancedMesh>
      <instancedMesh ref={posts} args={[undefined, assets.darkWood, 40]}>
        <boxGeometry args={[0.35, Math.abs(MAGMA_Y) + 0.2, 0.35]} />
      </instancedMesh>
    </group>
  );
}

/** 坑道の支え木と、吊られたランタン。 */
function MineArches({ motion, assets }: { motion: Motion; assets: TrackAssets }) {
  const count = 14;
  const spacing = 9;
  const posts = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  useScrolling(
    posts,
    count * 2,
    spacing / 2,
    (matrix, z, index) => {
      matrix.setPosition(index % 2 === 0 ? -8.5 : 8.5, 2, z);
      return true;
    },
    motion,
  );
  useScrolling(
    beams,
    count,
    spacing,
    (matrix, z) => {
      matrix.setPosition(0, 6.4, z);
      return true;
    },
    motion,
  );
  useScrolling(
    lamps,
    count,
    spacing,
    (matrix, z) => {
      matrix.setPosition(0, 5.6, z);
      return true;
    },
    motion,
  );
  return (
    <group>
      <instancedMesh ref={posts} args={[undefined, assets.darkWood, count * 2]}>
        <boxGeometry args={[0.6, 11, 0.6]} />
      </instancedMesh>
      <instancedMesh ref={beams} args={[undefined, assets.darkWood, count]}>
        <boxGeometry args={[18, 0.6, 0.6]} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, assets.lamp, count]}>
        <sphereGeometry args={[0.28, 12, 10]} />
      </instancedMesh>
    </group>
  );
}

/* 岩肌・水晶・灯り --------------------------------------------------------- */

/** 岩肌1枚の長さ（この長さで模様がくり返すので、継ぎ目なく流せる）。 */
const ROCK_TILE = 48;

/** でこぼこした岩の壁（u: 上下、v: 前後）。前後は ROCK_TILE でくり返す。 */
function rockGeometry(seed: number): THREE.BufferGeometry {
  const rows = 9;
  const columns = 26;
  const height = 15;
  const positions: number[] = [];
  const colors: number[] = [];
  const low = new THREE.Color('#a8431c');
  const high = new THREE.Color('#33262c');
  const color = new THREE.Color();
  const bump = (row: number, column: number) => {
    const angle = ((column % columns) / columns) * Math.PI * 2;
    return (
      Math.sin(angle * 3 + row * 1.7 + seed) * 0.7 +
      Math.sin(angle * 5 - row * 2.3 + seed * 2) * 0.55 +
      Math.sin(angle * 9 + row * 4.1 + seed * 3) * 0.35
    );
  };
  const point = (row: number, column: number): [number, number, number] => {
    const up = row / (rows - 1);
    // 上へいくほど、天井のように内側へかぶさる。
    const lean = up ** 3 * 7;
    return [
      -lean + bump(row, column),
      MAGMA_Y - 0.5 + up * height,
      -(column / columns) * ROCK_TILE,
    ];
  };
  const push = (row: number, column: number) => {
    const [x, y, z] = point(row, column);
    positions.push(x, y, z);
    // 下はマグマに照らされて赤く、上は暗い。
    color.copy(low).lerp(high, Math.min(1, (row / (rows - 1)) * 1.7 + bump(row, column) * 0.08));
    colors.push(color.r, color.g, color.b);
  };
  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns; column++) {
      push(row, column);
      push(row + 1, column);
      push(row, column + 1);
      push(row + 1, column);
      push(row + 1, column + 1);
      push(row, column + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** 左右の岩肌と、ところどころで光る水晶。 */
function RockWalls({ motion }: { motion: Motion }) {
  const group = useRef<THREE.Group>(null);
  const assets = useMemo(() => {
    const crystal = new THREE.OctahedronGeometry(1, 0);
    crystal.scale(0.32, 1, 0.32);
    crystal.translate(0, 0.7, 0);
    return {
      left: rockGeometry(1.3),
      right: rockGeometry(4.6),
      rock: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      crystal,
      crystalMaterial: new THREE.MeshLambertMaterial({
        color: '#7fe3e6',
        emissive: '#2a9fb0',
        emissiveIntensity: 0.9,
        flatShading: true,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const asset of Object.values(assets)) asset.dispose();
    },
    [assets],
  );
  useFrame(() => {
    if (group.current) group.current.position.z = (motion.s % ROCK_TILE) + 14;
  });
  const clusters = useMemo(
    () =>
      [6, 17, 25, 38, 44].map((z, index) => ({
        z: -z,
        side: index % 2 === 0 ? -1 : 1,
        y: [0.4, 2.6, -0.8, 1.4, 3.4][index]!,
        size: [0.9, 0.7, 1.15, 0.8, 0.6][index]!,
      })),
    [],
  );
  return (
    <group ref={group}>
      {[0, 1, 2].map((tile) => (
        <group key={tile} position={[0, 0, -tile * ROCK_TILE]}>
          <mesh geometry={assets.right} material={assets.rock} position={[10.6, 0, 0]} />
          <mesh
            geometry={assets.left}
            material={assets.rock}
            position={[-10.6, 0, 0]}
            scale={[-1, 1, 1]}
          />
          {clusters.map((cluster) => (
            <group
              key={cluster.z}
              position={[cluster.side * 9.1, cluster.y, cluster.z]}
              scale={cluster.size}
            >
              {[-0.55, 0.1, 0.7].map((tilt) => (
                <mesh
                  key={tilt}
                  geometry={assets.crystal}
                  material={assets.crystalMaterial}
                  rotation={[tilt * 0.6, tilt, cluster.side * (0.7 + tilt * 0.4)]}
                />
              ))}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/** やわらかい光のにじみ（灯りの1つずつに重ねる）。 */
function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** マグマから舞い上がる火の粉。加速すると、うしろへ流れる。 */
function Embers({ motion, count }: { motion: Motion; count: number }) {
  const points = useRef<THREE.Points>(null);
  const assets = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const seeds = Array.from({ length: count }, (_, index) => ({
      x: (((index * 73) % 170) / 10 - 8.5) * 0.95,
      z: -((index * 41) % 56),
      phase: (index * 0.618) % 1,
      speed: 0.09 + ((index * 17) % 10) / 90,
    }));
    const material = new THREE.PointsMaterial({
      map: glowTexture(),
      color: '#ffb257',
      size: 0.2,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry, seeds, material };
  }, [count]);
  useEffect(
    () => () => {
      assets.geometry.dispose();
      assets.material.map?.dispose();
      assets.material.dispose();
    },
    [assets],
  );
  useFrame(({ clock }) => {
    const position = assets.geometry.getAttribute('position') as THREE.BufferAttribute;
    const time = clock.elapsedTime;
    assets.seeds.forEach((seed, index) => {
      const life = (time * seed.speed + seed.phase) % 1;
      position.setXYZ(
        index,
        seed.x + Math.sin(time * 1.3 + index) * 0.4,
        MAGMA_Y + life * 9,
        ((seed.z + motion.s + 48) % 56) - 48,
      );
    });
    position.needsUpdate = true;
  });
  return (
    <points
      ref={points}
      geometry={assets.geometry}
      material={assets.material}
      frustumCulled={false}
    />
  );
}

/** トロッコのうしろに下がる、残りのランタン。間違えるたびに1つ消える。 */
function CartLanterns({ lit, total }: { lit: number; total: number }) {
  const swing = useRef<THREE.Group>(null);
  const assets = useMemo(
    () => ({
      frame: toon('#5f4630'),
      on: new THREE.MeshBasicMaterial({ color: '#ffd489' }),
      off: toon('#33261f'),
      halo: new THREE.SpriteMaterial({
        map: glowTexture(),
        color: '#ff9d3c',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      assets.halo.map?.dispose();
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  useFrame(({ clock }) => {
    if (!swing.current) return;
    swing.current.children.forEach((lantern, index) => {
      lantern.rotation.z = Math.sin(clock.elapsedTime * 3.1 + index * 1.3) * 0.12;
    });
  });
  return (
    <group ref={swing}>
      {Array.from({ length: total }, (_, index) => {
        const on = index < lit;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: ランタンの並び
          <group key={index} position={[(index - (total - 1) / 2) * 0.72, 0.74, 1.05]}>
            <mesh material={assets.frame} position={[0, -0.1, 0]}>
              <cylinderGeometry args={[0.05, 0.11, 0.07, 8]} />
            </mesh>
            <mesh material={on ? assets.on : assets.off} position={[0, -0.24, 0]}>
              <cylinderGeometry args={[0.085, 0.1, 0.2, 8]} />
            </mesh>
            <mesh material={assets.frame} position={[0, -0.36, 0]}>
              <cylinderGeometry args={[0.12, 0.12, 0.05, 8]} />
            </mesh>
            {on && <sprite material={assets.halo} position={[0, -0.24, 0.1]} scale={1.15} />}
          </group>
        );
      })}
    </group>
  );
}

interface TrackAssets {
  wood: THREE.MeshToonMaterial;
  darkWood: THREE.MeshToonMaterial;
  metal: THREE.MeshToonMaterial;
  rock: THREE.MeshToonMaterial;
  boulder: THREE.MeshToonMaterial;
  lamp: THREE.MeshBasicMaterial;
  cart: THREE.MeshToonMaterial;
  band: THREE.MeshToonMaterial;
  sign: THREE.MeshToonMaterial;
  gold: THREE.MeshToonMaterial;
  chest: THREE.MeshToonMaterial;
}

function useTrackAssets(): TrackAssets {
  const assets = useMemo<TrackAssets>(
    () => ({
      wood: toon('#8a5a36'),
      darkWood: toon('#5a3a26'),
      metal: toon('#7a808c'),
      rock: toon('#4a3a33'),
      boulder: toon('#6e5f55'),
      lamp: new THREE.MeshBasicMaterial({ color: '#ffd98a' }),
      cart: toon('#b8573c'),
      band: toon('#50545e'),
      sign: toon('#e8d6b0'),
      gold: toon('#f3c24f', { emissive: new THREE.Color('#6b4a0a'), emissiveIntensity: 0.4 }),
      chest: toon('#9a5b2e'),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  return assets;
}

/* 分かれ道 ---------------------------------------------------------------- */

/** 分かれた線路1本ぶん（d の範囲を切り出して、1つの形にまとめる）。 */
function branchGeometry(side: number, from: number, to: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const step = 0.45;
  for (let d = from; d < to; d += step) {
    const x = side * BRANCH_WIDTH * bypass(d + step / 2);
    const yaw = -Math.atan(side * BRANCH_WIDTH * bypassSlope(d + step / 2));
    for (const offset of [-RAIL_GAUGE, RAIL_GAUGE]) {
      const rail = new THREE.BoxGeometry(0.08, 0.1, step + 0.02);
      rail.translate(offset, 0.04, 0);
      rail.rotateY(yaw);
      rail.translate(x, 0, -(d + step / 2));
      parts.push(rail.toNonIndexed());
    }
    if (Math.round(d / step) % 2 === 0) {
      const sleeper = new THREE.BoxGeometry(1.7, 0.1, 0.28);
      sleeper.translate(0, -0.06, 0);
      sleeper.rotateY(yaw);
      sleeper.translate(x, 0, -(d + step / 2));
      parts.push(sleeper.toNonIndexed());
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return merged;
}

/** 答えの看板（文字をキャンバスに描く）。 */
function useSignTexture(text: string, arrow: 'left' | 'right'): THREE.CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => {
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const draw = () => {
      ctx.clearRect(0, 0, 512, 256);
      ctx.fillStyle = arrow === 'left' ? '#cfe6e2' : '#f6dcc0';
      ctx.beginPath();
      ctx.roundRect(8, 8, 496, 240, 28);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#7a4f2e';
      ctx.stroke();
      ctx.fillStyle = '#3b2a20';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = 76;
      ctx.font = `700 ${size}px "Noto Sans JP", sans-serif`;
      while (ctx.measureText(text).width > 440 && size > 26) {
        size -= 4;
        ctx.font = `700 ${size}px "Noto Sans JP", sans-serif`;
      }
      ctx.fillText(text, 256, 140, 460);
      ctx.fillStyle = arrow === 'left' ? '#1c6570' : '#a04a20';
      ctx.font = '700 48px sans-serif';
      ctx.fillText(arrow === 'left' ? '◀' : '▶', arrow === 'left' ? 60 : 452, 54);
      texture.needsUpdate = true;
    };
    draw();
    void document.fonts?.ready.then(draw);
  }, [texture, text, arrow]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Sign({
  text,
  side,
  assets,
}: {
  text: string;
  side: 'left' | 'right';
  assets: TrackAssets;
}) {
  const texture = useSignTexture(text, side);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
    [texture],
  );
  useEffect(() => () => material.dispose(), [material]);
  const x = side === 'left' ? -3.4 : 3.4;
  return (
    <group position={[x, 0, -1.2]} rotation={[0, side === 'left' ? 0.35 : -0.35, 0]}>
      {[-0.9, 0.9].map((offset) => (
        <mesh key={offset} material={assets.darkWood} position={[offset, 1.1, 0]}>
          <boxGeometry args={[0.14, 2.6, 0.14]} />
        </mesh>
      ))}
      <mesh material={material} position={[0, 2.1, 0.09]}>
        <planeGeometry args={[2.6, 1.3]} />
      </mesh>
    </group>
  );
}

/** 分かれ道：左右へ分かれて岩をよけ、また1本に戻る。看板に答えが書いてある。 */
function Fork({
  motion,
  assets,
  question,
}: {
  motion: Motion;
  assets: TrackAssets;
  question: trolley.TrolleyState['question'];
}) {
  const group = useRef<THREE.Group>(null);
  const farLeft = useRef<THREE.Mesh>(null);
  const farRight = useRef<THREE.Mesh>(null);
  const geometries = useMemo(
    () => ({
      nearLeft: branchGeometry(-1, 0, BREAK_AT),
      farLeft: branchGeometry(-1, BREAK_AT, BYPASS_LENGTH),
      nearRight: branchGeometry(1, 0, BREAK_AT),
      farRight: branchGeometry(1, BREAK_AT, BYPASS_LENGTH),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const geometry of Object.values(geometries)) geometry.dispose();
    },
    [geometries],
  );
  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.visible = motion.forkZ !== null;
    if (motion.forkZ === null) return;
    group.current.position.z = motion.forkZ;
    // 間違えた側の先は、崩れてマグマへ落ちる。
    for (const [mesh, side] of [
      [farLeft.current, -1],
      [farRight.current, 1],
    ] as const) {
      if (!mesh) continue;
      const k = motion.side === side ? motion.collapse : 0;
      mesh.position.y = -k * k * 7;
      mesh.rotation.x = k * 0.5;
      mesh.rotation.z = side * k * 0.3 + (k > 0 ? Math.sin(clock.elapsedTime * 40) * 0.01 : 0);
    }
  });
  return (
    <group ref={group}>
      <mesh geometry={geometries.nearLeft} material={assets.metal} />
      <mesh ref={farLeft} geometry={geometries.farLeft} material={assets.metal} />
      <mesh geometry={geometries.nearRight} material={assets.metal} />
      <mesh ref={farRight} geometry={geometries.farRight} material={assets.metal} />
      {/* 真ん中の岩 */}
      <mesh
        material={assets.boulder}
        position={[0, BOULDER_RADIUS * 0.55, -BOULDER_AT]}
        scale={[1, 0.9, 1]}
      >
        <icosahedronGeometry args={[BOULDER_RADIUS, 1]} />
      </mesh>
      <mesh material={assets.boulder} position={[0, (MAGMA_Y + 0.2) / 2, -BOULDER_AT]}>
        <cylinderGeometry
          args={[BOULDER_RADIUS * 0.8, BOULDER_RADIUS, Math.abs(MAGMA_Y) + 0.4, 10]}
        />
      </mesh>
      {question && (
        <>
          <Sign text={textOf(question.left)} side="left" assets={assets} />
          <Sign text={textOf(question.right)} side="right" assets={assets} />
        </>
      )}
    </group>
  );
}

/* トロッコと乗っている人 -------------------------------------------------- */

export interface RiderView {
  id: string;
  avatar: AvatarConfig;
  pose: Pose;
  signal: () => EmoteSignal | undefined;
  /** 投げ出されたときの飛び方。 */
  fling: { vx: number; vy: number; vz: number; spin: number };
  /** 前後の立ち位置（同じ側に寄っても重ならないように、人ごとにずらす）。 */
  lane: number;
}

/** トロッコの半分（真っ二つに割れるので、左右を別に作る）。 */
function CartHalf({ side, assets }: { side: -1 | 1; assets: TrackAssets }) {
  const wheels = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!wheels.current) return;
    for (const wheel of wheels.current.children) wheel.rotation.x -= Math.min(dt, 0.1) * 8;
  });
  const x = side * 0.65;
  return (
    <group>
      <mesh material={assets.cart} position={[x, 0.1, 0]}>
        <boxGeometry args={[1.3, 0.12, 1.8]} />
      </mesh>
      <mesh material={assets.cart} position={[side * 1.27, 0.45, 0]}>
        <boxGeometry args={[0.1, 0.7, 1.8]} />
      </mesh>
      {[-0.86, 0.86].map((z) => (
        <mesh key={z} material={assets.cart} position={[x, 0.45, z]}>
          <boxGeometry args={[1.3, 0.7, 0.1]} />
        </mesh>
      ))}
      {[-0.86, 0.86].map((z) => (
        <mesh key={`b${z}`} material={assets.band} position={[x, 0.78, z]}>
          <boxGeometry args={[1.34, 0.07, 0.14]} />
        </mesh>
      ))}
      <group ref={wheels}>
        {[-0.55, 0.55].map((z) => (
          <mesh
            key={z}
            material={assets.band}
            position={[side * 0.55, -0.05, z]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[0.2, 0.2, 0.12, 14]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

const CART_FLOOR = 0.16;

function Cart({
  motion,
  assets,
  riders,
  lanterns,
  maxLanterns,
}: {
  motion: Motion;
  assets: TrackAssets;
  riders: RiderView[];
  lanterns: number;
  maxLanterns: number;
}) {
  const cart = useRef<THREE.Group>(null);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const riderGroups = useRef(new Map<string, THREE.Group>());
  useFrame(() => {
    if (!cart.current || !left.current || !right.current) return;
    const m = motion;
    cart.current.position.set(m.cartX, 0.22 + m.cartY, 0);
    cart.current.rotation.set(-m.pitch, m.yaw, m.roll);
    // 真っ二つ：左右に離れて、ひっくり返る。
    left.current.position.x = -m.split * 1.3;
    left.current.rotation.set(m.split * 0.4, 0, m.split * 0.9);
    right.current.position.x = m.split * 1.3;
    right.current.rotation.set(-m.split * 0.3, 0, -m.split * 0.9);
    // 投げ出される（ぶつかった・落ちたあと）。
    const since = m.crashAt ?? m.splashAt;
    const k = since === null ? 0 : (performance.now() - since) / 1000;
    for (const rider of riders) {
      const group = riderGroups.current.get(rider.id);
      if (!group) continue;
      if (k <= 0) {
        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);
        continue;
      }
      const f = rider.fling;
      const scale = m.crashAt !== null ? 1 : 0.35;
      group.position.set(
        f.vx * k * scale,
        Math.max(MAGMA_Y - 2 - m.cartY, (f.vy * k - 4.9 * k * k) * scale),
        f.vz * k * scale,
      );
      group.rotation.set(f.spin * k * scale, 0, f.spin * 0.6 * k * scale);
    }
  });
  return (
    <group ref={cart}>
      <group ref={left}>
        <CartHalf side={-1} assets={assets} />
      </group>
      <group ref={right}>
        <CartHalf side={1} assets={assets} />
      </group>
      <CartLanterns lit={lanterns} total={maxLanterns} />
      <group position={[0, CART_FLOOR, 0]} scale={0.82}>
        {riders.map((rider) => (
          <group
            key={rider.id}
            ref={(element) => {
              if (element) riderGroups.current.set(rider.id, element);
              else riderGroups.current.delete(rider.id);
            }}
          >
            <Avatar config={rider.avatar} pose={rider.pose} signal={rider.signal} />
          </group>
        ))}
      </group>
    </group>
  );
}

/* 爆発・しぶき・宝箱 ------------------------------------------------------ */

/** 岩に激突：光って、破片が飛び、煙がもくもく。 */
function Explosion({ motion, assets }: { motion: Motion; assets: TrackAssets }) {
  const group = useRef<THREE.Group>(null);
  const flash = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const debris = useRef<THREE.InstancedMesh>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const flashMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, depthWrite: false }),
    [],
  );
  const smokeMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#4a4244',
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      flashMaterial.dispose();
      smokeMaterial.dispose();
    },
    [flashMaterial, smokeMaterial],
  );
  const pieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, index) => ({
        vx: Math.cos(index * 2.4) * (2 + (index % 5)),
        vy: 4 + (index % 7),
        vz: 1 + (index % 4),
        spin: 3 + (index % 6),
      })),
    [],
  );
  const puffs = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => ({
        x: Math.cos(index * 1.7) * 1.2,
        z: Math.sin(index * 1.7) * 0.8,
        delay: index * 0.05,
      })),
    [],
  );
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const quaternion = useMemo(() => new THREE.Quaternion(), []);
  const euler = useMemo(() => new THREE.Euler(), []);
  const position = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (!group.current || !flash.current || !light.current || !debris.current || !smoke.current)
      return;
    const at = motion.crashAt;
    group.current.visible = at !== null;
    if (at === null) return;
    const k = (performance.now() - at) / 1000;
    const f = Math.max(0, 1 - k / 0.35);
    flash.current.scale.setScalar(0.4 + Math.min(k, 0.35) * 5);
    flashMaterial.opacity = f;
    light.current.intensity = f * 60;
    pieces.forEach((piece, index) => {
      position.set(piece.vx * k, 0.8 + piece.vy * k - 4.9 * k * k, piece.vz * k);
      euler.set(piece.spin * k, piece.spin * 0.7 * k, 0);
      quaternion.setFromEuler(euler);
      scale.setScalar(position.y < MAGMA_Y ? 0 : 1);
      matrix.compose(position, quaternion, scale);
      debris.current!.setMatrixAt(index, matrix);
    });
    debris.current.instanceMatrix.needsUpdate = true;
    puffs.forEach((puff, index) => {
      const t = Math.max(0, k - puff.delay);
      const size = t > 0 ? Math.min(1.6, 0.35 + t * 0.8) : 0;
      position.set(puff.x * (1 + t * 0.6), 0.8 + t * 1.8, puff.z * (1 + t * 0.6) - t * 0.8);
      scale.setScalar(t < 2.6 ? size : 0);
      matrix.compose(position, quaternion.identity(), scale);
      smoke.current!.setMatrixAt(index, matrix);
    });
    smoke.current.instanceMatrix.needsUpdate = true;
    smokeMaterial.opacity = Math.max(0, 0.75 - k * 0.3);
  });
  return (
    <group ref={group} position={[0, 0.4, -2]} visible={false}>
      <mesh ref={flash} material={flashMaterial}>
        <sphereGeometry args={[1, 20, 14]} />
      </mesh>
      <pointLight ref={light} color="#ffb04a" intensity={0} distance={18} decay={1.5} />
      <instancedMesh ref={debris} args={[undefined, assets.cart, 24]}>
        <boxGeometry args={[0.28, 0.12, 0.4]} />
      </instancedMesh>
      <instancedMesh ref={smoke} args={[undefined, smokeMaterial, 12]}>
        <sphereGeometry args={[1, 12, 10]} />
      </instancedMesh>
    </group>
  );
}

/** マグマに落ちたときの、しぶき。 */
function Splash({ motion }: { motion: Motion }) {
  const group = useRef<THREE.Group>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffb347' }), []);
  useEffect(() => () => material.dispose(), [material]);
  const seeds = useMemo(
    () =>
      Array.from({ length: 30 }, (_, index) => ({
        angle: index * 0.9,
        speed: 2 + (index % 5),
        up: 4 + (index % 6),
      })),
    [],
  );
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    if (!group.current || !drops.current) return;
    const at = motion.splashAt;
    group.current.visible = at !== null;
    if (at === null) return;
    const k = (performance.now() - at) / 1000;
    group.current.position.set(motion.cartX, MAGMA_Y, -2);
    seeds.forEach((seed, index) => {
      const y = seed.up * k - 4.9 * k * k;
      const size = y < 0 ? 0 : 0.18;
      matrix.makeScale(size, size, size);
      matrix.setPosition(
        Math.cos(seed.angle) * seed.speed * k,
        y,
        Math.sin(seed.angle) * seed.speed * k,
      );
      drops.current!.setMatrixAt(index, matrix);
    });
    drops.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group ref={group} visible={false}>
      <instancedMesh ref={drops} args={[undefined, material, 30]}>
        <sphereGeometry args={[1, 8, 6]} />
      </instancedMesh>
    </group>
  );
}

/** ゴールの宝箱。止まると、ふたが開いて光があふれる。 */
function Chest({ motion, assets }: { motion: Motion; assets: TrackAssets }) {
  const group = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const glow = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    if (!group.current || !lid.current || !glow.current) return;
    group.current.visible = motion.chestZ !== null;
    if (motion.chestZ === null) return;
    group.current.position.set(0, 0, motion.chestZ);
    lid.current.rotation.x = -motion.chestOpen * 1.9;
    glow.current.intensity = motion.chestOpen * (14 + Math.sin(clock.elapsedTime * 6) * 3);
  });
  return (
    <group ref={group} visible={false}>
      <mesh material={assets.darkWood} position={[0, -0.1, 0]}>
        <boxGeometry args={[3.4, 0.2, 2.6]} />
      </mesh>
      <mesh material={assets.chest} position={[0, 0.45, 0]}>
        <boxGeometry args={[1.6, 0.9, 1.1]} />
      </mesh>
      <mesh material={assets.gold} position={[0, 0.45, 0]}>
        <boxGeometry args={[1.64, 0.14, 1.14]} />
      </mesh>
      <group ref={lid} position={[0, 0.9, -0.55]}>
        <mesh material={assets.chest} position={[0, 0.2, 0.55]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.55, 0.55, 1.6, 20, 1, false, 0, Math.PI]} />
        </mesh>
        <mesh material={assets.gold} position={[0, 0.02, 1.1]}>
          <boxGeometry args={[0.26, 0.3, 0.08]} />
        </mesh>
      </group>
      <pointLight ref={glow} position={[0, 1.4, 0]} color="#ffd36b" intensity={0} distance={10} />
    </group>
  );
}

/* カメラ -------------------------------------------------------------------- */

function CameraRig({ motion }: { motion: Motion }) {
  const { camera, size } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const aspect = size.width / Math.max(1, size.height);
    // 縦長の画面では少し引いて、トロッコ全体を入れる。
    const back = aspect < 0.8 ? 8.6 : 6.8;
    const shake = motion.shake;
    const x = THREE.MathUtils.lerp(camera.position.x, motion.cartX * 0.7, 1 - Math.exp(-3 * dt));
    camera.position.set(
      x + Math.sin(clock.elapsedTime * 55) * shake,
      4.4 + (aspect < 0.8 ? 1.2 : 0) + Math.cos(clock.elapsedTime * 47) * shake,
      back,
    );
    // マグマへ落ちるときは、トロッコを追って下を見る。
    const falling = motion.falling ? Math.min(0, motion.cartY) : 0;
    camera.position.y += falling * 0.35;
    target.set(motion.cartX * 0.85, Math.max(MAGMA_Y, falling) + 0.5, falling < 0 ? -3 : -7);
    camera.lookAt(target);
    const lens = camera as THREE.PerspectiveCamera;
    const fov = 55 + motion.boost * 16;
    if (Math.abs(lens.fov - fov) > 0.05) {
      lens.fov = fov;
      lens.updateProjectionMatrix();
    }
  });
  return null;
}

/* ぜんぶ -------------------------------------------------------------------- */

export function TrolleyScene({
  state,
  serverNow,
  motion,
  riders,
  tilt,
  embers,
}: {
  state: trolley.TrolleyState;
  serverNow: () => number;
  motion: Motion;
  riders: RiderView[];
  tilt: () => number;
  /** 火の粉の数（重い端末では減らす）。 */
  embers: number;
}) {
  const assets = useTrackAssets();
  return (
    <>
      <MotionDriver state={state} serverNow={serverNow} motion={motion} tilt={tilt} />
      <color attach="background" args={['#1a0d0a']} />
      <fog attach="fog" args={['#2a120b', 18, 78]} />
      <hemisphereLight args={['#7a6a8a', '#ff6a2a', 0.9]} />
      <directionalLight position={[3, 8, 6]} intensity={0.7} color="#ffe2c4" />
      <pointLight position={[0, -1, -6]} color="#ff6a1f" intensity={30} distance={30} decay={1.4} />
      <CameraRig motion={motion} />
      <Magma motion={motion} />
      <RockWalls motion={motion} />
      <Embers motion={motion} count={embers} />
      <MineArches motion={motion} assets={assets} />
      <MainTrack motion={motion} assets={assets} />
      <Fork motion={motion} assets={assets} question={state.question} />
      <Chest motion={motion} assets={assets} />
      <Cart
        motion={motion}
        assets={assets}
        riders={riders}
        lanterns={state.lanterns}
        maxLanterns={state.maxLanterns}
      />
      <Explosion motion={motion} assets={assets} />
      <Splash motion={motion} />
    </>
  );
}
