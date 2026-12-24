import { useEffect, useMemo } from 'react';
import type { Atmosphere } from '../look/atmosphere';
import { skyMaterial } from '../look/sky';

/** ひろばを包む空。 */
export function SkyDome({ air }: { air: Atmosphere }) {
  const material = useMemo(() => skyMaterial(air), [air]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    // いちばん最後に、物のない所だけを塗る（空の手間を、隠れる所では払わない）。
    <mesh material={material} renderOrder={1} frustumCulled={false}>
      <sphereGeometry args={[480, 32, 16]} />
    </mesh>
  );
}
