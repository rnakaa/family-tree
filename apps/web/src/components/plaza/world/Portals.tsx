import {
  type BuildingId,
  buildings,
  type Circle,
  type PortalId,
  portals,
} from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import * as m from '@/paraglide/messages.js';
import { type PlazaPalette, toon } from '../palette';

/* 絵を描く小道具 ---------------------------------------------------------- */

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // 書体の読み込みが終わったら描き直す（看板の文字）。
  void document.fonts?.ready.then(() => {
    ctx.clearRect(0, 0, width, height);
    draw(ctx);
    texture.needsUpdate = true;
  });
  return texture;
}

function checkerTexture(cells = 8): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    const size = 256 / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#f7f3ea' : '#2b2730';
        ctx.fillRect(x * size, y * size, size, size);
      }
    }
  });
}

/** 看板：木の板に文字。 */
function signTexture(text: string, background: string, color: string): THREE.CanvasTexture {
  return canvasTexture(512, 160, (ctx) => {
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(4, 4, 504, 152, 36);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '600 82px "Noto Sans JP", "Hiragino Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 86, 470);
  });
}

/** アーチ形（下が四角、上が半円）の面。uv は 0〜1 にそろえる。 */
function archGeometry(width: number, height: number): THREE.ShapeGeometry {
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, Math.PI, false);
  shape.lineTo(-r, 0);
  const geometry = new THREE.ShapeGeometry(shape, 24);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (position.getX(i) + r) / width, position.getY(i) / height);
  }
  return geometry;
}

export function Sign({
  text,
  position,
  width = 1.7,
  background = '#fff7e8',
  color = '#4b3a2a',
}: {
  text: string;
  position: [number, number, number];
  width?: number;
  background?: string;
  color?: string;
}) {
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({ map: signTexture(text, background, color), transparent: true }),
    [text, background, color],
  );
  useEffect(() => () => material.map?.dispose(), [material]);
  return (
    <mesh position={position} material={material}>
      <planeGeometry args={[width, width * 0.3125]} />
    </mesh>
  );
}

/* 入口ごとの形 ------------------------------------------------------------ */

/** チェッカー：白黒の市松模様の扉がある、小さなおうち。 */
function CheckersDoor({ palette }: { palette: PlazaPalette }) {
  const assets = useMemo(() => {
    const checker = checkerTexture(6);
    const roof = checkerTexture(4);
    roof.wrapS = THREE.RepeatWrapping;
    roof.wrapT = THREE.RepeatWrapping;
    roof.repeat.set(2, 1);
    return {
      wall: toon('#fbf7ef'),
      trim: toon(palette.stone[0]),
      door: new THREE.MeshToonMaterial({ map: checker }),
      roof: new THREE.MeshToonMaterial({ map: roof }),
      knob: toon('#e0b64a'),
      white: toon('#f7f3ea'),
      black: toon('#2b2730'),
      doorShape: archGeometry(1.25, 2.1),
    };
  }, [palette]);
  const pieces = [0, 1, 2, 3];
  return (
    <group>
      <mesh material={assets.wall} position={[0, 1.35, -0.25]}>
        <boxGeometry args={[2.6, 2.7, 1.9]} />
      </mesh>
      <mesh material={assets.roof} position={[0, 3.35, -0.25]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[2.2, 1.4, 4]} />
      </mesh>
      <mesh material={assets.door} geometry={assets.doorShape} position={[0, 0.02, 0.71]} />
      <mesh material={assets.trim} position={[0, 0.06, 0.95]}>
        <boxGeometry args={[1.7, 0.12, 0.6]} />
      </mesh>
      <mesh material={assets.knob} position={[0.38, 1.0, 0.76]}>
        <sphereGeometry args={[0.07, 12, 10]} />
      </mesh>
      <Sign text={m.game_checkers()} position={[0, 2.45, 0.72]} width={1.5} />
      {/* 横に積んだコマ */}
      {pieces.map((index) => (
        <mesh
          key={index}
          material={index % 2 === 0 ? assets.black : assets.white}
          position={[1.65, 0.08 + index * 0.13, 0.85]}
        >
          <cylinderGeometry args={[0.3, 0.3, 0.12, 24]} />
        </mesh>
      ))}
      <mesh material={assets.white} position={[-1.6, 0.35, 0.9]} rotation={[0.3, 0, 0.9]}>
        <cylinderGeometry args={[0.34, 0.34, 0.13, 24]} />
      </mesh>
    </group>
  );
}

