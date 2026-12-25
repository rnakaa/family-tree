import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SOIL_TOP, seeded } from './layout';

/** じょうろの水と、咲いたときの花びら（#45）。 */

export interface Spot {
  x: number;
  z: number;
}

/** 水をやると、花壇の上にじょうろが出て、水が弧をえがいて落ちる。 */
export const POUR_SECONDS = 2.6;

export function WateringCan({ target, at }: { target: Spot | null; at: number }) {
  const can = useRef<THREE.Group>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const splash = useRef<THREE.InstancedMesh>(null);
  const COUNT = 90;
  const assets = useMemo(() => {
    const enamel = new THREE.MeshStandardMaterial({
      color: '#2f7f8c',
      roughness: 0.28,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: '#d9a850',
      roughness: 0.3,
      metalness: 0.55,
    });
    const profile = [
      [0.001, 0],
      [0.15, 0],
      [0.165, 0.02],
      [0.17, 0.12],
      [0.155, 0.22],
      [0.12, 0.27],
      [0.115, 0.285],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const spout = new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.14, 0.07, 0),
        new THREE.Vector3(-0.3, 0.1, 0),
        new THREE.Vector3(-0.42, 0.31, 0),
      ),
      12,
      0.022,
      8,
    );
    const handle = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.07, 0.27, 0),
        new THREE.Vector3(0.02, 0.43, 0),
        new THREE.Vector3(0.18, 0.4, 0),
        new THREE.Vector3(0.24, 0.24, 0),
        new THREE.Vector3(0.16, 0.09, 0),
      ]),
      22,
      0.014,
      7,
    );
    const random = seeded('drops');
    return {
      enamel,
      brass,
      water: new THREE.MeshBasicMaterial({
        color: '#d8f2ff',
        transparent: true,
        opacity: 0.8,
        toneMapped: false,
      }),
      body: new THREE.LatheGeometry(profile, 24),
      spout,
      handle,
      rose: new THREE.CylinderGeometry(0.058, 0.026, 0.055, 14),
      drop: new THREE.SphereGeometry(1, 6, 5),
      seeds: Array.from({ length: COUNT }, (_, i) => ({
        delay: (i / COUNT) * 0.42,
        side: random() - 0.5,
        reach: random(),
        speed: 0.85 + random() * 0.3,
      })),
    };
  }, []);
  useEffect(
    () => () => {
      for (const item of [
        assets.enamel,
        assets.brass,
        assets.water,
        assets.body,
        assets.spout,
        assets.handle,
        assets.rose,
        assets.drop,
      ])
        item.dispose();
    },
    [assets],
  );
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    if (!can.current || !drops.current || !splash.current) return;
    const age = (performance.now() - at) / 1000;
    const active = target !== null && age >= 0 && age < POUR_SECONDS;
    can.current.visible = active;
    drops.current.visible = active;
    splash.current.visible = active;
    if (!active || !target) return;
    const smooth = (from: number, to: number) => THREE.MathUtils.smoothstep(age, from, to);
    const show = smooth(0, 0.35) * (1 - smooth(2.25, POUR_SECONDS));
    const tilt = smooth(0.2, 0.6) * (1 - smooth(1.95, 2.3));
    // 右から左へ、花壇をなでるように動かす。
    const sweep = 0.62 - smooth(0.4, 2.1) * 0.85;
    can.current.position.set(
      target.x + sweep + 0.42,
      1.12 + (1 - show) * 0.35 + Math.sin(age * 5) * 0.012,
      target.z + 0.12,
    );
    can.current.rotation.set(0, 0.12, tilt * 0.72);
    can.current.scale.setScalar(Math.max(0.001, show) * 1.15);
    const mouth = new THREE.Vector3(-0.45, 0.34, 0).applyMatrix4(can.current.matrixWorld);
    assets.seeds.forEach((seed, i) => {
      const cycle = 0.45;
      const local = age - 0.55 - seed.delay;
      const pouring = local > 0 && age < 2.15;
      const t = pouring ? local % cycle : -1;
      const fall = t * seed.speed;
      const y = mouth.y - 0.15 * fall - 4.6 * fall * fall;
      const alive = t >= 0 && y > SOIL_TOP;
      const x = mouth.x - fall * (0.35 + seed.reach * 0.5);
      const z = mouth.z + seed.side * (0.05 + fall * 1.1);
      const thin = alive ? 0.0065 : 0;
      matrix.makeScale(thin, thin * (1.6 + fall * 5), thin).setPosition(x, y, z);
      drops.current?.setMatrixAt(i, matrix);
      // 土に当たって、小さくはねる。
      const hit = t >= 0 && !alive ? Math.min(1, (SOIL_TOP + 0.05 - y) * 1.6) : 1;
      const ring = hit < 1 ? (1 - hit) * 0.012 : 0;
      matrix
        .makeScale(ring, ring, ring)
        .setPosition(
          x + seed.side * hit * 0.12,
          SOIL_TOP + 0.03 + Math.sin(hit * Math.PI) * 0.06,
          z + (seed.reach - 0.5) * hit * 0.1,
        );
      splash.current?.setMatrixAt(i, matrix);
    });
    drops.current.instanceMatrix.needsUpdate = true;
    splash.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <group ref={can} visible={false}>
        <mesh geometry={assets.body} material={assets.enamel} />
        <mesh geometry={assets.spout} material={assets.enamel} />
        <mesh geometry={assets.handle} material={assets.brass} />
        <mesh
          geometry={assets.rose}
          material={assets.brass}
          position={[-0.44, 0.33, 0]}
          rotation={[0, 0, 0.95]}
        />
        <mesh material={assets.brass} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.163, 0.009, 6, 28]} />
        </mesh>
      </group>
      <instancedMesh
        ref={drops}
        args={[assets.drop, assets.water, COUNT]}
        visible={false}
        frustumCulled={false}
      />
      <instancedMesh
        ref={splash}
        args={[assets.drop, assets.water, COUNT]}
        visible={false}
        frustumCulled={false}
      />
    </group>
  );
}

