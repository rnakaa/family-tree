import type { chess } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isLight, type SoftMaterial, soft } from '../../look/surface';
import { BoardBase, damp, easeOut, FLOOR, squareCenter } from '../board3d';
import type { DisplayPiece } from './pieces';

type Color = chess.Color;
type PieceType = chess.PieceType;

/* 盤 ---------------------------------------------------------------------- */

export function Board() {
  return <BoardBase pale="#e6c791" deep="#94592f" frame="#5b301a" />;
}

/** 枠の上の a〜h・1〜8。見る側から読めるように、向こう側から見るときは回す。 */
export function Coordinates({ side }: { side: 1 | -1 }) {
  const material = useMemo(() => {
    const canvas = document.createElement('canvas');
    const pixels = 1024;
    canvas.width = pixels;
    canvas.height = pixels;
    const ctx = canvas.getContext('2d')!;
    const unit = pixels / 9.1;
    const margin = (9.1 - 8) / 2;
    ctx.fillStyle = 'rgba(255, 248, 235, 0.92)';
    ctx.font = `600 ${unit * 0.34}px "Noto Sans JP", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (side === -1) {
      ctx.translate(pixels, pixels);
      ctx.rotate(Math.PI);
    }
    for (let i = 0; i < 8; i++) {
      const along = (margin + i + 0.5) * unit;
      const file = side === 1 ? i : 7 - i;
      const rank = side === 1 ? 8 - i : i + 1;
      // 下のふち（手前）に列の文字、左のふちに段の数字。
      ctx.fillText('abcdefgh'[file]!, along, pixels - (margin / 2) * unit);
      ctx.fillText(String(rank), (margin / 2) * unit, along);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  }, [side]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );
  return (
    <mesh material={material} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0022, 0]}>
      <planeGeometry args={[9.1, 9.1]} />
    </mesh>
  );
}

/* 駒の形 ------------------------------------------------------------------ */

/** ろくろで挽いた形。角を何度か切り落として、なめらかな丸みにする。 */
function lathe(points: number[][]): THREE.BufferGeometry {
  let line = points.map(([x, y]) => new THREE.Vector2(x!, y!));
  for (let round = 0; round < (isLight() ? 1 : 2); round++)
    line = [
      line[0]!,
      ...line
        .slice(1)
        .flatMap((point, i) => [
          line[i]!.clone().lerp(point, 0.2),
          line[i]!.clone().lerp(point, 0.8),
        ]),
      line.at(-1)!,
    ];
  return new THREE.LatheGeometry(line, isLight() ? 24 : 36);
}

const BASE = [
  [0, 0],
  [0.34, 0],
  [0.36, 0.045],
  [0.34, 0.085],
  [0.28, 0.105],
];

function at(geometry: THREE.BufferGeometry, x: number, y: number, z = 0): THREE.BufferGeometry {
  geometry.translate(x, y, z);
  return geometry;
}

/** 形をくっつけて1つにする（面の数をそろえるため、索引なしにしてから）。 */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const geometry = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    }
    return geometry;
  });
  const merged = mergeGeometries(flat)!;
  merged.computeBoundingSphere();
  return merged;
}

/** 馬の頭の横顔（右向き）。 */
function knightHead(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.2, 0.16);
  shape.quadraticCurveTo(-0.26, 0.5, -0.14, 0.82);
  shape.quadraticCurveTo(-0.08, 0.95, -0.02, 0.98);
  shape.lineTo(0.03, 0.88);
  shape.quadraticCurveTo(0.2, 0.82, 0.31, 0.62);
  shape.quadraticCurveTo(0.35, 0.52, 0.26, 0.5);
  shape.quadraticCurveTo(0.14, 0.5, 0.06, 0.44);
  shape.quadraticCurveTo(0.2, 0.3, 0.22, 0.16);
  shape.lineTo(-0.2, 0.16);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -0.1);
  return geometry;
}

function pieceGeometry(type: PieceType): THREE.BufferGeometry {
  switch (type) {
    case 'p':
      return merge([
        lathe([
          ...BASE,
          [0.2, 0.14],
          [0.13, 0.34],
          [0.21, 0.38],
          [0.22, 0.41],
          [0.12, 0.45],
          [0, 0.45],
        ]),
        at(new THREE.SphereGeometry(0.17, 20, 14), 0, 0.58),
      ]);
    case 'r': {
      const merlons = [0, 1, 2, 3].map((index) => {
        const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
        const box = new RoundedBoxGeometry(0.14, 0.13, 0.14, 2, 0.025);
        box.rotateY(-angle);
        return at(box, Math.cos(angle) * 0.2, 0.79, Math.sin(angle) * 0.2);
      });
      return merge([
        lathe([
          ...BASE,
          [0.26, 0.14],
          [0.22, 0.2],
          [0.2, 0.58],
          [0.28, 0.63],
          [0.28, 0.74],
          [0.17, 0.74],
          [0.17, 0.7],
          [0, 0.7],
        ]),
        ...merlons,
      ]);
    }
    case 'b': {
      const head = new THREE.SphereGeometry(0.16, 20, 16);
      head.scale(1, 1.35, 1);
      return merge([
        lathe([
          ...BASE,
          [0.24, 0.14],
          [0.16, 0.22],
          [0.12, 0.52],
          [0.21, 0.56],
          [0.12, 0.6],
          [0, 0.6],
        ]),
        at(head, 0, 0.77),
        at(new THREE.SphereGeometry(0.055, 12, 10), 0, 1.0),
      ]);
    }
    case 'n':
      return merge([lathe([...BASE, [0.27, 0.14], [0.24, 0.2], [0, 0.2]]), knightHead()]);
    case 'q': {
      const beads = Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * Math.PI * 2;
        return at(
          new THREE.SphereGeometry(0.045, 10, 8),
          Math.cos(angle) * 0.19,
          0.95,
          Math.sin(angle) * 0.19,
        );
      });
      return merge([
        lathe([
          ...BASE,
          [0.26, 0.14],
          [0.18, 0.22],
          [0.13, 0.6],
          [0.22, 0.64],
          [0.14, 0.68],
          [0.2, 0.92],
          [0.12, 0.95],
          [0, 0.94],
        ]),
        ...beads,
        at(new THREE.SphereGeometry(0.075, 14, 10), 0, 1.02),
      ]);
    }
    case 'k':
      return merge([
        lathe([
          ...BASE,
          [0.27, 0.14],
          [0.19, 0.22],
          [0.14, 0.66],
          [0.23, 0.7],
          [0.15, 0.74],
          [0.21, 0.97],
          [0.1, 1.0],
          [0, 1.0],
        ]),
        at(new RoundedBoxGeometry(0.08, 0.28, 0.08, 2, 0.025), 0, 1.12),
        at(new RoundedBoxGeometry(0.2, 0.08, 0.08, 2, 0.025), 0, 1.14),
      ]);
  }
}

export interface ChessAssets {
  shapes: Record<PieceType, THREE.BufferGeometry>;
  white: SoftMaterial;
  black: SoftMaterial;
  eyeDark: THREE.MeshBasicMaterial;
  eyeLight: THREE.MeshBasicMaterial;
  eye: THREE.SphereGeometry;
}

export function useChessAssets(): ChessAssets {
  const assets = useMemo<ChessAssets>(
    () => ({
      shapes: {
        p: pieceGeometry('p'),
        n: pieceGeometry('n'),
        b: pieceGeometry('b'),
        r: pieceGeometry('r'),
        q: pieceGeometry('q'),
        k: pieceGeometry('k'),
      },
      white: soft('#efd9ae', { roughness: 0.32, bleed: 0.1, grain: true }),
      black: soft('#4a2a20', { roughness: 0.28, bleed: 0.1, grain: true }),
      eyeDark: new THREE.MeshBasicMaterial({ color: '#2a2230' }),
      eyeLight: new THREE.MeshBasicMaterial({ color: '#fff8ee' }),
      eye: new THREE.SphereGeometry(0.035, 10, 8),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const shape of Object.values(assets.shapes)) shape.dispose();
      assets.white.dispose();
      assets.black.dispose();
      assets.eyeDark.dispose();
      assets.eyeLight.dispose();
      assets.eye.dispose();
    },
    [assets],
  );
  return assets;
}

/* 駒の動き ---------------------------------------------------------------- */

const SCALE = 0.92;

/** 取られた駒が並ぶ場所。取った人の側に、横一列（あふれたら2列目）。 */
function pileSpot(captured: Color, index: number): THREE.Vector3 {
  const col = index % 8;
  const row = Math.floor(index / 8);
  return captured === 'black'
    ? new THREE.Vector3(-0.9 + col * 0.62, FLOOR, 5.1 + row * 0.62)
    : new THREE.Vector3(0.9 - col * 0.62, FLOOR, -5.1 - row * 0.62);
}

function moveSeconds(from: number, to: number): number {
  const a = squareCenter(from);
  const b = squareCenter(to);
  return 0.32 + Math.min(0.35, a.distanceTo(b) * 0.05);
}

/**
 * 駒1個。選ぶと持ち上がってふわふわ浮き、動くとぴょんと弧を描いて移る（ナイトは高く跳ぶ）。
 * 取られると、ころんと倒れて盤の外へ転がり、横に並ぶ。チェックされたキングは、ぷるぷる震える。
 */
export function ChessPieceMesh({
  piece,
  assets,
  lifted,
  trembling,
  facing,
}: {
  piece: DisplayPiece;
  assets: ChessAssets;
  lifted: boolean;
  trembling: boolean;
  /** 白は向こう（-z）、黒は手前（+z）を向く。 */
  facing: number;
}) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const lift = useRef(0);
  const position = useRef(new THREE.Vector3());

  useFrame(({ clock }, rawDt) => {
    if (!group.current || !body.current || !mesh.current) return;
    const dt = Math.min(rawDt, 0.1);
    const t = (performance.now() - piece.movedAt) / 1000 - piece.delay;
    const p = position.current;
    let squash = 0;
    let tilt = 0;
    let scale = SCALE;
    let shape: PieceType = piece.type;

    if (piece.square !== null) {
      const duration = piece.from !== null ? moveSeconds(piece.from, piece.square) : 0;
      if (piece.from !== null && t < duration) {
        const k = Math.max(0, t) / duration;
        p.lerpVectors(squareCenter(piece.from), squareCenter(piece.square), easeOut(k));
        const height = piece.type === 'n' ? 1.1 : 0.45;
        p.y = Math.sin(Math.PI * k) * height;
        tilt = Math.sin(Math.PI * k) * 0.25;
        // 昇格するポーンは、着くまではポーンのまま。
        if (piece.promoted) shape = 'p';
      } else {
        p.copy(squareCenter(piece.square));
        const since = t - duration;
        if (piece.from !== null && since < 0.35) {
          squash = Math.sin(since * 20) * Math.exp(-since * 9) * 0.35;
          // 昇格した駒は、ぽんっと大きくなって現れる。
          if (piece.promoted)
            scale = SCALE * (1 + Math.sin(Math.min(1, since / 0.35) * Math.PI) * 0.35);
        }
      }
    } else if (piece.from !== null) {
      // 取られた：ころんと倒れて、盤の外へ。
      const start = 0.22;
      const to = pileSpot(piece.color, piece.pile);
      const k = Math.min(1, Math.max(0, (t - start) / 0.75));
      p.lerpVectors(squareCenter(piece.from), to, easeOut(k));
      p.y += Math.sin(Math.PI * k) * 1.3;
      tilt = Math.min(1, Math.max(0, (t - start) / 0.2)) * (1 - k) * 1.4;
      scale = SCALE * (1 - k * 0.2);
    } else {
      p.copy(pileSpot(piece.color, piece.pile));
      scale = SCALE * 0.8;
    }

    if (mesh.current.geometry !== assets.shapes[shape])
      mesh.current.geometry = assets.shapes[shape];
    lift.current = damp(lift.current, lifted ? 1 : 0, 12, dt);
    const time = clock.elapsedTime;
    group.current.position.copy(p);
    group.current.position.y += lift.current * (0.45 + Math.sin(time * 4.2) * 0.06);
    const shiver = trembling ? Math.sin(time * 38) * 0.06 : 0;
    body.current.rotation.set(tilt, 0, lift.current * Math.sin(time * 2.1) * 0.12 + shiver);
    body.current.scale.set(
      scale * (1 + squash * 0.4),
      scale * (1 - squash),
      scale * (1 + squash * 0.4),
    );
  });

  const material = piece.color === 'white' ? assets.white : assets.black;
  return (
    <group ref={group}>
      <group ref={body}>
        <group rotation={[0, facing, 0]}>
          <mesh
            ref={mesh}
            castShadow
            receiveShadow
            geometry={assets.shapes[piece.type]}
            material={material}
          />
          {piece.type === 'n' &&
            [-1, 1].map((sideZ) => (
              <mesh
                key={sideZ}
                geometry={assets.eye}
                material={piece.color === 'white' ? assets.eyeDark : assets.eyeLight}
                position={[0.12, 0.74, sideZ * 0.15]}
              />
            ))}
        </group>
      </group>
    </group>
  );
}
