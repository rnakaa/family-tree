import { groundHeight, seededRandom } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

function wingGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.05, 0.14, 0.2, 0.16, 0.19, 0.04);
  shape.bezierCurveTo(0.2, -0.04, 0.12, -0.12, 0, 0);
  return new THREE.ShapeGeometry(shape, 6);
}

/** 花のあいだをふわふわ飛ぶちょうちょ。 */
export function Butterflies({ count = 9 }: { count?: number }) {
  const flyers = useMemo(() => {
    const random = seededRandom(404);
    const colors = ['#ffd166', '#ff9ec4', '#a0c4ff', '#ffffff', '#caffbf'];
    return Array.from({ length: count }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const r = 15 + random() * 18;
      return {
        homeX: Math.cos(angle) * r,
        homeZ: Math.sin(angle) * r,
        speed: 0.25 + random() * 0.25,
        phase: random() * 100,
        color: colors[index % colors.length]!,
      };
    });
  }, [count]);
  const wing = useMemo(() => wingGeometry(), []);
  const refs = useRef<(THREE.Group | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flyers.forEach((flyer, index) => {
      const group = refs.current[index];
      if (!group) return;
      const s = t * flyer.speed + flyer.phase;
      const x = flyer.homeX + Math.sin(s) * 3.2 + Math.sin(s * 2.3) * 0.8;
      const z = flyer.homeZ + Math.cos(s * 0.8) * 3.2;
      const y = groundHeight(x, z) + 0.8 + Math.sin(s * 3.1) * 0.35 + Math.sin(t * 7) * 0.05;
      const dx = Math.cos(s) * 3.2 + Math.cos(s * 2.3) * 1.84;
      const dz = -Math.sin(s * 0.8) * 2.56;
      group.position.set(x, y, z);
      group.rotation.y = Math.atan2(dx, dz);
      const flap = Math.sin(t * 16 + flyer.phase) * 0.9;
      const left = group.children[0];
      const right = group.children[1];
      if (left) left.rotation.z = flap;
      if (right) right.rotation.z = -flap;
    });
  });

  return (
    <group>
      {flyers.map((flyer, index) => (
        <group
          key={flyer.phase}
          ref={(node) => {
            refs.current[index] = node;
          }}
        >
          {[1, -1].map((side) => (
            <group key={side}>
              <mesh
                geometry={wing}
                rotation={[-Math.PI / 2, 0, side === 1 ? 0 : Math.PI]}
                scale={1.3}
              >
                <meshBasicMaterial color={flyer.color} side={THREE.DoubleSide} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}
