import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { AquariumSection, DisplayedFish } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { drawPortrait } from '../games/fishing/draw';
import { toon } from '../palette';
import { Sign } from './Portals';
import { type Tappable, tappables } from './tappables';

/**
 * みんなの水槽（rnakaa/family-tree#37）。釣り場の近くに置く、ガラスの大きな水槽。
 * 家族1人ずつの区画に名札を付け、飾った魚（2Dの絵を板に貼ったもの）が中を泳ぐ。
 * 魚を押すと、カード（種類・大きさ・釣った人・日付）が出る。
 */

const TANK = { width: 4.6, height: 1.45, depth: 0.95, base: 0.85 };
/** 水槽に並べる区画の数（それより多い人は、水槽の画面で見る）。 */
export const TANK_SECTIONS = 6;

/** 魚の絵（種類ごとに1枚つくって、使いまわす）。 */
const textures = new Map<string, THREE.CanvasTexture>();

function fishTexture(species: string): THREE.CanvasTexture {
  let texture = textures.get(species);
  if (!texture) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) drawPortrait(ctx, 256, 128, species, 0);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(species, texture);
  }
  return texture;
}

function hashOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

export function AquariumTank({
  sections,
  onFish,
}: {
  sections: AquariumSection[];
  onFish?: (section: AquariumSection, fish: DisplayedFish) => void;
}) {
  const materials = useMemo(
    () => ({
      stand: toon('#8a6240'),
      trim: toon('#5b4030'),
      sand: toon('#e3cc95'),
      rock: toon('#7c8288'),
      weed: toon('#4f9a5c'),
      water: new THREE.MeshBasicMaterial({
        color: '#6cc0e8',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
      glass: new THREE.MeshBasicMaterial({
        color: '#e8f8ff',
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      divider: new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    }),
    [],
  );
  const shown = sections.slice(0, TANK_SECTIONS);
  const count = Math.max(1, shown.length);
  const width = TANK.width / count;
  const top = TANK.base + TANK.height;
  return (
    <group>
      {/* 台と、ふちの枠 */}
      <mesh material={materials.stand} position={[0, TANK.base / 2, 0]}>
        <boxGeometry args={[TANK.width + 0.3, TANK.base, TANK.depth + 0.3]} />
      </mesh>
      {/* 上のふち（中が見えるよう、まわりだけ） */}
      {[-1, 1].map((side) => (
        <mesh
          key={`long${side}`}
          material={materials.trim}
          position={[0, top + 0.03, (side * (TANK.depth + 0.06)) / 2]}
        >
          <boxGeometry args={[TANK.width + 0.14, 0.06, 0.06]} />
        </mesh>
      ))}
      {/* 四すみの柱 */}
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <mesh
            key={`${x}${z}`}
            material={materials.trim}
            position={[
              (x * (TANK.width + 0.06)) / 2,
              TANK.base + TANK.height / 2,
              (z * (TANK.depth + 0.06)) / 2,
            ]}
          >
            <boxGeometry args={[0.06, TANK.height, 0.06]} />
          </mesh>
        )),
      )}
      {/* 砂と岩と海藻 */}
      <mesh material={materials.sand} position={[0, TANK.base + 0.07, 0]}>
        <boxGeometry args={[TANK.width, 0.14, TANK.depth]} />
      </mesh>
      {[-1.7, 0.4, 1.9].map((x) => (
        <mesh key={x} material={materials.rock} position={[x, TANK.base + 0.18, -0.2]}>
          <sphereGeometry args={[0.16, 8, 6]} />
        </mesh>
      ))}
      {[-2, -0.9, 0.9, 2.05].map((x, index) => (
        <mesh
          key={x}
          material={materials.weed}
          position={[x, TANK.base + 0.45 + (index % 2) * 0.1, -0.3]}
        >
          <cylinderGeometry args={[0.03, 0.05, 0.6 + (index % 2) * 0.2, 5]} />
        </mesh>
      ))}
      {/* 水とガラス */}
      <mesh material={materials.water} position={[0, TANK.base + TANK.height / 2 + 0.05, 0]}>
        <boxGeometry args={[TANK.width - 0.04, TANK.height - 0.12, TANK.depth - 0.04]} />
      </mesh>
      <mesh material={materials.glass} position={[0, TANK.base + TANK.height / 2, 0]}>
        <boxGeometry args={[TANK.width, TANK.height, TANK.depth]} />
      </mesh>
      {/* 区画の仕切りと、名札と、泳ぐ魚 */}
      {shown.map((section, index) => {
        const center = -TANK.width / 2 + width * (index + 0.5);
        return (
          <group key={section.userId} position={[center, 0, 0]}>
            {index > 0 && (
              <mesh
                material={materials.divider}
                position={[-width / 2, TANK.base + TANK.height / 2, 0]}
              >
                <boxGeometry args={[0.02, TANK.height - 0.1, TANK.depth - 0.06]} />
              </mesh>
            )}
            <Sign
              text={section.name}
              position={[0, top + 0.26, TANK.depth / 2 + 0.02]}
              width={Math.min(1.3, width - 0.1)}
            />
            {section.fish.map((fish, lane) => (
              <SwimmingFish
                key={fish.catchId}
                fish={fish}
                room={width}
                lane={lane}
                lanes={section.fish.length}
                onClick={onFish ? () => onFish(section, fish) : undefined}
              />
            ))}
          </group>
        );
      })}
      <Sign text={m.aquarium_name()} position={[0, top + 0.78, 0.2]} width={1.9} />
    </group>
  );
}

