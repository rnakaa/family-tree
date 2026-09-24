import { portals } from '@family-tree/plaza';
import { useMemo } from 'react';
import { type PlazaPalette, toon } from '../palette';

/**
 * ゲームの入口を置く台。入口の形そのものは M4 で作り込む。
 * いまは石の台と、アーチの枠だけを置いておく。
 */
export function PortalPads({ palette }: { palette: PlazaPalette }) {
  const stone = useMemo(() => toon(palette.stone[0]), [palette]);
  const frame = useMemo(() => toon('#f5efe4'), []);
  return (
    <group>
      {portals.map((spec) => (
        <group
          key={spec.id}
          position={[spec.body.x, 0, spec.body.z]}
          rotation={[0, spec.rotation, 0]}
        >
          <mesh material={stone} position={[0, 0.08, 0]}>
            <cylinderGeometry args={[spec.body.r + 0.9, spec.body.r + 1.1, 0.16, 32]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} material={frame} position={[side * spec.body.r * 0.8, 1.3, 0]}>
              <boxGeometry args={[0.35, 2.6, 0.35]} />
            </mesh>
          ))}
          <mesh material={frame} position={[0, 2.6, 0]}>
            <torusGeometry args={[spec.body.r * 0.8, 0.18, 10, 24, Math.PI]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
