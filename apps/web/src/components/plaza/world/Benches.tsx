import { benches } from '@family-tree/plaza';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { type Tappable, tappables } from './tappables';

/** ベンチを押しやすくする、見えない箱（#39）。 */
const benchHitMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

function BenchTap({
  x,
  z,
  rotation,
  onTap,
}: {
  x: number;
  z: number;
  rotation: number;
  /** ベンチを押した（空いている席まで歩いて座る、#39）。 */
  onTap?: () => void;
}) {
  const hit = useRef<THREE.Mesh>(null);
  const tap = useRef(onTap);
  tap.current = onTap;
  useEffect(() => {
    const target = hit.current;
    if (!target) return;
    (target.userData as Partial<Tappable>).onTap = () => tap.current?.();
    tappables.add(target);
    return () => {
      tappables.delete(target);
    };
  }, []);
  return (
    <group position={[x, 0, z]} rotation={[0, rotation + Math.PI, 0]}>
      <mesh ref={hit} material={benchHitMaterial} position={[0, 0.5, 0]}>
        <boxGeometry args={[1.9, 1, 0.8]} />
      </mesh>
    </group>
  );
}

/** ベンチの、押せる所（形は、建物と一緒に描く）。 */
export function BenchTaps({ onBench }: { onBench?: (bench: number) => void }) {
  return (
    <group>
      {benches.map((bench, index) => (
        <BenchTap
          key={`${bench.x}-${bench.z}`}
          {...bench}
          onTap={onBench ? () => onBench(index) : undefined}
        />
      ))}
    </group>
  );
}
