import type { AvatarConfig } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Pose } from '@/lib/plaza/state';
import { Avatar, type EmoteSignal } from '../avatar/Avatar';
import { soft } from '../look/surface';
import { floorboards, parquet, rail, rug } from './wood';

/**
 * 盤で遊ぶゲーム（チェッカー・チェス）に共通の3Dの部品。
 * マスは 0〜63（上の段から）。「手前の側」（home）が z の正の側で、
 * チェッカーでは黒、チェスでは白がそこに陣取る。
 */

/** 盤の厚み。盤の上が y=0、床が y=-BOARD_HEIGHT。 */
export const BOARD_HEIGHT = 0.34;
export const FLOOR = -BOARD_HEIGHT;

export function squareCenter(index: number): THREE.Vector3 {
  return new THREE.Vector3((index % 8) - 3.5, 0, Math.floor(index / 8) - 3.5);
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** 遊ぶ2人が立つ場所（自分の側から見て、手前の左）。 */
export function standSpot(home: boolean): { x: number; z: number; r: number } {
  const x = home ? -3.6 : 3.6;
  const z = home ? 5.8 : -5.8;
  return { x, z, r: Math.atan2(-x, -z) };
}

/** 角を丸く落とした板。 */
function slab(width: number, height: number, bevel: number): THREE.BufferGeometry {
  return new RoundedBoxGeometry(width, height, width, 3, bevel);
}

/** 床と敷物、寄せ木の盤。盤の2色は、ゲームごとに渡す。 */
export function BoardBase({ pale, deep, frame }: { pale: string; deep: string; frame: string }) {
  const assets = useMemo(() => {
    const boards = floorboards();
    boards.repeat.setScalar(6);
    return {
      top: soft('#ffffff', { map: parquet(pale, deep), roughness: 0.34, bleed: 0 }),
      frame: soft('#ffffff', { map: rail(frame), roughness: 0.4, bleed: 0 }),
      line: soft('#d9ab5c', { roughness: 0.3, metalness: 0.85, bleed: 0 }),
      rug: soft('#ffffff', { map: rug(), roughness: 1, bleed: 0 }),
      floor: soft('#ffffff', { map: boards, roughness: 0.55, bleed: 0 }),
    };
  }, [pale, deep, frame]);
  const shapes = useMemo(
    () => ({ body: slab(9.1, BOARD_HEIGHT - 0.03, 0.07), foot: slab(9.34, 0.1, 0.045) }),
    [],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) {
        material.map?.dispose();
        material.dispose();
      }
    },
    [assets],
  );
  useEffect(
    () => () => {
      for (const shape of Object.values(shapes)) shape.dispose();
    },
    [shapes],
  );
  return (
    <group>
      <mesh
        receiveShadow
        material={assets.floor}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLOOR - 0.03, 0]}
      >
        <circleGeometry args={[40, 64]} />
      </mesh>
      <mesh receiveShadow material={assets.rug} position={[0, FLOOR - 0.016, 0]}>
        <cylinderGeometry args={[8.6, 8.62, 0.03, 96]} />
      </mesh>
      <mesh
        castShadow
        receiveShadow
        geometry={shapes.body}
        material={assets.frame}
        position={[0, -(BOARD_HEIGHT - 0.03) / 2 - 0.001, 0]}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={shapes.foot}
        material={assets.frame}
        position={[0, FLOOR + 0.05, 0]}
      />
      {/* 盤のまわりの、真ちゅうの細い線。 */}
      <mesh material={assets.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0006, 0]}>
        <planeGeometry args={[8.1, 8.1]} />
      </mesh>
      <mesh
        receiveShadow
        material={assets.top}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.0015, 0]}
      >
        <planeGeometry args={[8, 8]} />
      </mesh>
    </group>
  );
}

/** 光る目印（動かせる駒の足元・行けるマス・取れる駒・直前の手・チェック）。 */
export interface Marks {
  movable: number[];
  targets: number[];
  victims: number[];
  last: number[];
  danger?: number[];
}

