import type { WearItem } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { soft } from '../../look/surface';

/**
 * 着られる帽子・飾り・スカート（rnakaa/family-tree#8）。
 * 帽子は頭の中心、飾りとスカートは体（背と体つきの倍率の内側）が原点。
 * どれも +z が顔の向き。
 */

function useMaterials<T extends Record<string, THREE.Material>>(make: () => T, key: string): T {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 服（key）が変わったときだけ作り直す
  const materials = useMemo(make, [key]);
  useEffect(
    () => () => {
      for (const material of Object.values(materials)) material.dispose();
    },
    [materials],
  );
  return materials;
}

/* 帽子 -------------------------------------------------------------------- */

function Cap({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), accent: soft(item.accent ?? '#ffffff') }),
    item.id,
  );
  return (
    <group position={[0, 0.1, 0]} rotation={[-0.12, 0, 0]}>
      <mesh material={m.main} scale={[1, 0.78, 1]}>
        <sphereGeometry args={[0.43, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh
        material={m.main}
        position={[0, 0.02, 0.38]}
        rotation={[0.18, 0, 0]}
        scale={[1, 1, 0.75]}
      >
        <cylinderGeometry args={[0.24, 0.24, 0.025, 24, 1, false, -Math.PI / 2, Math.PI]} />
      </mesh>
      <mesh material={m.accent} position={[0, 0.34, 0]}>
        <sphereGeometry args={[0.045, 10, 8]} />
      </mesh>
    </group>
  );
}

function Beanie({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), accent: soft(item.accent ?? '#ffffff') }),
    item.id,
  );
  return (
    <group position={[0, 0.06, 0]}>
      <mesh material={m.main} scale={[1, 0.95, 1]}>
        <sphereGeometry args={[0.44, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={m.accent} position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.45, 0.45, 0.11, 28]} />
      </mesh>
      <mesh material={m.accent} position={[0, 0.47, 0]}>
        <sphereGeometry args={[0.1, 14, 10]} />
      </mesh>
    </group>
  );
}

function Straw({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), band: soft(item.accent ?? '#d9534a') }),
    item.id,
  );
  return (
    <group position={[0, 0.27, 0]} rotation={[-0.08, 0, 0.05]}>
      <mesh material={m.main}>
        <cylinderGeometry args={[0.64, 0.66, 0.03, 36]} />
      </mesh>
      <mesh material={m.main} position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.3, 0.35, 0.24, 28]} />
      </mesh>
      <mesh material={m.band} position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.355, 0.355, 0.07, 28]} />
      </mesh>
    </group>
  );
}

function Beret({ item }: { item: WearItem }) {
  const m = useMaterials(() => ({ main: soft(item.color) }), item.id);
  return (
    <group position={[0.04, 0.34, -0.02]} rotation={[0, 0, -0.28]}>
      <mesh material={m.main} scale={[1, 0.34, 1]}>
        <sphereGeometry args={[0.45, 28, 16]} />
      </mesh>
      <mesh material={m.main} position={[0, 0.15, 0]}>
        <cylinderGeometry args={[0.015, 0.025, 0.06, 8]} />
      </mesh>
    </group>
  );
}

function Ribbon({ item }: { item: WearItem }) {
  const m = useMaterials(() => ({ main: soft(item.color) }), item.id);
  return (
    <group position={[0.2, 0.4, 0.04]} rotation={[0, 0, -0.35]}>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          material={m.main}
          position={[side * 0.12, 0, 0]}
          rotation={[0, 0, side * 0.35]}
          scale={[0.13, 0.09, 0.05]}
        >
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
      ))}
      <mesh material={m.main}>
        <sphereGeometry args={[0.05, 12, 10]} />
      </mesh>
    </group>
  );
}