/** 咲いたとき、その花の色の花びらが舞い上がって、ひらひら落ちる。 */
export function BloomBurst({
  target,
  at,
  colors,
}: {
  target: Spot | null;
  at: number;
  colors: readonly string[];
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const COUNT = 70;
  const assets = useMemo(() => {
    const petal = new THREE.PlaneGeometry(0.055, 0.075, 2, 3);
    const position = petal.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const [x, y] = [position.getX(i), position.getY(i)];
      position.setX(i, x * (1 - Math.max(0, -y) * 14));
      position.setZ(i, x * x * 9 + y * y * 3);
    }
    petal.computeVertexNormals();
    const random = seeded('burst');
    return {
      petal,
      look: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      seeds: Array.from({ length: COUNT }, () => ({
        angle: random() * 7,
        speed: 0.35 + random() * 1.0,
        up: 1.7 + random() * 1.5,
        spin: 2 + random() * 5,
        phase: random() * 7,
        delay: random() * 0.25,
      })),
    };
  }, []);
  useEffect(
    () => () => {
      assets.petal.dispose();
      assets.look.dispose();
    },
    [assets],
  );
  useEffect(() => {
    const color = new THREE.Color();
    for (let i = 0; i < COUNT; i++)
      mesh.current?.setColorAt(i, color.set(colors[i % colors.length] ?? '#ffffff'));
    if (mesh.current?.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [colors]);
  const temp = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    if (!mesh.current) return;
    const age = (performance.now() - at) / 1000;
    const active = target !== null && age >= 0 && age < 4.2;
    mesh.current.visible = active;
    if (!active || !target) return;
    assets.seeds.forEach((seed, i) => {
      const t = Math.max(0, age - seed.delay);
      // のぼるときは速く、落ちるときは空気に乗ってゆっくり。
      const rise = seed.up * (1 - Math.exp(-t * 2.6)) * 0.5;
      const y = SOIL_TOP + 0.4 + rise - Math.max(0, t - 0.7) * 0.36;
      const out = seed.speed * (1 - Math.exp(-t * 1.8)) * 0.8;
      temp.position.set(
        target.x + Math.cos(seed.angle) * out + Math.sin(t * 2.2 + seed.phase) * 0.09,
        y,
        target.z + Math.sin(seed.angle) * out * 0.7,
      );
      temp.rotation.set(t * seed.spin, seed.phase + t, Math.sin(t * 3 + seed.phase));
      temp.scale.setScalar(
        t <= 0 ? 0 : Math.min(1, t * 6) * Math.min(1, Math.max(0, (4 - age) * 1.4)),
      );
      temp.updateMatrix();
      mesh.current?.setMatrixAt(i, temp.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[assets.petal, assets.look, COUNT]}
      visible={false}
      frustumCulled={false}
    />
  );
}
