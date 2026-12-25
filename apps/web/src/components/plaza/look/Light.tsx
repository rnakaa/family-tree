import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Quality } from '../quality';
import type { Atmosphere } from './atmosphere';
import { noiseTexture } from './noise';
import { skyMaterial } from './sky';
import { look, noLight } from './uniforms';
import type { WorldAssets } from './world';

/** 影を落とす範囲（ひろばの真ん中から、入口の建物の少し外まで）。 */
const SHADOW_SPAN = 33;

/** 空の絵を小さな立方体に写し、まわりからの光（反射と、影の側の明るさ）にする。 */
function useEnvironment(air: Atmosphere, enabled: boolean): THREE.Texture | null {
  const gl = useThree((state) => state.gl);
  // 画面の用意と続けて作ると長く止まるので、初めの1度は、ひと息おいてから。
  const [begun, setBegun] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setBegun(true));
    return () => clearTimeout(timer);
  }, []);
  const target = useMemo(() => {
    if (!enabled || !begun) return null;
    const scene = new THREE.Scene();
    const material = skyMaterial(air, 'light');
    const geometry = new THREE.SphereGeometry(10, 24, 12);
    scene.add(new THREE.Mesh(geometry, material));
    const generator = new THREE.PMREMGenerator(gl);
    const result = generator.fromScene(scene, 0.03, 0.1, 20, { size: 64 });
    generator.dispose();
    material.dispose();
    geometry.dispose();
    return result;
  }, [gl, air, enabled, begun]);
  useEffect(() => () => target?.dispose(), [target]);
  return target?.texture ?? null;
}

/**
 * ひろばの光：太陽（夜は月）と影、空からの光、かすみ、街灯。
 * 影は、高い画質では動きに合わせて描き直し、ほかでは動かない物の分だけを1度描いて使い回す
 * （アバターの足元には、丸い影がある）。
 */
export function Light({
  air,
  quality,
  assets,
  shown,
  shadowEvery,
}: {
  air: Atmosphere;
  quality: Quality;
  assets: WorldAssets | null;
  /** 建物と草木が、画面に出ているか。 */
  shown: boolean;
  /** 影を何こまに1回描くか。 */
  shadowEvery: number;
}) {
  const { gl, scene } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null);
  const environment = useEnvironment(air, quality !== 'low');

  useEffect(() => {
    scene.environment = environment;
    scene.environmentIntensity = air.ambient;
    return () => {
      scene.environment = null;
    };
  }, [scene, environment, air]);

  // useMemo：最初の1こまから、正しい光で描く。色の調子は、描き方の組み立てにも要るので、描く前に決めておく。
  useMemo(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = air.exposure;
    look.uSunDirection.value.copy(air.sunDirection);
    look.uHaze.value.set(air.haze);
    look.uHazeSun.value.set(air.haze).lerp(new THREE.Color(air.halo), 0.7);
    look.uHazeDensity.value = air.hazeDensity;
    // 軽い画質では、半球の光（下の hemisphereLight）が、同じ役目をする。
    const ambient = quality === 'low' ? 0 : air.ambient;
    look.uAmbientSky.value.set(air.middle).multiplyScalar(ambient * 1.75);
    look.uAmbientGround.value.set(air.bounce).multiplyScalar(ambient * 1.2);
    look.uLamp.value = air.lamp;
    look.uWindow.value = air.window;
    look.uSnow.value = air.snow;
    look.uShadowTint.value.set(air.shadowTint);
    look.uLightTint.value.set(air.lightTint);
    look.uGrade.value.set(air.saturation, air.contrast);
    look.uNoise.value = noiseTexture();
  }, [gl, air, quality]);
  useMemo(() => {
    if (!assets) return;
    look.uLightMap.value = assets.light;
    look.uSpan.value = assets.span;
  }, [assets]);
  useEffect(
    () => () => {
      // ひろばの外（花壇・ゲームの部屋・アバター作り）では、ふつうの材質に戻す。
      look.uHazeDensity.value = 0;
      look.uAmbientSky.value.set(0);
      look.uAmbientGround.value.set(0);
      look.uLamp.value = 0;
      look.uSnow.value = 0;
      look.uLightMap.value = noLight;
      look.uShadowTint.value.set('#808080');
      look.uLightTint.value.set('#ffffff');
      look.uGrade.value.set(1, 1);
    },
    [],
  );

  const live = quality === 'high';
  // biome-ignore lint/correctness/useExhaustiveDependencies: 光か建物が変わったら、影を描き直す
  useEffect(() => {
    // 毎こまは描かない（人の影の動きは、数こまに1回でも、なめらかに見える）。
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    // 木や草が出そろったあとに、もう一度。
    const timers = live
      ? []
      : [120, 700].map((wait) =>
          setTimeout(() => {
            gl.shadowMap.needsUpdate = true;
          }, wait),
        );
    return () => timers.forEach(clearTimeout);
  }, [gl, live, air, assets, shown]);

  const frame = useRef(0);
  useFrame((_, dt) => {
    if (live && frame.current++ % shadowEvery === 0) gl.shadowMap.needsUpdate = true;
    look.uTime.value += Math.min(dt, 0.05);
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = air.exposure;
  });

  // 軽い画質では影のふちをぼかさないので、影の絵は同じ細かさにする（描くのは、初めの数回だけ）。
  const size = 2048;
  const position = useMemo(() => air.sunDirection.clone().multiplyScalar(70), [air]);
  return (
    <>
      <directionalLight
        key={size}
        ref={sun}
        position={position}
        color={air.sunColor}
        intensity={air.sunIntensity}
        castShadow
        shadow-mapSize={[size, size]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
        shadow-radius={quality === 'low' ? 1 : 2.4}
        shadow-camera-left={-SHADOW_SPAN}
        shadow-camera-right={SHADOW_SPAN}
        shadow-camera-top={SHADOW_SPAN}
        shadow-camera-bottom={-SHADOW_SPAN}
        shadow-camera-near={10}
        shadow-camera-far={135}
      />
      {quality === 'low' && <hemisphereLight args={[air.middle, air.bounce, air.ambient * 2.1]} />}
    </>
  );
}
