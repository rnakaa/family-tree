import { type GameId, gameEntry, type RoomMember } from '@family-tree/plaza';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Crown } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { Avatar, type EmoteSignal, headTop } from '../avatar/Avatar';
import { DustProvider } from '../avatar/Dust';
import { damp, dampAngle } from '../avatar/motion';
import { toon } from '../palette';
import type { QualitySettings } from '../quality';

const SPACING = 1.35;
const WALK = 2.2;
const FOV = 30;

interface Slot {
  pose: Pose;
  /** 立つ場所。変わったら歩いていく。 */
  x: number;
  z: number;
  signal: EmoteSignal | undefined;
}

/** 遊ぶ人は前の列、見る人は後ろの列に並ぶ。 */
function layout(members: RoomMember[]): Map<string, { x: number; z: number }> {
  const spots = new Map<string, { x: number; z: number }>();
  const rows = [
    { list: members.filter((member) => member.role === 'player'), z: 0.6 },
    { list: members.filter((member) => member.role === 'spectator'), z: -1.1 },
  ];
  for (const row of rows) {
    row.list.forEach((member, index) => {
      spots.set(member.id, { x: (index - (row.list.length - 1) / 2) * SPACING, z: row.z });
    });
  }
  return spots;
}

function checkerTexture(light: string, dark: string, cells: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const size = 256 / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? light : dark;
      ctx.fillRect(x * size, y * size, size, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * ゲームごとの床（ゲームの表の stage、#32）。盤は市松（チェスは木目）、トロッコは岩場と線路、
 * そのほか（これから足すゲーム）は、何もない床。
 */
function Floor({ game }: { game: GameId }) {
  const assets = useMemo(() => {
    const stage = gameEntry(game).stage;
    if (stage === 'trolley') {
      return {
        top: toon('#8d7c6a'),
        rim: toon('#6c5d4f'),
        rail: toon('#5b5f68'),
        wood: toon('#7a4f30'),
        lava: new THREE.MeshBasicMaterial({ color: '#ff7a2a' }),
      };
    }
    if (stage === 'plain') {
      return { top: toon('#d9cfbf'), rim: toon('#b3a792'), rail: null, wood: null, lava: null };
    }
    const [light, dark, rim] =
      game === 'chess' ? ['#f1e3c6', '#9a6b47', '#5c3d29'] : ['#f7f3ea', '#2b2730', '#c9b9a4'];
    return {
      top: new THREE.MeshToonMaterial({ map: checkerTexture(light!, dark!, 14) }),
      rim: toon(rim!),
      rail: null,
      wood: null,
      lava: null,
    };
  }, [game]);
  useEffect(
    () => () => {
      for (const material of Object.values(assets)) {
        if (material instanceof THREE.MeshToonMaterial) material.map?.dispose();
        material?.dispose();
      }
    },
    [assets],
  );
  return (
    <group>
      <mesh material={assets.rim} position={[0, -0.16, 0]}>
        <cylinderGeometry args={[6.1, 6.3, 0.3, 64]} />
      </mesh>
      <mesh material={assets.top} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <circleGeometry args={[5.9, 64]} />
      </mesh>
      {assets.rail && assets.wood && assets.lava && (
        <group position={[0, 0, -3.2]}>
          {[-0.45, 0.45].map((x) => (
            <mesh
              key={x}
              material={assets.rail}
              position={[x, 0.05, 0]}
              rotation={[0, Math.PI / 2, 0]}
            >
              <boxGeometry args={[0.07, 0.07, 9]} />
            </mesh>
          ))}
          <mesh material={assets.lava} position={[0, -0.2, -1.6]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[40, 3]} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** 人数に合わせてカメラを引く（横に並んだ全員と、足元の台が収まるように）。 */
function StageCamera({ width }: { width: number }) {
  const { camera, size } = useThree();
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const aspect = size.width / Math.max(1, size.height);
    const half = Math.tan(((FOV / 2) * Math.PI) / 180);
    const fit = Math.max(11, (width + 3) / (2 * half * aspect), 3.6 / (2 * half));
    const distance = damp(camera.position.z, Math.min(fit, 22), 3, dt);
    camera.position.set(0, 1.1 + distance * 0.36, distance);
    camera.lookAt(0, 0.75, 0);
  });
  return null;
}

/** 立つ場所へ歩いていき、着いたらこちらを向く。 */
function Walker({ slot }: { slot: Slot }) {
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const { pose } = slot;
    const dx = slot.x - pose.x;
    const dz = slot.z - pose.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.04) {
      const step = Math.min(distance, WALK * dt);
      pose.x += (dx / distance) * step;
      pose.z += (dz / distance) * step;
      pose.speed = WALK;
      pose.mode = 1;
      pose.r = dampAngle(pose.r, Math.atan2(dx, dz), 10, dt);
    } else {
      pose.speed = damp(pose.speed, 0, 10, dt);
      pose.mode = 0;
      pose.r = dampAngle(pose.r, 0, 4, dt);
    }
  });
  return null;
}

/** 名前札を、頭の上に合わせて動かす。 */
function TagProjector({
  slots,
  members,
  tags,
}: {
  slots: Map<string, Slot>;
  members: RoomMember[];
  tags: React.RefObject<Map<string, HTMLElement>>;
}) {
  const { camera, size } = useThree();
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const member of members) {
      const slot = slots.get(member.id);
      const element = tags.current.get(member.id);
      if (!slot || !element) continue;
      const { pose } = slot;
      point.set(pose.x, pose.y + pose.lift + headTop(member.avatar) + 0.12, pose.z).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
      element.style.opacity = point.z < 1 ? '1' : '0';
    }
  });
  return null;
}