/** チェス：ルーク（城）の塔の門と、ナイトとポーンの像。 */
function ChessGate({ palette }: { palette: PlazaPalette }) {
  const assets = useMemo(() => {
    const pawn = new THREE.LatheGeometry(
      [
        [0, 0],
        [0.42, 0],
        [0.42, 0.12],
        [0.3, 0.2],
        [0.18, 0.55],
        [0.26, 0.62],
        [0.14, 0.72],
        [0.001, 0.72],
      ].map(([x, y]) => new THREE.Vector2(x!, y!)),
      24,
    );
    return {
      stone: toon('#efe4cf'),
      stoneDark: toon(palette.stone[1]),
      doorway: new THREE.MeshBasicMaterial({ color: '#3a2c24' }),
      ebony: toon('#3a3340'),
      ivory: toon('#fbf7ef'),
      tiles: [toon('#f3ead8'), toon('#8a6a4f')],
      doorShape: archGeometry(1.1, 1.9),
      pawn,
    };
  }, [palette]);
  const merlons = Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2);
  return (
    <group>
      <mesh material={assets.stone} position={[0, 1.6, -0.3]}>
        <cylinderGeometry args={[1.3, 1.4, 3.2, 32]} />
      </mesh>
      <mesh material={assets.stoneDark} position={[0, 3.3, -0.3]}>
        <cylinderGeometry args={[1.5, 1.4, 0.35, 32]} />
      </mesh>
      {merlons.map((angle) => (
        <mesh
          key={angle}
          material={assets.stoneDark}
          position={[Math.sin(angle) * 1.3, 3.72, -0.3 + Math.cos(angle) * 1.3]}
          rotation={[0, angle, 0]}
        >
          <boxGeometry args={[0.5, 0.5, 0.35]} />
        </mesh>
      ))}
      <mesh material={assets.doorway} geometry={assets.doorShape} position={[0, 0.02, 1.04]} />
      <Sign text={m.game_chess()} position={[0, 2.35, 1.03]} width={1.3} />
      {/* 門の前の市松の石畳 */}
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <mesh
          key={index}
          material={assets.tiles[(index + Math.floor(index / 3)) % 2]}
          position={[(index % 3) * 0.7 - 0.7, 0.04, 1.55 + Math.floor(index / 3) * 0.7]}
        >
          <boxGeometry args={[0.7, 0.06, 0.7]} />
        </mesh>
      ))}
      {/* ナイト（左）とポーン（右）の像 */}
      <group position={[-1.9, 0, 0.9]} rotation={[0, 0.5, 0]}>
        <mesh material={assets.ebony} geometry={assets.pawn} scale={[1.1, 0.6, 1.1]} />
        <mesh material={assets.ebony} position={[0, 0.75, 0.02]} rotation={[0.35, 0, 0]}>
          <capsuleGeometry args={[0.2, 0.45, 4, 12]} />
        </mesh>
        <mesh material={assets.ebony} position={[0, 1.1, 0.2]} rotation={[1.1, 0, 0]}>
          <boxGeometry args={[0.3, 0.55, 0.3]} />
        </mesh>
        <mesh material={assets.ebony} position={[0, 1.32, 0.02]} rotation={[-0.3, 0, 0]}>
          <coneGeometry args={[0.08, 0.2, 8]} />
        </mesh>
      </group>
      <group position={[1.9, 0, 0.9]}>
        <mesh material={assets.ivory} geometry={assets.pawn} scale={[1.2, 1.35, 1.2]} />
        <mesh material={assets.ivory} position={[0, 1.1, 0]}>
          <sphereGeometry args={[0.24, 20, 16]} />
        </mesh>
      </group>
    </group>
  );
}