const world = new THREE.Vector3();
const along = new THREE.Vector3();
const right = new THREE.Vector3();
const turn = new THREE.Quaternion();

/** 区画の中を、行ったり来たりする魚（いつもカメラの方を向き、泳ぐ向きに合わせて裏返す）。 */
function SwimmingFish({
  fish,
  room,
  lane,
  lanes,
  onClick,
}: {
  fish: DisplayedFish;
  room: number;
  lane: number;
  lanes: number;
  onClick?: () => void;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: fishTexture(fish.species),
        transparent: true,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
      }),
    [fish.species],
  );
  const seed = hashOf(fish.catchId);
  // 大きい魚ほど大きく（区画からはみ出さないように）。
  const size = Math.min(room * 0.8, 0.5 + Math.min(1, fish.length / 100) * 0.6);
  const height = TANK.base + 0.35 + ((lane + 0.5) / Math.max(lanes, 1)) * (TANK.height - 0.65);
  const speed = 0.35 + (seed % 7) * 0.05;
  // 押すとカードが出る（押したかは、カメラの係が確かめる）。
  const tap = useRef(onClick);
  tap.current = onClick;
  useEffect(() => {
    const target = mesh.current;
    if (!target) return;
    (target.userData as Partial<Tappable>).onTap = () => tap.current?.();
    tappables.add(target);
    return () => {
      tappables.delete(target);
    };
  }, []);
  useFrame(({ clock, camera }) => {
    const target = mesh.current;
    if (!target?.parent) return;
    const t = clock.elapsedTime * speed + (seed % 100);
    const reach = Math.max(0, room / 2 - size / 2 - 0.06);
    target.position.set(
      Math.sin(t) * reach,
      height + Math.sin(t * 1.7) * 0.04,
      lane % 2 === 0 ? 0.18 : -0.12,
    );
    // カメラの方を向く（立ったまま、横にだけ回る）。
    target.getWorldPosition(world);
    target.lookAt(camera.position.x, world.y, camera.position.z);
    // 泳ぐ向き（水槽の横）が、画面の右か左かで、絵（右向き）を裏返す。
    target.parent.getWorldQuaternion(turn);
    along.set(Math.cos(t) >= 0 ? 1 : -1, 0, 0).applyQuaternion(turn);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    target.scale.set(along.dot(right) >= 0 ? size : -size, size / 2, 1);
  });
  return (
    <mesh ref={mesh} material={material}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