function FlowerCrown({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({
      leaf: soft(item.color),
      pink: soft(item.accent ?? '#ffd1e3'),
      yellow: soft('#ffe066'),
      white: soft('#ffffff'),
    }),
    item.id,
  );
  const flowers = Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2);
  const colors = [m.pink, m.yellow, m.white];
  return (
    <group position={[0, 0.26, 0]} rotation={[-0.15, 0, 0]}>
      <mesh material={m.leaf} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.38, 0.03, 8, 40]} />
      </mesh>
      {flowers.map((angle, index) => (
        <mesh
          key={angle}
          material={colors[index % colors.length]}
          position={[Math.sin(angle) * 0.38, 0.02, Math.cos(angle) * 0.38]}
        >
          <sphereGeometry args={[0.055, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function PartyHat({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), accent: soft(item.accent ?? '#ffe066') }),
    item.id,
  );
  return (
    <group position={[0.07, 0.4, 0]} rotation={[0, 0, -0.2]}>
      <mesh material={m.main} position={[0, 0.18, 0]}>
        <coneGeometry args={[0.16, 0.4, 20]} />
      </mesh>
      <mesh material={m.accent} position={[0, 0.4, 0]}>
        <sphereGeometry args={[0.055, 12, 10]} />
      </mesh>
      <mesh material={m.accent} position={[0, 0.0, 0]}>
        <torusGeometry args={[0.155, 0.02, 6, 24]} />
      </mesh>
    </group>
  );
}

function Crown({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({
      gold: soft(item.color, { roughness: 0.3, metalness: 0.35 }),
      gem: soft(item.accent ?? '#e0584a'),
    }),
    item.id,
  );
  const spikes = Array.from({ length: 5 }, (_, index) => (index / 5) * Math.PI * 2);
  return (
    <group position={[0, 0.38, 0]}>
      <mesh material={m.gold}>
        <cylinderGeometry args={[0.24, 0.26, 0.14, 28, 1, true]} />
      </mesh>
      {spikes.map((angle) => (
        <group key={angle} position={[Math.sin(angle) * 0.24, 0.12, Math.cos(angle) * 0.24]}>
          <mesh material={m.gold}>
            <coneGeometry args={[0.055, 0.14, 8]} />
          </mesh>
          <mesh material={m.gem} position={[0, 0.09, 0]}>
            <sphereGeometry args={[0.03, 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function WitchHat({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), band: soft(item.accent ?? '#f3c24f') }),
    item.id,
  );
  return (
    <group position={[0, 0.29, 0]} rotation={[-0.08, 0, 0.06]}>
      <mesh material={m.main}>
        <cylinderGeometry args={[0.56, 0.58, 0.03, 36]} />
      </mesh>
      <mesh material={m.main} position={[0, 0.3, 0]}>
        <coneGeometry args={[0.28, 0.58, 24]} />
      </mesh>
      <mesh material={m.main} position={[0.08, 0.63, 0]} rotation={[0, 0, -0.9]}>
        <coneGeometry args={[0.07, 0.2, 12]} />
      </mesh>
      <mesh material={m.band} position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.285, 0.29, 0.07, 24]} />
      </mesh>
    </group>
  );
}

function BunnyEars({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), inner: soft(item.accent ?? '#ffb3c8') }),
    item.id,
  );
  const ears = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ears.current) return;
    // ときどき、ぴくっと動く。
    const t = clock.elapsedTime % 4;
    ears.current.children.forEach((ear, index) => {
      ear.rotation.x = t < 0.25 && index === 0 ? Math.sin(t * 25) * 0.25 : 0;
    });
  });
  return (
    <group ref={ears} position={[0, 0.36, -0.02]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.14, 0, 0]} rotation={[0, 0, side * -0.18]}>
          <mesh material={m.main} position={[0, 0.2, 0]} scale={[0.075, 0.24, 0.05]}>
            <sphereGeometry args={[1, 14, 12]} />
          </mesh>
          <mesh material={m.inner} position={[0, 0.2, 0.03]} scale={[0.04, 0.17, 0.03]}>
            <sphereGeometry args={[1, 12, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Halo({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ glow: new THREE.MeshBasicMaterial({ color: item.color }) }),
    item.id,
  );
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ring.current) ring.current.position.y = 0.68 + Math.sin(clock.elapsedTime * 2.4) * 0.03;
  });
  return (
    <mesh ref={ring} material={m.glow} rotation={[Math.PI / 2 - 0.15, 0, 0]}>
      <torusGeometry args={[0.2, 0.03, 10, 36]} />
    </mesh>
  );
}

