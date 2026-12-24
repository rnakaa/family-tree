import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { detectQuality } from '../quality';

/** 映りこむ部屋：温かい壁と天井、左の大きな窓、奥と右の小さな窓、天井の灯り。 */
function parlour(): THREE.Scene {
  const scene = new THREE.Scene();
  // 面ごとの色（右・左・天井・床・手前・奥）。
  const walls = ['#a5876a', '#a5876a', '#e6d3b8', '#5f412b', '#98795c', '#98795c'];
  scene.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(20, 12, 20),
      walls.map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })),
    ),
  );
  const pane = (at: [number, number, number], width: number, height: number, power: number) => {
    const material = new THREE.MeshBasicMaterial({ color: '#fff1dc', side: THREE.DoubleSide });
    material.color.multiplyScalar(power);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  pane([-9, 3, 2.6], 4, 5, 9);
  pane([-9, 3, -2.6], 4, 5, 9);
  pane([2, 3, -9.4], 3.4, 4, 5);
  pane([9.4, 2.6, -3], 3, 4, 3);
  pane([0, 5.6, 0], 3, 3, 6);
  return scene;
}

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
    const room = parlour();
    const target = generator.fromScene(room, 0.03, 0.1, 30, { size: 64 });
    scene.environment = target.texture;
    scene.environmentIntensity = trim;
    room.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      for (const material of [object.material].flat()) material.dispose();
    });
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
