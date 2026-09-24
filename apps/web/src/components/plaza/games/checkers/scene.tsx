import { type AvatarConfig, checkers } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { Avatar, type EmoteSignal } from '../../avatar/Avatar';
import { toon } from '../../palette';
import type { DisplayPiece } from './pieces';

type Color = checkers.Color;

/** 盤の厚み。盤の上が y=0、床が y=-BOARD_HEIGHT。 */
export const BOARD_HEIGHT = 0.34;
const HOP_SECONDS = 0.34;
const PIECE_HEIGHT = 0.18;
const FLOOR = -BOARD_HEIGHT;

/** マスの真ん中（盤の上）。黒の陣地（下の段）が z の正の側。 */
export function squareCenter(index: number): THREE.Vector3 {
  return new THREE.Vector3(checkers.colOf(index) - 3.5, 0, checkers.rowOf(index) - 3.5);
}

/** 取られたコマの山。取った人の側の、右手に積む。 */
function pileBase(captured: Color): THREE.Vector3 {
  return captured === 'white'
    ? new THREE.Vector3(3.9, FLOOR, 5.75)
    : new THREE.Vector3(-3.9, FLOOR, -5.75);
}

/** 遊ぶ2人が立つ場所（盤の手前の左）。 */
export function standSpot(color: Color): { x: number; z: number; r: number } {
  const x = color === 'black' ? -3.6 : 3.6;
  const z = color === 'black' ? 5.8 : -5.8;
  return { x, z, r: Math.atan2(-x, -z) };
}

/* 見た目の部品 ------------------------------------------------------------ */

function boardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const size = 64;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 1 ? '#7e9f6c' : '#f5ead3';
      ctx.fillRect(col * size, row * size, size, size);
      // マスのふちに、ほんのり影。
      ctx.strokeStyle = 'rgba(40, 50, 30, 0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(col * size + 1, row * size + 1, size - 2, size - 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 丸みとみぞのある、チェッカーのコマの形。 */
function pieceGeometry(): THREE.LatheGeometry {
  const points = [
    [0, 0],
    [0.36, 0],
    [0.4, 0.035],
    [0.4, 0.145],
    [0.365, PIECE_HEIGHT],
    [0.3, PIECE_HEIGHT],
    [0.28, 0.165],
    [0.23, 0.165],
    [0.21, PIECE_HEIGHT],
    [0, PIECE_HEIGHT],
  ].map(([x, y]) => new THREE.Vector2(x!, y!));
  return new THREE.LatheGeometry(points, 32);
}

export interface SceneAssets {
  piece: THREE.LatheGeometry;
  black: THREE.MeshToonMaterial;
  white: THREE.MeshToonMaterial;
  gold: THREE.MeshToonMaterial;
}

export function useAssets(): SceneAssets {
  const assets = useMemo(
    () => ({
      piece: pieceGeometry(),
      black: toon('#2e2a35'),
      white: toon('#fbf6ec'),
      gold: toon('#f3c24f'),
    }),
    [],
  );
  useEffect(
    () => () => {
      assets.piece.dispose();
      assets.black.dispose();
      assets.white.dispose();
      assets.gold.dispose();
    },
    [assets],
  );
  return assets;
}

export function Board() {
  const assets = useMemo(
    () => ({
      top: new THREE.MeshToonMaterial({ map: boardTexture() }),
      frame: toon('#b98a5e'),
      edge: toon('#9c7049'),
      floor: toon('#efe3cf'),
    }),
    [],
  );
  useEffect(
    () => () => {
      assets.top.map?.dispose();
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  return (
    <group>
      <mesh material={assets.floor} rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR, 0]}>
        <circleGeometry args={[40, 64]} />
      </mesh>
      <mesh material={assets.frame} position={[0, -BOARD_HEIGHT / 2 - 0.001, 0]}>
        <boxGeometry args={[9.1, BOARD_HEIGHT, 9.1]} />
      </mesh>
      <mesh material={assets.edge} position={[0, FLOOR + 0.02, 0]}>
        <boxGeometry args={[9.3, 0.04, 9.3]} />
      </mesh>
      <mesh material={assets.top} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <planeGeometry args={[8, 8]} />
      </mesh>
    </group>
  );
}