/** トロッコ：山のトンネルへ続く線路と、止まっているトロッコ。奥がマグマで赤く光る。 */
function TrolleyMine() {
  const light = useRef<THREE.PointLight>(null);
  const assets = useMemo(() => {
    const glow = canvasTexture(256, 256, (ctx) => {
      const gradient = ctx.createRadialGradient(128, 190, 10, 128, 170, 170);
      gradient.addColorStop(0, '#ffcf5a');
      gradient.addColorStop(0.25, '#ff7a1f');
      gradient.addColorStop(0.55, '#8a1d0e');
      gradient.addColorStop(1, '#130606');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 256, 256);
    });
    return {
      rock: toon('#9b8b78'),
      moss: toon('#7fae62'),
      wood: toon('#8a5a36'),
      metal: toon('#5b5f68'),
      cart: toon('#b0553a'),
      band: toon('#6d6f78'),
      lamp: new THREE.MeshBasicMaterial({ color: '#ffe3a1' }),
      tunnel: new THREE.MeshBasicMaterial({ map: glow }),
      tunnelShape: archGeometry(2.1, 2.2),
    };
  }, []);
  useFrame(({ clock }) => {
    if (!light.current) return;
    const t = clock.elapsedTime;
    light.current.intensity = 5 + Math.sin(t * 7.3) * 0.8 + Math.sin(t * 13.1) * 0.5;
  });
  const sleepers = Array.from({ length: 11 }, (_, index) => 0.9 + index * 0.5);
  return (
    <group>
      {/* 山 */}
      <mesh material={assets.rock} position={[0, 0.2, -1.1]} scale={[1.25, 0.9, 1]}>
        <sphereGeometry args={[3.1, 28, 20]} />
      </mesh>
      <mesh material={assets.moss} position={[0, 2.35, -1.2]} scale={[1.1, 0.45, 0.95]}>
        <sphereGeometry args={[2.3, 24, 14]} />
      </mesh>
      {/* トンネルの口と、奥の赤い光 */}
      <mesh material={assets.tunnel} geometry={assets.tunnelShape} position={[0, 0.02, 1.62]} />
      <pointLight
        ref={light}
        position={[0, 1, 2.4]}
        color="#ff7a2a"
        intensity={5}
        distance={7}
        decay={1.6}
      />
      {[-1.2, 1.2].map((x) => (
        <mesh key={x} material={assets.wood} position={[x, 1.15, 1.72]}>
          <boxGeometry args={[0.28, 2.3, 0.3]} />
        </mesh>
      ))}
      <mesh material={assets.wood} position={[0, 2.35, 1.72]}>
        <boxGeometry args={[2.9, 0.34, 0.36]} />
      </mesh>
      <Sign
        text={m.game_trolley()}
        position={[0, 2.95, 1.75]}
        width={1.6}
        background="#3b2a20"
        color="#ffd89a"
      />
      {/* 線路 */}
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} material={assets.metal} position={[x, 0.09, 3.4]}>
          <boxGeometry args={[0.07, 0.07, 5.2]} />
        </mesh>
      ))}
      {sleepers.map((z) => (
        <mesh key={z} material={assets.wood} position={[0, 0.04, z]}>
          <boxGeometry args={[1.25, 0.06, 0.22]} />
        </mesh>
      ))}
      {/* トロッコ */}
      <group position={[0, 0.22, 2.7]}>
        <mesh material={assets.cart} position={[0, 0.42, 0]}>
          <boxGeometry args={[1.1, 0.6, 1.4]} />
        </mesh>
        <mesh material={assets.band} position={[0, 0.72, 0]}>
          <boxGeometry args={[1.18, 0.08, 1.48]} />
        </mesh>
        {[-0.42, 0.42].flatMap((x) =>
          [-0.45, 0.45].map((z) => (
            <mesh
              key={`${x}-${z}`}
              material={assets.metal}
              position={[x, 0.08, z]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.16, 0.16, 0.1, 16]} />
            </mesh>
          )),
        )}
      </group>
      {/* ランタン */}
      {[-1.9, 1.9].map((x) => (
        <group key={x} position={[x, 0, 2.2]}>
          <mesh material={assets.wood} position={[0, 0.8, 0]}>
            <boxGeometry args={[0.12, 1.6, 0.12]} />
          </mesh>
          <mesh material={assets.lamp} position={[0, 1.7, 0]}>
            <sphereGeometry args={[0.16, 12, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** みんなの花壇の入口（#45）：花の咲いた生け垣のアーチと、看板。 */
function GardenGate() {
  const assets = useMemo(
    () => ({
      hedge: toon('#5f9f55'),
      flowers: ['#ffb7d0', '#ffd66e', '#ffffff', '#c7a6ff', '#ff8f7a'].map((color) => toon(color)),
      wood: toon('#a77a52'),
      soil: toon('#7a5236'),
      leaf: toon('#6fbf5f'),
    }),
    [],
  );
  useEffect(
    () => () => {
      assets.hedge.dispose();
      assets.wood.dispose();
      assets.soil.dispose();
      assets.leaf.dispose();
      for (const material of assets.flowers) material.dispose();
    },
    [assets],
  );
  // アーチに咲く花（生け垣のまわりに、ぐるりと）。
  const blossoms = useMemo(
    () =>
      Array.from({ length: 16 }, (_, index) => {
        const angle = (index / 15) * Math.PI;
        const side = index % 2 === 0 ? 0.3 : -0.3;
        return {
          position: [Math.cos(angle) * 1.05, 1.45 + Math.sin(angle) * 1.05, side] as [
            number,
            number,
            number,
          ],
          material: assets.flowers[index % assets.flowers.length]!,
        };
      }),
    [assets],
  );
  return (
    <group>
      <mesh material={assets.hedge} position={[0, 1.45, 0]}>
        <torusGeometry args={[1.05, 0.34, 12, 28, Math.PI]} />
      </mesh>
      {[-1.05, 1.05].map((x) => (
        <mesh key={x} material={assets.hedge} position={[x, 0.72, 0]}>
          <boxGeometry args={[0.66, 1.45, 0.66]} />
        </mesh>
      ))}
      {blossoms.map((blossom) => (
        <mesh
          key={blossom.position.join(',')}
          material={blossom.material}
          position={blossom.position}
        >
          <sphereGeometry args={[0.1, 10, 8]} />
        </mesh>
      ))}
      {/* 入口の両わきの、小さな花壇。 */}
      {[-1.9, 1.9].map((x) => (
        <group key={x} position={[x, 0, 0.9]}>
          <mesh material={assets.wood} position={[0, 0.12, 0]}>
            <boxGeometry args={[0.9, 0.24, 0.6]} />
          </mesh>
          <mesh material={assets.soil} position={[0, 0.25, 0]}>
            <boxGeometry args={[0.8, 0.04, 0.5]} />
          </mesh>
          {[-0.25, 0, 0.25].map((dx, index) => (
            <group key={dx} position={[dx, 0.27, 0]}>
              <mesh material={assets.leaf} position={[0, 0.12, 0]}>
                <cylinderGeometry args={[0.015, 0.015, 0.24, 5]} />
              </mesh>
              <mesh
                material={assets.flowers[(index + (x > 0 ? 2 : 0)) % assets.flowers.length]!}
                position={[0, 0.27, 0]}
              >
                <sphereGeometry args={[0.07, 10, 8]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      <mesh material={assets.wood} position={[1.8, 0.5, 1.6]}>
        <boxGeometry args={[0.1, 1, 0.1]} />
      </mesh>
      <Sign text={m.place_garden()} position={[1.8, 1.05, 1.66]} width={1.4} />
    </group>
  );
}

/** 灯台：作り直している釣りゲーム「ディープライン」の入口（#61。いまは準備中）。 */
function Lighthouse() {
  const assets = useMemo(() => {
    const stripes = canvasTexture(64, 256, (ctx) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f7f3ea' : '#e0584a';
        ctx.fillRect(0, i * 32, 64, 32);
      }
    });
    return {
      tower: new THREE.MeshToonMaterial({ map: stripes }),
      red: toon('#d9534a'),
      glass: new THREE.MeshBasicMaterial({ color: '#fff1b8' }),
      door: new THREE.MeshBasicMaterial({ color: '#5b4636' }),
      gallery: toon('#3f4f48'),
      doorShape: archGeometry(0.6, 1.1),
    };
  }, []);
  return (
    <group>
      <mesh material={assets.tower} position={[0, 1.8, -0.2]}>
        <cylinderGeometry args={[0.6, 0.95, 3.6, 24]} />
      </mesh>
      <mesh material={assets.gallery} position={[0, 3.65, -0.2]}>
        <cylinderGeometry args={[0.85, 0.85, 0.1, 24]} />
      </mesh>
      <mesh material={assets.glass} position={[0, 4.0, -0.2]}>
        <cylinderGeometry args={[0.45, 0.45, 0.6, 16]} />
      </mesh>
      <mesh material={assets.red} position={[0, 4.55, -0.2]}>
        <coneGeometry args={[0.6, 0.55, 16]} />
      </mesh>
      <mesh material={assets.door} geometry={assets.doorShape} position={[0, 0.02, 0.71]} />
      <mesh material={assets.gallery} position={[1.5, 0.5, 1.1]}>
        <boxGeometry args={[0.1, 1, 0.1]} />
      </mesh>
      <Sign text={m.game_deep_line()} position={[1.5, 1.05, 1.16]} width={1.4} />
    </group>
  );
}

/** 潜水艇のドック：木の桟橋に、黄色い小さな潜水艇（ディープラインの2人で遊ぶモード、#61）。 */
function SubDock() {
  const assets = useMemo(
    () => ({
      wood: toon('#9a6b45'),
      hull: toon('#f2c230'),
      trim: toon('#3f4f48'),
      glass: new THREE.MeshBasicMaterial({ color: '#9fe3ff' }),
      water: new THREE.MeshBasicMaterial({ color: '#3fa7c9', transparent: true, opacity: 0.85 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  const sub = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (sub.current) sub.current.position.y = 0.75 + Math.sin(clock.elapsedTime * 1.6) * 0.05;
  });
  return (
    <group>
      {/* 水のたまりと桟橋。 */}
      <mesh material={assets.water} position={[0, 0.08, -0.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.5, 32]} />
      </mesh>
      <mesh material={assets.wood} position={[1.45, 0.18, -0.3]}>
        <boxGeometry args={[0.5, 0.16, 2.6]} />
      </mesh>
      {/* 潜水艇（横向き）：胴・窓・塔・プロペラ。 */}
      <group ref={sub} position={[0, 0.75, -0.3]} rotation={[0, Math.PI / 2, 0]}>
        <mesh material={assets.hull} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.45, 0.9, 6, 16]} />
        </mesh>
        <mesh material={assets.hull} position={[0, 0.48, 0.1]}>
          <cylinderGeometry args={[0.18, 0.22, 0.35, 16]} />
        </mesh>
        <mesh material={assets.trim} position={[0, 0.7, 0.1]}>
          <cylinderGeometry args={[0.03, 0.03, 0.3, 8]} />
        </mesh>
        {[-0.35, 0, 0.35].map((x) => (
          <mesh key={x} material={assets.glass} position={[x, 0.06, 0.43]}>
            <circleGeometry args={[0.11, 16]} />
          </mesh>
        ))}
        <mesh material={assets.trim} position={[-0.95, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.16, 0.25, 12]} />
        </mesh>
      </group>
      <mesh material={assets.trim} position={[1.5, 0.5, 1.1]}>
        <boxGeometry args={[0.1, 1, 0.1]} />
      </mesh>
      <Sign text={m.game_subdive()} position={[1.5, 1.05, 1.16]} width={1.4} />
    </group>
  );
}

/** 表に足したばかりのゲームの入口（建物は、あとで作る）。 */
function PlainHut() {
  const assets = useMemo(
    () => ({ wall: toon('#efe4d2'), roof: toon('#b5654a'), door: toon('#6b4a33') }),
    [],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  return (
    <group>
      <mesh material={assets.wall} position={[0, 1, 0]}>
        <boxGeometry args={[2.2, 2, 2.2]} />
      </mesh>
      <mesh material={assets.roof} position={[0, 2.6, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[1.9, 1.2, 4]} />
      </mesh>
      <mesh material={assets.door} position={[0, 0.7, 1.11]}>
        <boxGeometry args={[0.8, 1.4, 0.05]} />
      </mesh>
    </group>
  );
}

const plainHut = () => <PlainHut />;

/** 入口の建物（表に足したばかりのゲームは、ありあわせの小屋、#32）。 */
const models: Partial<Record<PortalId, (palette: PlazaPalette) => ReactNode>> = {
  checkers: (palette) => <CheckersDoor palette={palette} />,
  chess: (palette) => <ChessGate palette={palette} />,
  trolley: () => <TrolleyMine />,
  garden: () => <GardenGate />,
  'deep-line': () => <Lighthouse />,
  subdive: () => <SubDock />,
};

/** 入口の前の、立つ場所の輪。近くに来るとふくらんで光る。 */
function TriggerRing({
  trigger,
  color,
  state,
}: {
  trigger: Circle;
  color: string;
  state: PlazaState;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
    [color],
  );
  const glow = useRef(0);
  useFrame(({ clock }, dt) => {
    if (!mesh.current) return;
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    const inside = !!self && Math.hypot(self.x - trigger.x, self.z - trigger.z) < trigger.r;
    glow.current += ((inside ? 1 : 0) - glow.current) * Math.min(1, dt * 6);
    const pulse = Math.sin(clock.elapsedTime * 2.4) * 0.5 + 0.5;
    mesh.current.scale.setScalar(1 + glow.current * 0.18 + pulse * 0.04);
    material.opacity = 0.35 + pulse * 0.15 + glow.current * 0.45;
  });
  return (
    <mesh
      ref={mesh}
      material={material}
      position={[trigger.x, 0.05, trigger.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[trigger.r * 0.72, trigger.r, 48]} />
    </mesh>
  );
}

/** 広場のまわりの入口（rnakaa/family-tree#5）。 */
export function Portals({ palette, state }: { palette: PlazaPalette; state: PlazaState }) {
  const stone = useMemo(() => toon(palette.stone[0]), [palette]);
  return (
    <group>
      {portals.map((spec) => (
        <group key={spec.id}>
          <group position={[spec.body.x, 0, spec.body.z]} rotation={[0, spec.rotation, 0]}>
            <mesh material={stone} position={[0, 0.05, 0.4]}>
              <cylinderGeometry args={[spec.body.r + 0.9, spec.body.r + 1.05, 0.1, 40]} />
            </mesh>
            {(models[spec.id] ?? plainHut)(palette)}
          </group>
          <TriggerRing
            trigger={spec.trigger}
            color={spec.game ? '#fff4c2' : '#e6eef4'}
            state={state}
          />
        </group>
      ))}
    </group>
  );
}

/** 入口の前に立っているかを見て、変わったときだけ知らせる。 */
export function PortalWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (id: PortalId | null) => void;
}) {
  const current = useRef<PortalId | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: PortalId | null = null;
    if (self && self.speed < 2.5) {
      for (const spec of portals) {
        if (Math.hypot(self.x - spec.trigger.x, self.z - spec.trigger.z) < spec.trigger.r) {
          found = spec.id;
          break;
        }
      }
    }
    if (found !== current.current) {
      current.current = found;
      onNear(found);
    }
  });
  return null;
}

/* お店（#25） ---------------------------------------------------------------- */

/** しま模様の日よけの帯（左から）と、そのふちのひらひら。 */
const STRIPES = 6;
const stripeXs = Array.from(
  { length: STRIPES },
  (_, index) => -1.5 + (3 / STRIPES) * (index + 0.5),
);
const frillXs = Array.from(
  { length: STRIPES * 2 },
  (_, index) => -1.5 + (3 / (STRIPES * 2)) * (index + 0.5),
);

/** 台の上に並べる品物（色・形・置き場所）。 */
const stallGoods = [
  { id: 'sky', color: '#7cc2e8', box: true, x: -1.1, z: 0.25 },
  { id: 'lemon', color: '#f7d86b', box: false, x: -0.55, z: 0.45 },
  { id: 'pink', color: '#ff9fc4', box: true, x: 0, z: 0.25 },
  { id: 'green', color: '#8cc084', box: false, x: 0.55, z: 0.45 },
  { id: 'lilac', color: '#c9b3f0', box: true, x: 1.1, z: 0.25 },
];

/** しま模様の日よけと、品物を並べた台のある、小さなお店の屋台。 */
function StoreStall({ palette }: { palette: PlazaPalette }) {
  const wood = useMemo(() => toon('#b07a4a'), []);
  const post = useMemo(() => toon('#8a5a34'), []);
  const red = useMemo(() => toon('#e05a4a'), []);
  const cream = useMemo(() => toon('#fff4e0'), []);
  const stone = useMemo(() => toon(palette.stone[1]), [palette]);
  const goods = useMemo(
    () => stallGoods.map((good) => ({ ...good, material: toon(good.color) })),
    [],
  );
  return (
    <group>
      {/* 台 */}
      <mesh material={wood} position={[0, 0.5, 0.2]}>
        <boxGeometry args={[2.8, 1, 1.1]} />
      </mesh>
      <mesh material={cream} position={[0, 1.02, 0.2]}>
        <boxGeometry args={[2.9, 0.06, 1.2]} />
      </mesh>
      {/* 柱 */}
      {[-1.35, 1.35].flatMap((x) =>
        [-0.35, 0.75].map((z) => (
          <mesh key={`${x}-${z}`} material={post} position={[x, 1.25, z]}>
            <cylinderGeometry args={[0.07, 0.07, 2.5, 10]} />
          </mesh>
        )),
      )}
      {/* しま模様の日よけ（手前へ少し傾ける） */}
      <group position={[0, 2.45, 0.3]} rotation={[0.28, 0, 0]}>
        {stripeXs.map((x, index) => (
          <mesh key={x} material={index % 2 === 0 ? red : cream} position={[x, 0, 0]}>
            <boxGeometry args={[3 / STRIPES, 0.08, 1.7]} />
          </mesh>
        ))}
        {frillXs.map((x, index) => (
          <mesh
            key={x}
            material={index % 4 < 2 ? red : cream}
            position={[x, -0.1, 0.85]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.12, 0.12, 0.05, 12, 1, false, 0, Math.PI]} />
          </mesh>
        ))}
      </group>
      {/* 台の上の品物 */}
      {goods.map((good) => (
        <mesh key={good.id} material={good.material} position={[good.x, 1.22, good.z]}>
          {good.box ? (
            <boxGeometry args={[0.32, 0.3, 0.32]} />
          ) : (
            <cylinderGeometry args={[0.16, 0.18, 0.4, 14]} />
          )}
        </mesh>
      ))}
      <Sign text={m.store_sign()} position={[0, 2.95, 1.05]} width={1.5} />
      <mesh material={stone} position={[0, 0.03, 1.4]}>
        <cylinderGeometry args={[0.8, 0.85, 0.06, 24]} />
      </mesh>
    </group>
  );
}

const buildingModels: Partial<Record<BuildingId, (palette: PlazaPalette) => ReactNode>> = {
  store: (palette) => <StoreStall palette={palette} />,
};

/**
 * 広場のまわりの建物（お店など、#25）。入口とちがい、中へは移らない。
 * 中身がデータで変わる建物（掲示板、#42）は、models で形を渡す。
 */
export function Buildings({
  palette,
  state,
  models = {},
}: {
  palette: PlazaPalette;
  state: PlazaState;
  models?: Partial<Record<BuildingId, ReactNode>>;
}) {
  return (
    <group>
      {buildings.map((spec) => (
        <group key={spec.id}>
          <group position={[spec.body.x, 0, spec.body.z]} rotation={[0, spec.rotation, 0]}>
            {models[spec.id] ?? buildingModels[spec.id]?.(palette)}
          </group>
          <TriggerRing trigger={spec.trigger} color="#ffe1b8" state={state} />
        </group>
      ))}
    </group>
  );
}

/** 建物の前に立っているかを見て、変わったときだけ知らせる。 */
export function BuildingWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (id: BuildingId | null) => void;
}) {
  const current = useRef<BuildingId | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: BuildingId | null = null;
    if (self && self.speed < 2.5) {
      for (const spec of buildings) {
        if (Math.hypot(self.x - spec.trigger.x, self.z - spec.trigger.z) < spec.trigger.r) {
          found = spec.id;
          break;
        }
      }
    }
    if (found !== current.current) {
      current.current = found;
      onNear(found);
    }
  });
  return null;
}
