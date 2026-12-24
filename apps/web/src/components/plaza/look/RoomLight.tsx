import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectQuality } from '../quality';

/**
 * 遊ぶ部屋の灯り。窓からの日ざしが影を落とし、ニスを塗った木に、窓と天井の明かりが映りこむ。
 * 軽い画質では、影と映りこみを省く。影は Canvas の shadows で入れる。
 */
export function RoomLight({
  from,
  trim = 0.42,
}: {
  from: [number, number, number] /** 映りこみの強さ。 */;
  trim?: number;
}) {
  const { gl, scene } = useThree();
  const quality = useMemo(detectQuality, []);
  const rich = quality.quality !== 'low';
  const sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    const before = { tone: gl.toneMapping, exposure: gl.toneMappingExposure };
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = 1;
    return () => {
      gl.toneMapping = before.tone;
      gl.toneMappingExposure = before.exposure;
    };
  }, [gl]);
  useEffect(() => {
    if (!rich) return;
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.03);
    scene.environment = target.texture;
    scene.environmentIntensity = trim;
    room.dispose();
    generator.dispose();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, rich, trim]);
  useEffect(() => {
    if (!rich || !sun.current) return;
    const { shadow } = sun.current;
    shadow.mapSize.setScalar(quality.quality === 'high' ? 2048 : 1024);
    Object.assign(shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 30 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.0004;
    shadow.normalBias = 0.02;
    shadow.radius = 5;
  }, [rich, quality]);
  return (
    <>
      <hemisphereLight args={['#fff4e4', '#a98a68', rich ? 0.5 : 1.45]} />
      <directionalLight
        ref={sun}
        castShadow={rich}
        color="#ffe3bd"
        position={from}
        intensity={rich ? 2.15 : 1.8}
      />
    </>
  );
}
