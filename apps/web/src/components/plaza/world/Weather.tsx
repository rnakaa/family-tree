import type { WeatherVariant } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FallingParticles } from './Seasonal';

/** 雨。細い線が、少し斜めに速く落ちる。 */
function Rain({ count }: { count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const drops = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 70,
        y: Math.random() * 18,
        z: (Math.random() - 0.5) * 70,
        speed: 13 + Math.random() * 5,
      })),
    [count],
  );
  const assets = useMemo(
    () => ({
      geometry: new THREE.BoxGeometry(0.035, 0.9, 0.035),
      material: new THREE.MeshBasicMaterial({
        color: '#b9cde3',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      assets.geometry.dispose();
      assets.material.dispose();
    },
    [assets],
  );
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const tilt = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.12)), []);
  const position = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  useFrame((_, rawDt) => {
    if (!mesh.current) return;
    const dt = Math.min(rawDt, 0.1);
    for (let index = 0; index < drops.length; index++) {
      const drop = drops[index]!;
      drop.y -= drop.speed * dt;
      drop.x += drop.speed * 0.12 * dt;
      if (drop.y < 0) {
        drop.y = 16 + Math.random() * 3;
        drop.x = (Math.random() - 0.5) * 70;
        drop.z = (Math.random() - 0.5) * 70;
      }
      position.set(drop.x, drop.y, drop.z);
      matrix.compose(position, tilt, scale);
      mesh.current.setMatrixAt(index, matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[assets.geometry, assets.material, count]}
      frustumCulled={false}
    />
  );
}

const RAINBOW = ['#ff5a5a', '#ff9b45', '#ffd84a', '#6fd66b', '#5ab4ff', '#6a74e8', '#b27ce8'];

/**
 * 虹。出たときにカメラが向いていた先の、遠くの空に、大きな7色のアーチ（そのあとは動かない）。
 * 出たときは、カメラが少し空を見上げる（useSkyGlance）。
 */
function Rainbow() {
  const group = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const camera = useThree((state) => state.camera);
  useFrame(() => {
    if (placed.current || !group.current) return;
    const forward = camera.getWorldDirection(new THREE.Vector3());
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    group.current.position.set(
      camera.position.x + forward.x * 110,
      -26,
      camera.position.z + forward.z * 110,
    );
    group.current.rotation.y = Math.atan2(forward.x, forward.z);
    placed.current = true;
  });
  const materials = useMemo(
    () =>
      RAINBOW.map(
        (color) =>
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
          }),
      ),
    [],
  );
  useEffect(
    () => () => {
      for (const material of materials) material.dispose();
    },
    [materials],
  );
  return (
    <group ref={group}>
      {RAINBOW.map((color, index) => (
        <mesh key={color} material={materials[index]}>
          <torusGeometry args={[46 - index * 1.4, 0.7, 8, 96, Math.PI]} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * お天気玉のお天気（#28）：雨・雪・虹。1時間、ひろばにいる全員に見える。
 * 数は画面の重さ（quality）に合わせて減らす。
 */
export function WeatherLayer({ variant, scale }: { variant: WeatherVariant; scale: number }) {
  if (variant === 'rain') return <Rain count={Math.round(700 * scale)} />;
  if (variant === 'snow') return <FallingParticles kind="snow" count={Math.round(520 * scale)} />;
  return <Rainbow />;
}
