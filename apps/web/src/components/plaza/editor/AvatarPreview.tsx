import type { AvatarConfig } from '@family-tree/plaza';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { Avatar, type EmoteSignal } from '../avatar/Avatar';
import { DustProvider } from '../avatar/Dust';
import { damp } from '../avatar/motion';
import { soft } from '../look/surface';

export type PreviewFocus = 'face' | 'body';

const views: Record<PreviewFocus, { position: THREE.Vector3; target: THREE.Vector3 }> = {
  face: { position: new THREE.Vector3(0, 1.32, 3.1), target: new THREE.Vector3(0, 1.04, 0) },
  body: { position: new THREE.Vector3(0, 1.0, 4.8), target: new THREE.Vector3(0, 0.7, 0) },
};

function CameraFocus({ focus }: { focus: PreviewFocus }) {
  const { camera } = useThree();
  const target = useRef(views.body.target.clone());
  useFrame((_, dt) => {
    const view = views[focus];
    const k = Math.min(dt, 0.1);
    camera.position.x = damp(camera.position.x, view.position.x, 5, k);
    camera.position.y = damp(camera.position.y, view.position.y, 5, k);
    camera.position.z = damp(camera.position.z, view.position.z, 5, k);
    target.current.lerp(view.target, 1 - Math.exp(-5 * k));
    camera.lookAt(target.current);
  });
  return null;
}

/** 足元の小さな花の台。 */
function Pedestal() {
  const stone = useMemo(() => soft('#f4ede1'), []);
  const grass = useMemo(() => soft('#9ddb7a'), []);
  const petals = useMemo(() => ['#ff9ec4', '#ffd66e', '#c7a6ff', '#ffffff', '#8fdcf2'], []);
  const flowers = useMemo(
    () =>
      Array.from({ length: 22 }, (_, index) => {
        const angle = (index / 22) * Math.PI * 2 + (index % 3) * 0.2;
        const r = 0.75 + (index % 4) * 0.08;
        return {
          x: Math.cos(angle) * r,
          z: Math.sin(angle) * r,
          color: petals[index % petals.length]!,
        };
      }),
    [petals],
  );
  return (
    <group>
      <mesh material={stone} position={[0, -0.09, 0]}>
        <cylinderGeometry args={[1.05, 1.15, 0.18, 48]} />
      </mesh>
      <mesh material={grass} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.98, 48]} />
      </mesh>
      {flowers.map((flower) => (
        <mesh key={`${flower.x}-${flower.z}`} position={[flower.x, 0.06, flower.z]}>
          <sphereGeometry args={[0.055, 10, 8]} />
          <meshStandardMaterial color={flower.color} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * アバター作りの見本。ドラッグで向きを変えられ、はなすと少しして正面へ戻る。
 * 頭はカーソルの方を向く。
 */
export function AvatarPreview({
  config,
  focus,
  emote,
}: {
  config: AvatarConfig;
  focus: PreviewFocus;
  emote: EmoteSignal | undefined;
}) {
  const pose = useMemo<Pose>(
    () => ({ x: 0, y: 0, z: 0, r: 0, speed: 0, mode: 0, bornAt: 0, lift: 0 }),
    [],
  );
  const pointer = useRef({ x: 0, y: 0 });
  const drag = useRef<{ x: number; r: number; at: number } | null>(null);
  const released = useRef(0);
  const container = useRef<HTMLDivElement>(null);
  const emoteRef = useRef(emote);
  emoteRef.current = emote;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const move = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      // 見本の外にカーソルがあるときは、正面を向いておく。
      const inside = Math.abs(x) <= 1 && Math.abs(y) <= 1;
      pointer.current.x = inside ? x : 0;
      pointer.current.y = inside ? y : 0;
      if (drag.current) pose.r = drag.current.r + (event.clientX - drag.current.x) * 0.012;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [pose]);

  return (
    <div
      ref={container}
      className="size-full cursor-grab touch-none active:cursor-grabbing"
      onPointerDown={(event) => {
        drag.current = { x: event.clientX, r: pose.r, at: performance.now() };
      }}
      onPointerUp={() => {
        drag.current = null;
        released.current = performance.now();
      }}
      onPointerLeave={() => {
        if (drag.current) released.current = performance.now();
        drag.current = null;
      }}
    >
      <Canvas
        flat
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 30, near: 0.1, far: 50, position: [0, 1.0, 4.8] }}
      >
        <hemisphereLight args={['#fff6ee', '#d6e8c4', 1.25]} />
        <directionalLight position={[2, 4, 3]} intensity={1.25} />
        <CameraFocus focus={focus} />
        <ReturnToFront pose={pose} drag={drag} released={released} />
        <Pedestal />
        <DustProvider>
          <Avatar
            config={config}
            pose={pose}
            preview
            pointer={pointer.current}
            signal={() => emoteRef.current}
          />
        </DustProvider>
      </Canvas>
    </div>
  );
}

/** 手をはなして2秒たったら、ゆっくり正面を向く。 */
function ReturnToFront({
  pose,
  drag,
  released,
}: {
  pose: Pose;
  drag: React.RefObject<{ x: number; r: number; at: number } | null>;
  released: React.RefObject<number>;
}) {
  useFrame((_, dt) => {
    if (drag.current || performance.now() - released.current < 2000) return;
    const turn = Math.PI * 2;
    const wrapped = ((((pose.r + Math.PI) % turn) + turn) % turn) - Math.PI;
    pose.r = damp(wrapped, 0, 2.5, Math.min(dt, 0.1));
  });
  return null;
}
