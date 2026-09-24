import type { checkers } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { toon } from '../../palette';
import { BoardBase, damp, easeOut, FLOOR, squareCenter } from '../board3d';
import type { DisplayPiece } from './pieces';

type Color = checkers.Color;

const HOP_SECONDS = 0.34;
const PIECE_HEIGHT = 0.18;

/** 取られたコマの山。取った人の側の、右手に積む。 */
function pileBase(captured: Color): THREE.Vector3 {
  return captured === 'white'
    ? new THREE.Vector3(3.9, FLOOR, 5.75)
    : new THREE.Vector3(-3.9, FLOOR, -5.75);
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
  return <BoardBase texture={boardTexture} />;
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