/**
 * 部屋の待合。集まった人が台の上に並び、入ってくると空からぽとんと降りてくる。
 */
export function RoomStage({
  game,
  members,
  host,
  selfId,
  quality,
}: {
  game: GameId;
  members: RoomMember[];
  host: string;
  selfId: string | null;
  quality: QualitySettings;
}) {
  const slots = useRef(new Map<string, Slot>()).current;
  const tags = useRef(new Map<string, HTMLElement>());
  const spots = layout(members);

  // 来た人は空から、いる人は新しい場所へ歩く。
  for (const member of members) {
    const spot = spots.get(member.id)!;
    const slot = slots.get(member.id);
    if (slot) {
      slot.x = spot.x;
      slot.z = spot.z;
    } else {
      slots.set(member.id, {
        pose: {
          x: spot.x,
          y: 0,
          z: spot.z,
          r: 0,
          speed: 0,
          mode: 0,
          bornAt: performance.now(),
          lift: 0,
        },
        x: spot.x,
        z: spot.z,
        signal: undefined,
      });
    }
  }
  for (const id of [...slots.keys()]) {
    if (!spots.has(id)) slots.delete(id);
  }
  // 来た人には、みんなで手を振る。
  const ids = members.map((member) => member.id).join(',');
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const current = new Set(ids.split(',').filter(Boolean));
    const previous = known.current;
    known.current = current;
    if (!previous) return;
    const newcomers = [...current].filter((id) => !previous.has(id));
    if (newcomers.length === 0) return;
    const timer = setTimeout(() => {
      for (const [id, slot] of slots) {
        if (!newcomers.includes(id)) slot.signal = { e: 'wave', at: performance.now() };
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [ids, slots]);

  const width = Math.max(0, ...[...spots.values()].map((spot) => Math.abs(spot.x))) * 2;

  return (
    <div className="relative size-full" data-testid="room-stage">
      <Canvas
        flat
        dpr={quality.dpr}
        gl={{ antialias: quality.quality !== 'low', alpha: true }}
        camera={{ fov: FOV, near: 0.1, far: 80, position: [0, 4, 12] }}
        className="plaza-canvas"
      >
        <hemisphereLight args={['#fff6ee', '#c9d7c0', 1.2]} />
        <directionalLight position={[3, 6, 5]} intensity={1.3} />
        {gameEntry(game).stage === 'trolley' && (
          <pointLight position={[0, 0.5, -5]} color="#ff7a2a" intensity={6} distance={9} />
        )}
        <StageCamera width={width} />
        <Floor game={game} />
        <DustProvider>
          {members.map((member) => {
            const slot = slots.get(member.id);
            if (!slot) return null;
            return (
              <group key={member.id}>
                <Walker slot={slot} />
                <Avatar
                  config={member.avatar}
                  pose={slot.pose}
                  self={member.id === selfId}
                  signal={() => slot.signal}
                  neighbors={() => [...slots.values()].map((entry) => entry.pose)}
                />
              </group>
            );
          })}
        </DustProvider>
        <TagProjector slots={slots} members={members} tags={tags} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {members.map((member) => (
          <div
            key={member.id}
            ref={(element) => {
              if (element) tags.current.set(member.id, element);
              else tags.current.delete(member.id);
            }}
            className="plaza-label"
          >
            <span
              className={cn(
                'plaza-tag flex items-center gap-1',
                member.id === selfId && 'plaza-tag--self',
                member.away && 'opacity-60',
              )}
            >
              {member.id === host && (
                <Crown className="size-3.5 text-amber-500" aria-label={m.room_host()} />
              )}
              {member.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