const hats: Record<string, (props: { item: WearItem }) => React.ReactNode> = {
  cap: Cap,
  beanie: Beanie,
  straw: Straw,
  beret: Beret,
  ribbon: Ribbon,
  flowers: FlowerCrown,
  party: PartyHat,
  crown: Crown,
  witch: WitchHat,
  bunny: BunnyEars,
  halo: Halo,
};

/** 頭にのせる帽子（頭の中心が原点、頭の大きさに合わせて伸び縮みさせる）。 */
export function HatModel({ item, scale }: { item: WearItem; scale: [number, number, number] }) {
  const Model = hats[item.style];
  if (!Model) return null;
  return (
    <group scale={[scale[0], scale[1], scale[2]]}>
      <Model item={item} />
    </group>
  );
}

/* スカート ---------------------------------------------------------------- */

export function SkirtModel({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({
      main: soft(item.color, { side: THREE.DoubleSide }),
      layer: soft(item.accent ?? '#ffffff', {
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    }),
    item.id,
  );
  if (item.style === 'tutu') {
    return (
      <group position={[0, 0.34, 0]}>
        {[0, 1, 2].map((layer) => (
          <mesh
            key={layer}
            material={layer % 2 === 0 ? m.main : m.layer}
            position={[0, -layer * 0.035, 0]}
          >
            <cylinderGeometry args={[0.27, 0.46 - layer * 0.03, 0.05, 28, 1, true]} />
          </mesh>
        ))}
      </group>
    );
  }
  if (item.style !== 'skirt') return null;
  return (
    <mesh material={m.main} position={[0, 0.29, 0]}>
      <cylinderGeometry args={[0.27, 0.37, 0.2, 28, 1, true]} />
    </mesh>
  );
}

/* 飾り -------------------------------------------------------------------- */

function Wings({ item }: { item: WearItem }) {
  const m = useMaterials(() => ({ main: soft(item.color) }), item.id);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    // ぱたぱた。
    const flap = Math.sin(clock.elapsedTime * 5) * 0.25;
    if (left.current) left.current.rotation.y = -0.5 - flap;
    if (right.current) right.current.rotation.y = 0.5 + flap;
  });
  return (
    <group position={[0, 0.6, -0.2]}>
      {[
        { ref: left, side: 1 },
        { ref: right, side: -1 },
      ].map(({ ref, side }) => (
        <group key={side} ref={ref}>
          <mesh
            material={m.main}
            position={[side * 0.2, 0.04, -0.04]}
            rotation={[0, 0, side * -0.5]}
            scale={[0.2, 0.12, 0.03]}
          >
            <sphereGeometry args={[1, 16, 12]} />
          </mesh>
          <mesh
            material={m.main}
            position={[side * 0.16, -0.07, -0.04]}
            rotation={[0, 0, side * -0.2]}
            scale={[0.14, 0.08, 0.03]}
          >
            <sphereGeometry args={[1, 14, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Cape({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({
      main: soft(item.color, { side: THREE.DoubleSide }),
      gold: soft(item.accent ?? '#f3c24f', { roughness: 0.3, metalness: 0.35 }),
    }),
    item.id,
  );
  const cape = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (cape.current) cape.current.rotation.x = 0.12 + Math.sin(clock.elapsedTime * 2) * 0.04;
  });
  return (
    <group position={[0, 0.76, 0]}>
      <mesh ref={cape} material={m.main} position={[0, -0.3, -0.02]}>
        <cylinderGeometry args={[0.2, 0.38, 0.58, 24, 1, true, Math.PI * 0.62, Math.PI * 0.76]} />
      </mesh>
      <mesh material={m.gold} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.15, 0.03, 8, 24]} />
      </mesh>
    </group>
  );
}

function Balloon({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), string: new THREE.MeshBasicMaterial({ color: '#8a8a8a' }) }),
    item.id,
  );
  const balloon = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!balloon.current) return;
    const t = clock.elapsedTime;
    balloon.current.position.y = 1.5 + Math.sin(t * 1.6) * 0.05;
    balloon.current.rotation.z = Math.sin(t * 1.1) * 0.12;
  });
  return (
    <group position={[-0.34, 0, 0.05]}>
      <mesh material={m.string} position={[0, 0.95, 0]}>
        <cylinderGeometry args={[0.005, 0.005, 1.0, 4]} />
      </mesh>
      <group ref={balloon}>
        {[-1, 1].map((side) => (
          <mesh key={side} material={m.main} position={[side * 0.07, 0.05, 0]}>
            <sphereGeometry args={[0.11, 16, 12]} />
          </mesh>
        ))}
        <mesh material={m.main} position={[0, -0.05, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.155, 0.2, 16]} />
        </mesh>
      </group>
    </group>
  );
}

