import { FOUNTAIN_RADIUS } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import { soft } from '../look/surface';

/** 噴水のふちから、これだけの近さなら「コインを投げる」を出す（#43）。 */
const FOUNTAIN_NEAR = 2.2;
/** コインが飛んでいる時間と、落ちてから光る時間（秒）。 */
const FLIGHT = 0.9;
const GLOW = 1.1;
const SPARKLES = 12;

/** きらきらの形：まん中が明るく、ふちがぼやける丸（点のままだと四角く見える）。 */
function sparkleTexture(): THREE.Texture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    );
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 噴水の近くにいるかを見張る（「コインを投げる」ボタンを出す）。 */
export function FountainWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (near: boolean) => void;
}) {
  const current = useRef(false);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    const near =
      !!self &&
      !state.seat &&
      self.speed < 2.5 &&
      Math.hypot(self.x, self.z) < FOUNTAIN_RADIUS + FOUNTAIN_NEAR;
    if (near === current.current) return;
    current.current = near;
    onNear(near);
  });
  return null;
}

/**
 * 噴水に投げたコイン（#43）。自分の手元から弧を描いて池に落ち、水の輪が広がって、きらっと光る。
 * tossedAt が変わるたびに1回投げる。
 */
export function CoinToss({ state, tossedAt }: { state: PlazaState; tossedAt: number | null }) {
  const coin = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const sparkles = useRef<THREE.Points>(null);
  const flight = useRef<{
    from: THREE.Vector3;
    to: THREE.Vector3;
    start: number;
  } | null>(null);
  const materials = useMemo(
    () => ({
      // 光を受けない明るい金色（遠くからでも、飛んでいくのが見えるように）。
      coin: new THREE.MeshBasicMaterial({ color: '#ffd23f' }),
      rim: soft('#e0a800'),
      ring: new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, depthWrite: false }),
      sparkle: new THREE.PointsMaterial({
        color: '#fff2a8',
        size: 0.35,
        map: sparkleTexture(),
        transparent: true,
        depthWrite: false,
      }),
    }),
    [],
  );
  const sparkleGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKLES * 3), 3));
    return geometry;
  }, []);
  useEffect(
    () => () => {
      materials.sparkle.map?.dispose();
      for (const material of Object.values(materials)) material.dispose();
      sparkleGeometry.dispose();
    },
    [materials, sparkleGeometry],
  );

  useEffect(() => {
    if (tossedAt === null) return;
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (!self) return;
    // 噴水の真ん中の方へ、池のどこか（真ん中の柱は、よける）に落ちる。
    const angle = Math.atan2(self.z, self.x) + (Math.random() - 0.5) * 0.9;
    const radius = 1.4 + Math.random() * 1.1;
    flight.current = {
      from: new THREE.Vector3(self.x, 1.1, self.z),
      to: new THREE.Vector3(Math.cos(angle) * radius, 0.43, Math.sin(angle) * radius),
      start: -1,
    };
  }, [tossedAt, state]);

  useFrame(({ clock }) => {
    const current = flight.current;
    if (!coin.current || !ring.current || !sparkles.current) return;
    if (!current) {
      coin.current.visible = false;
      ring.current.visible = false;
      sparkles.current.visible = false;
      return;
    }
    if (current.start < 0) current.start = clock.elapsedTime;
    const age = clock.elapsedTime - current.start;
    const k = Math.min(1, age / FLIGHT);
    // 弧：まっすぐ進みながら、上へ上がって落ちる。くるくる回る。
    coin.current.visible = k < 1;
    coin.current.position.lerpVectors(current.from, current.to, k);
    coin.current.position.y += Math.sin(k * Math.PI) * 1.6;
    coin.current.rotation.set(age * 14, 0, age * 5);
    const after = age - FLIGHT;
    const glowing = after >= 0 && after < GLOW;
    ring.current.visible = glowing;
    sparkles.current.visible = glowing;
    if (glowing) {
      const t = after / GLOW;
      ring.current.position.set(current.to.x, 0.465, current.to.z);
      ring.current.scale.setScalar(0.2 + t * 1.3);
      materials.ring.opacity = 0.8 * (1 - t);
      const positions = sparkleGeometry.getAttribute('position') as THREE.BufferAttribute;
      for (let index = 0; index < SPARKLES; index++) {
        const around = (index / SPARKLES) * Math.PI * 2;
        const lift = Math.sin(t * Math.PI) * (0.4 + (index % 3) * 0.15);
        positions.setXYZ(
          index,
          current.to.x + Math.cos(around) * (0.15 + t * 0.5),
          0.48 + lift,
          current.to.z + Math.sin(around) * (0.15 + t * 0.5),
        );
      }
      positions.needsUpdate = true;
      materials.sparkle.opacity = 1 - t;
    }
    if (after >= GLOW) flight.current = null;
  });

  return (
    <group>
      <mesh ref={coin} material={materials.coin} visible={false}>
        <cylinderGeometry args={[0.16, 0.16, 0.035, 24]} />
        <mesh material={materials.rim}>
          <torusGeometry args={[0.16, 0.022, 6, 24]} />
        </mesh>
      </mesh>
      <mesh ref={ring} material={materials.ring} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.26, 0.4, 32]} />
      </mesh>
      <points
        ref={sparkles}
        geometry={sparkleGeometry}
        material={materials.sparkle}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}