function MarkDisc({
  square,
  color,
  radius,
  ring,
  phase,
}: {
  square: number;
  color: string;
  radius: number;
  ring?: boolean;
  phase: number;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
    [color],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const pulse = Math.sin(clock.elapsedTime * 4 + phase) * 0.5 + 0.5;
    material.opacity = (ring ? 0.55 : 0.45) + pulse * 0.35;
    mesh.current.scale.setScalar(1 + pulse * 0.08);
  });
  const center = squareCenter(square);
  return (
    <mesh
      ref={mesh}
      material={material}
      position={[center.x, 0.012, center.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      {ring ? (
        <ringGeometry args={[radius * 0.78, radius, 40]} />
      ) : (
        <circleGeometry args={[radius, 40]} />
      )}
    </mesh>
  );
}

export function MarkLayer({ marks }: { marks: Marks }) {
  const lastMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffe38a',
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => lastMaterial.dispose(), [lastMaterial]);
  return (
    <group>
      {marks.last.map((square) => {
        const center = squareCenter(square);
        return (
          <mesh
            key={`last-${square}`}
            material={lastMaterial}
            position={[center.x, 0.006, center.z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[0.96, 0.96]} />
          </mesh>
        );
      })}
      {marks.movable.map((square, index) => (
        <MarkDisc
          key={`m-${square}`}
          square={square}
          color="#ffd35a"
          radius={0.5}
          ring
          phase={index * 0.7}
        />
      ))}
      {marks.targets.map((square, index) => (
        <MarkDisc key={`t-${square}`} square={square} color="#9ae47f" radius={0.32} phase={index} />
      ))}
      {marks.danger?.map((square) => (
        <MarkDisc key={`d-${square}`} square={square} color="#ff5a4e" radius={0.48} phase={0} />
      ))}
      {marks.victims.map((square) => (
        <MarkDisc key={`v-${square}`} square={square} color="#ff7a6b" radius={0.5} ring phase={0} />
      ))}
    </group>
  );
}

/** 遊んでいる2人のアバター。自分の手前の左に立ち、盤のほうを向く。 */
export function BoardPlayers({
  players,
}: {
  players: { home: boolean; avatar: AvatarConfig; signal: () => EmoteSignal | undefined }[];
}) {
  const poses = useMemo(() => {
    const make = (home: boolean): Pose => {
      const spot = standSpot(home);
      return { x: spot.x, y: FLOOR, z: spot.z, r: spot.r, speed: 0, mode: 0, bornAt: 0, lift: 0 };
    };
    return { home: make(true), away: make(false) };
  }, []);
  return (
    <>
      {players.map((player) => (
        <Avatar
          key={player.home ? 'home' : 'away'}
          config={player.avatar}
          pose={player.home ? poses.home : poses.away}
          signal={player.signal}
        />
      ))}
    </>
  );
}

/**
 * 盤全体（と2人）が画面に収まるように、カメラを引く。
 * side は 1 なら手前の側（home）から、-1 なら向こう側から見る。
 */
export function CameraFit({
  side,
  version,
  pitch: angles = { wide: 50, tall: 62 },
}: {
  side: 1 | -1;
  version: RefObject<number>;
  /** 見下ろす角度（度）。横長の画面と、縦長の画面。 */
  pitch?: { wide: number; tall: number };
}) {
  const { camera, size } = useThree();
  const key = useRef('');
  useFrame(() => {
    const next = `${size.width}x${size.height}:${side}:${angles.wide}:${angles.tall}`;
    if (key.current === next) return;
    key.current = next;
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.aspect = size.width / Math.max(1, size.height);
    perspective.updateProjectionMatrix();
    // 縦長の画面では真上寄りから見て、盤を縦にも大きく見せる。
    const pitch = ((perspective.aspect < 0.8 ? angles.tall : angles.wide) * Math.PI) / 180;
    const target = new THREE.Vector3(0, 0, 0.35 * side);
    const points = [
      ...[-4.7, 4.7].flatMap((x) => [-4.7, 4.7].map((z) => new THREE.Vector3(x, 0, z))),
      new THREE.Vector3(-4.1 * side, 1.2, 6.2 * side),
      new THREE.Vector3(4.1 * side, 1.7, -6.2 * side),
    ];
    const place = (distance: number) => {
      camera.position.set(
        0,
        target.y + Math.sin(pitch) * distance,
        target.z + Math.cos(pitch) * distance * side,
      );
      camera.lookAt(target);
      camera.updateMatrixWorld();
    };
    const fits = (distance: number) => {
      place(distance);
      return points.every((point) => {
        const p = point.clone().project(camera);
        // 上と下は、名前札や操作のボタンのぶん空けておく。
        return Math.abs(p.x) < 0.94 && p.y < 0.7 && p.y > -0.74 && p.z < 1;
      });
    };
    let low = 6;
    let high = 60;
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2;
      if (fits(mid)) high = mid;
      else low = mid;
    }
    place(high);
    version.current += 1;
  });
  return null;
}

/** 盤のマスの上に、押せるボタン（DOM）を重ねる。 */
export function SquareProjector({
  buttons,
  version,
}: {
  buttons: RefObject<Map<number, HTMLElement>>;
  version: RefObject<number>;
}) {
  const { camera, size } = useThree();
  const seen = useRef(-1);
  const count = useRef(0);
  useFrame(() => {
    // ボタンが描き直されたとき（数が変わったとき）も置き直す。
    if (seen.current === version.current && count.current === buttons.current.size) return;
    seen.current = version.current;
    count.current = buttons.current.size;
    const project = (point: THREE.Vector3) => {
      const p = point.project(camera);
      return { x: (p.x * 0.5 + 0.5) * size.width, y: (-p.y * 0.5 + 0.5) * size.height };
    };
    for (const [square, element] of buttons.current) {
      const center = squareCenter(square);
      const left = project(center.clone().add(new THREE.Vector3(-0.5, 0, 0)));
      const right = project(center.clone().add(new THREE.Vector3(0.5, 0, 0)));
      const near = project(center.clone().add(new THREE.Vector3(0, 0, 0.5)));
      const far = project(center.clone().add(new THREE.Vector3(0, 0, -0.5)));
      const mid = project(center.clone());
      const width = Math.abs(right.x - left.x);
      const height = Math.abs(near.y - far.y);
      element.style.width = `${width}px`;
      element.style.height = `${height}px`;
      element.style.transform = `translate3d(${mid.x - width / 2}px, ${mid.y - height / 2}px, 0)`;
    }
  });
  return null;
}