function Neckwear({ item }: { item: WearItem }) {
  const m = useMaterials(
    () => ({ main: soft(item.color), accent: soft(item.accent ?? '#f3c24f') }),
    item.id,
  );
  switch (item.style) {
    case 'bowtie':
      return (
        <group position={[0, 0.72, 0.17]} rotation={[-0.3, 0, 0]}>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              material={m.main}
              position={[side * 0.06, 0, 0]}
              rotation={[0, 0, side * (Math.PI / 2)]}
            >
              <coneGeometry args={[0.05, 0.1, 4]} />
            </mesh>
          ))}
          <mesh material={m.main}>
            <sphereGeometry args={[0.03, 10, 8]} />
          </mesh>
        </group>
      );
    case 'scarf':
      return (
        <group position={[0, 0.75, 0]}>
          <mesh material={m.main} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.16, 0.06, 10, 28]} />
          </mesh>
          <mesh material={m.main} position={[0.1, -0.12, 0.15]} rotation={[0.25, 0, 0.1]}>
            <boxGeometry args={[0.1, 0.22, 0.05]} />
          </mesh>
          <mesh material={m.accent} position={[0.11, -0.22, 0.17]} rotation={[0.25, 0, 0.1]}>
            <boxGeometry args={[0.1, 0.03, 0.055]} />
          </mesh>
        </group>
      );
    case 'pearls':
      return (
        <group position={[0, 0.7, 0]} rotation={[0.35, 0, 0]}>
          {Array.from({ length: 16 }, (_, index) => {
            const angle = (index / 16) * Math.PI * 2;
            return (
              <mesh
                key={angle}
                material={m.main}
                position={[Math.sin(angle) * 0.19, 0, Math.cos(angle) * 0.2]}
              >
                <sphereGeometry args={[0.028, 8, 6]} />
              </mesh>
            );
          })}
        </group>
      );
    case 'bell':
      return (
        <group position={[0, 0.74, 0]}>
          <mesh material={m.main} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.165, 0.025, 8, 28]} />
          </mesh>
          <mesh material={m.accent} position={[0, -0.06, 0.18]}>
            <sphereGeometry args={[0.055, 14, 10]} />
          </mesh>
        </group>
      );
    case 'backpack':
      return (
        <group position={[0, 0.52, -0.24]}>
          <mesh material={m.main}>
            <boxGeometry args={[0.3, 0.3, 0.16]} />
          </mesh>
          <mesh material={m.accent} position={[0, -0.05, -0.09]}>
            <boxGeometry args={[0.2, 0.12, 0.04]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              material={m.main}
              position={[side * 0.11, 0.1, 0.2]}
              rotation={[0, Math.PI / 2, 0]}
            >
              <torusGeometry args={[0.2, 0.018, 6, 16, Math.PI]} />
            </mesh>
          ))}
        </group>
      );
    default:
      return null;
  }
}

export function AccessoryModel({ item }: { item: WearItem }) {
  switch (item.style) {
    case 'wings':
      return <Wings item={item} />;
    case 'cape':
      return <Cape item={item} />;
    case 'balloon':
      return <Balloon item={item} />;
    default:
      return <Neckwear item={item} />;
  }
}