/** 王の冠。なったときは上からふってきて、はずむ。 */
function Crown({ assets, dropAt }: { assets: SceneAssets; dropAt: number | null }) {
  const group = useRef<THREE.Group>(null);
  const points = useMemo(
    () => Array.from({ length: 5 }, (_, index) => (index / 5) * Math.PI * 2),
    [],
  );
  useFrame(({ clock }) => {
    if (!group.current) return;
    let y = PIECE_HEIGHT + 0.02;
    let scale = 1;
    if (dropAt !== null) {
      const t = (performance.now() - dropAt) / 1000;
      if (t < 0) {
        group.current.visible = false;
        return;
      }
      // ふってきて、2回はずむ。
      const fall = Math.max(0, 1 - t / 0.35);
      const bounce =
        t > 0.35 ? Math.abs(Math.sin((t - 0.35) * 9)) * Math.exp(-(t - 0.35) * 5) * 0.35 : 0;
      y += fall * fall * 1.4 + bounce;
      scale = 1 + (t < 0.6 ? Math.sin(t * 10) * 0.08 : 0);
    }
    group.current.visible = true;
    group.current.position.y = y;
    group.current.rotation.y = clock.elapsedTime * 0.6;
    group.current.scale.setScalar(scale);
  });
  return (
    <group ref={group}>
      <mesh material={assets.gold} position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.22, 0.24, 0.1, 20, 1, true]} />
      </mesh>
      {points.map((angle) => (
        <mesh
          key={angle}
          material={assets.gold}
          position={[Math.cos(angle) * 0.21, 0.14, Math.sin(angle) * 0.21]}
        >
          <sphereGeometry args={[0.045, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * コマ1個。選ぶと持ち上がってふわふわ浮き、動くとマスからマスへぴょんと跳ねて、
 * 着地で少しつぶれる。取られると盤の外へ転がって、山に積まれる。
 */
export function PieceMesh({
  piece,
  assets,
  lifted,
}: {
  piece: DisplayPiece;
  assets: SceneAssets;
  /** 持ち上げているなら、そのマス。 */
  lifted: number | null;
}) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const lift = useRef(0);
  const at = useRef(new THREE.Vector3());

  useFrame(({ clock }, rawDt) => {
    if (!group.current || !body.current) return;
    const dt = Math.min(rawDt, 0.1);
    const t = (performance.now() - piece.movedAt) / 1000;
    const position = at.current;
    let squash = 0;
    let roll = 0;
    let rollAxis = 0;

    if (piece.square !== null) {
      const route = piece.route;
      const hops = route ? route.length - 1 : 0;
      if (route && t < hops * HOP_SECONDS) {
        const k = t / HOP_SECONDS;
        const index = Math.floor(k);
        const frac = k - index;
        const from = squareCenter(route[index]!);
        const to = squareCenter(route[index + 1]!);
        position.lerpVectors(from, to, easeOut(frac));
        position.y = Math.sin(Math.PI * frac) * 0.75;
        squash = frac < 0.15 ? (0.15 - frac) * 2.4 : 0;
      } else {
        position.copy(squareCenter(lifted ?? piece.square));
        const since = t - hops * HOP_SECONDS;
        // 着地でむにっとつぶれて、戻る。
        if (route && since < 0.3) squash = Math.sin(since * 21) * Math.exp(-since * 9) * 0.5;
      }
    } else if (piece.origin !== null && piece.capturedStep !== null) {
      // 取られた：跳び越されたところで弾かれて、盤の外へ転がる。
      const start = (piece.capturedStep + 0.55) * HOP_SECONDS;
      const from = squareCenter(piece.origin);
      const to = pileBase(piece.color).add(new THREE.Vector3(0, piece.pile * PIECE_HEIGHT, 0));
      const k = Math.min(1, Math.max(0, (t - start) / 0.7));
      position.lerpVectors(from, to, easeOut(k));
      position.y += Math.sin(Math.PI * k) * 1.6 * (1 - k * 0.3);
      roll = k < 1 ? k * Math.PI * 4 : 0;
      rollAxis = Math.atan2(to.x - from.x, to.z - from.z);
    } else {
      position.copy(pileBase(piece.color)).add(new THREE.Vector3(0, piece.pile * PIECE_HEIGHT, 0));
    }

    lift.current = damp(lift.current, lifted !== null ? 1 : 0, 12, dt);
    group.current.position.copy(position);
    group.current.position.y += lift.current * (0.42 + Math.sin(clock.elapsedTime * 4.2) * 0.06);
    group.current.rotation.set(0, rollAxis, 0);
    body.current.rotation.set(roll, 0, lift.current * Math.sin(clock.elapsedTime * 2.1) * 0.12);
    body.current.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
  });

  return (
    <group ref={group}>
      <group ref={body}>
        <mesh
          geometry={assets.piece}
          material={piece.color === 'black' ? assets.black : assets.white}
        />
        {piece.king && piece.square !== null && (
          <Crown
            assets={assets}
            dropAt={
              piece.crownedNow && piece.route
                ? piece.movedAt + (piece.route.length - 1) * HOP_SECONDS * 1000
                : null
            }
          />
        )}
      </group>
    </group>
  );
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/** 光る目印（動かせるコマの足元・行けるマス・取れるコマ・直前の手）。 */
export interface Marks {
  movable: number[];
  targets: number[];
  victims: number[];
  last: number[];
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
      {marks.victims.map((square) => (
        <MarkDisc key={`v-${square}`} square={square} color="#ff7a6b" radius={0.5} ring phase={0} />
      ))}
    </group>
  );
}

/** 遊んでいる2人のアバター。自分の手前の左に立ち、盤のほうを向く。 */
export function Players({
  players,
}: {
  players: { color: Color; avatar: AvatarConfig; signal: () => EmoteSignal | undefined }[];
}) {
  const poses = useMemo(() => {
    const map = new Map<Color, Pose>();
    for (const color of ['black', 'white'] as const) {
      const spot = standSpot(color);
      map.set(color, {
        x: spot.x,
        y: FLOOR,
        z: spot.z,
        r: spot.r,
        speed: 0,
        mode: 0,
        bornAt: 0,
        lift: 0,
      });
    }
    return map;
  }, []);
  return (
    <>
      {players.map((player) => (
        <Avatar
          key={player.color}
          config={player.avatar}
          pose={poses.get(player.color)!}
          signal={player.signal}
        />
      ))}
    </>
  );
}

/**
 * 盤全体（と2人）が画面に収まるように、カメラを引く。
 * 見る向きは自分の色の側から（観戦は黒の側から）。
 */
export function CameraFit({ side, version }: { side: 1 | -1; version: RefObject<number> }) {
  const { camera, size } = useThree();
  const key = useRef('');
  useFrame(() => {
    const next = `${size.width}x${size.height}:${side}`;
    if (key.current === next) return;
    key.current = next;
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.aspect = size.width / Math.max(1, size.height);
    perspective.updateProjectionMatrix();
    // 縦長の画面では真上寄りから見て、盤を縦にも大きく見せる。
    const pitch = ((perspective.aspect < 0.8 ? 62 : 50) * Math.PI) / 180;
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
