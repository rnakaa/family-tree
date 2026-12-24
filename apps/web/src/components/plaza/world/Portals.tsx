import {
  type BuildingId,
  buildings,
  type Circle,
  type PortalId,
  portals,
} from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import { soft } from '../look/surface';
import type { WorldAssets } from '../look/world';

/** 表に足したばかりのゲームの入口（建物は、あとで作る）。 */
function PlainHut() {
  const assets = useMemo(
    () => ({ wall: soft('#efe4d2'), roof: soft('#b5654a'), door: soft('#6b4a33') }),
    [],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) material.dispose();
    },
    [assets],
  );
  return (
    <group>
      <mesh material={assets.wall} position={[0, 1, 0]}>
        <boxGeometry args={[2.2, 2, 2.2]} />
      </mesh>
      <mesh material={assets.roof} position={[0, 2.6, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[1.9, 1.2, 4]} />
      </mesh>
      <mesh material={assets.door} position={[0, 0.7, 1.11]}>
        <boxGeometry args={[0.8, 1.4, 0.05]} />
      </mesh>
    </group>
  );
}

/** 入口の前の、立つ場所の輪。近くに来るとふくらんで光る。 */
function TriggerRing({
  trigger,
  color,
  state,
}: {
  trigger: Circle;
  color: string;
  state: PlazaState;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
    [color],
  );
  const glow = useRef(0);
  useFrame(({ clock }, dt) => {
    if (!mesh.current) return;
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    const inside = !!self && Math.hypot(self.x - trigger.x, self.z - trigger.z) < trigger.r;
    glow.current += ((inside ? 1 : 0) - glow.current) * Math.min(1, dt * 6);
    const pulse = Math.sin(clock.elapsedTime * 2.4) * 0.5 + 0.5;
    mesh.current.scale.setScalar(1 + glow.current * 0.18 + pulse * 0.04);
    material.opacity = 0.35 + pulse * 0.15 + glow.current * 0.45;
  });
  return (
    <mesh
      ref={mesh}
      material={material}
      position={[trigger.x, 0.05, trigger.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[trigger.r * 0.72, trigger.r, 48]} />
    </mesh>
  );
}

/** 広場のまわりの入口（rnakaa/family-tree#5）と建物（#25）の、前に立つ場所の輪。 */
export function Portals({ assets, state }: { assets: WorldAssets; state: PlazaState }) {
  return (
    <group>
      {portals.map((spec) => (
        <group key={spec.id}>
          {/* 表に足したばかりのゲームで、まだ形を作っていない入口。 */}
          {!assets.signs.has(spec.id) && (
            <group position={[spec.body.x, 0, spec.body.z]} rotation={[0, spec.rotation, 0]}>
              <PlainHut />
            </group>
          )}
          <TriggerRing
            trigger={spec.trigger}
            color={spec.game ? '#ffe3a0' : '#dfeaf0'}
            state={state}
          />
        </group>
      ))}
      {buildings.map((spec) => (
        <TriggerRing key={spec.id} trigger={spec.trigger} color="#ffd9a6" state={state} />
      ))}
    </group>
  );
}

/** 入口の前に立っているかを見て、変わったときだけ知らせる。 */
export function PortalWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (id: PortalId | null) => void;
}) {
  const current = useRef<PortalId | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: PortalId | null = null;
    if (self && self.speed < 2.5) {
      for (const spec of portals) {
        if (Math.hypot(self.x - spec.trigger.x, self.z - spec.trigger.z) < spec.trigger.r) {
          found = spec.id;
          break;
        }
      }
    }
    if (found !== current.current) {
      current.current = found;
      onNear(found);
    }
  });
  return null;
}

/** 建物の前に立っているかを見て、変わったときだけ知らせる。 */
export function BuildingWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (id: BuildingId | null) => void;
}) {
  const current = useRef<BuildingId | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: BuildingId | null = null;
    if (self && self.speed < 2.5) {
      for (const spec of buildings) {
        if (Math.hypot(self.x - spec.trigger.x, self.z - spec.trigger.z) < spec.trigger.r) {
          found = spec.id;
          break;
        }
      }
    }
    if (found !== current.current) {
      current.current = found;
      onNear(found);
    }
  });
  return null;
}
