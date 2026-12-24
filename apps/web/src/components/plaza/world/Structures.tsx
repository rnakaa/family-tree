import { type PortalId, portals } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import { patch, worldMaterial } from '../look/surface';
import { look } from '../look/uniforms';
import type { WorldAssets, WorldPart } from '../look/world';

/** 扉のある入口と、開いたときの角度。 */
const doors: Partial<Record<PortalId, number>> = { checkers: 1.75, chess: 1.8, 'deep-line': 1.7 };

function Part({ part, material }: { part: WorldPart; material: THREE.Material }) {
  return (
    <mesh
      geometry={part.geometry}
      material={material}
      scale={part.extent}
      castShadow
      receiveShadow
      // 影には、ねじや鎖のような細かい部品は要らない。
      onBeforeShadow={() => part.geometry.setDrawRange(0, part.coarse)}
      onAfterShadow={() => part.geometry.setDrawRange(0, Number.POSITIVE_INFINITY)}
    />
  );
}

/** 入口の扉。前の輪に近づくと、ひとりでに開いて、中の明かりが見える。 */
function Door({
  id,
  part,
  material,
  state,
}: {
  id: PortalId;
  part: WorldPart;
  material: THREE.Material;
  state: PlazaState;
}) {
  const leaf = useRef<THREE.Group>(null);
  const angle = useRef({ value: 0, speed: 0 });
  const spec = portals.find((portal) => portal.id === id)!;
  useFrame((_, rawDt) => {
    if (!leaf.current) return;
    const dt = Math.min(rawDt, 0.05);
    let near = false;
    for (const pose of state.poses.values())
      if (Math.hypot(pose.x - spec.trigger.x, pose.z - spec.trigger.z) < spec.trigger.r + 0.4)
        near = true;
    // 重い木の扉：ゆっくり動き出し、開ききる手前で少しはずむ。
    const goal = near ? doors[id]! : 0;
    const swing = angle.current;
    swing.speed += ((goal - swing.value) * 16 - swing.speed * 6.4) * dt;
    swing.value = Math.max(0, swing.value + swing.speed * dt);
    leaf.current.rotation.y = -swing.value;
  });
  return (
    <group matrix={part.pivot} matrixAutoUpdate={false}>
      <group ref={leaf}>
        <Part part={part} material={material} />
      </group>
    </group>
  );
}

/** 波にゆれる潜水艇。 */
function Submarine({ part, material }: { part: WorldPart; material: THREE.Material }) {
  const body = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!body.current) return;
    const t = look.uTime.value;
    body.current.position.y = Math.sin(t * 1.4) * 0.035;
    body.current.rotation.set(Math.sin(t * 0.9) * 0.035, 0, Math.sin(t * 1.1 + 1) * 0.025);
  });
  return (
    <group matrix={part.pivot} matrixAutoUpdate={false}>
      <group ref={body}>
        <Part part={part} material={material} />
      </group>
    </group>
  );
}

/** 塔の旗。さおの側をとめて、先ほど大きくはためく。 */
function Flag({ part }: { part: WorldPart }) {
  const material = useMemo(() => {
    const cloth = new THREE.MeshLambertMaterial({ color: '#b13a44', side: THREE.DoubleSide });
    cloth.onBeforeCompile = (shader) =>
      patch(shader, {
        vertexHead: 'uniform float uTime;',
        vertexMove: `
  float along = max(0.0, transformed.x);
  float wave = sin(along * 7.5 - uTime * 6.2) * 0.6 + sin(along * 12.0 - uTime * 9.0 + transformed.y * 3.0) * 0.25;
  transformed.z += wave * along * 0.16;
  transformed.y -= along * along * 0.12;`,
      });
    cloth.customProgramCacheKey = () => 'plaza-flag';
    return cloth;
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group matrix={part.pivot} matrixAutoUpdate={false}>
      <mesh
        geometry={part.geometry}
        material={material}
        scale={part.extent}
        castShadow
        frustumCulled={false}
      />
    </group>
  );
}

/** 灯台の光。暗くなると、ゆっくり回る。 */
function Beam({ strength }: { strength: number }) {
  const spec = portals.find((portal) => portal.id === 'deep-line');
  const group = useRef<THREE.Group>(null);
  const assets = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(2.6, 0.16, 30, 20, 1, true)
      .translate(0, 15, 0)
      .rotateX(Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uStrength: { value: strength } },
      vertexShader: /* glsl */ `
        varying float vAlong;
        varying vec3 vNormalView;
        varying vec3 vEye;
        void main() {
          vAlong = position.z / 30.0;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vEye = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uStrength;
        varying float vAlong;
        varying vec3 vNormalView;
        varying vec3 vEye;
        void main() {
          float soft = pow(abs(dot(normalize(vNormalView), normalize(vEye))), 2.2);
          float fade = pow(1.0 - vAlong, 1.7);
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.52) * soft * fade * 0.42 * uStrength, 1.0);
        }
      `,
    });
    return { geometry, material };
  }, [strength]);
  useEffect(
    () => () => {
      assets.geometry.dispose();
      assets.material.dispose();
    },
    [assets],
  );
  useFrame(() => {
    if (group.current) group.current.rotation.y = look.uTime.value * 0.42;
  });
  if (!spec) return null;
  const back = 0.3;
  return (
    <group
      ref={group}
      position={[
        spec.body.x - Math.sin(spec.rotation) * back,
        4.1,
        spec.body.z - Math.cos(spec.rotation) * back,
      ]}
    >
      <mesh geometry={assets.geometry} material={assets.material} />
      <mesh geometry={assets.geometry} material={assets.material} rotation={[0, Math.PI, 0]} />
    </group>
  );
}

/** 建物・噴水・ベンチ・街灯・敷石・木の幹。動かない物は、まとめて1回で描く。 */
export function Structures({
  assets,
  state,
  beam,
}: {
  assets: WorldAssets;
  state: PlazaState;
  /** 灯台の光の強さ（昼は0）。 */
  beam: number;
}) {
  const material = useMemo(() => worldMaterial(assets), [assets]);
  useEffect(() => () => material.dispose(), [material]);
  const part = (name: string) => assets.parts.get(name);
  const flag = part('flag-chess');
  const sub = part('sub');
  return (
    <group>
      <Part part={part('world')!} material={material} />
      {(Object.keys(doors) as PortalId[]).map((id) => {
        const door = part(`door-${id}`);
        return door && <Door key={id} id={id} part={door} material={material} state={state} />;
      })}
      {flag && <Flag part={flag} />}
      {sub && <Submarine part={sub} material={material} />}
      {beam > 0 && <Beam strength={beam} />}
    </group>
  );
}
