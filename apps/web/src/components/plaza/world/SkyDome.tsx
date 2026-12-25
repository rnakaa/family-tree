import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { Atmosphere } from '../look/atmosphere';
import { bakedSky, skyMaterial } from '../look/sky';

/** ひろばを包む空。軽い画質では、一度だけ描いた絵を貼る（雲は流れない）。 */
export function SkyDome({ air, light }: { air: Atmosphere; light: boolean }) {
  const gl = useThree((three) => three.gl);
  const sky = useMemo(() => {
    if (light) return bakedSky(gl, air);
    const material = skyMaterial(air);
    return { material, dispose: () => material.dispose() };
  }, [gl, air, light]);
  useEffect(() => () => sky.dispose(), [sky]);
  return (
    // いちばん最後に、物のない所だけを塗る（空の手間を、隠れる所では払わない）。
    <mesh material={sky.material} renderOrder={1} frustumCulled={false}>
      <sphereGeometry args={[480, 32, 16]} />
    </mesh>
  );
}
