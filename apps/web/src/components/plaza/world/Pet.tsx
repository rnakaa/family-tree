import {
  catalogItem,
  groundHeight,
  isPet,
  PAT_REACH,
  type PetSpecies,
  type PlayerPet,
  RUN_SPEED,
  resolvePosition,
  SITTING,
} from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { damp, dampAngle } from '../avatar/motion';
import { soft } from '../look/surface';
import { type Tappable, tappables } from './tappables';

/**
 * おとものペット（rnakaa/family-tree#44）。持ち主のあとをついてきて、止まると座ったり、毛づくろいしたり、
 * あくびしたりする。位置はサーバーに送らず、持ち主の位置から、それぞれの画面で同じ動きを作る
 * （ひまなときの仕草は、持ち主と時刻から決まる乱数で選ぶので、みんなの画面でだいたいそろう）。
 */

/** ペットどうしが見つけ合うための、いまの位置（持ち主の id ごと）。 */
export const petSpots = new Map<string, { x: number; z: number; idle: boolean }>();

type Mode = 'follow' | 'sit' | 'groom' | 'yawn' | 'happy' | 'greet';

interface Motion {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  mode: Mode;
  modeAt: number;
  stillSince: number;
  lastGreet: number;
  lastPat: number;
}

/** 持ち主の右うしろ（持ち主の向きで）。座っているときは、ベンチの前。 */
function spotNear(owner: Pose): { x: number; z: number } {
  const sitting = owner.mode === SITTING;
  const forward = sitting ? 0.95 : -0.75;
  const right = 0.55;
  const fx = Math.sin(owner.r);
  const fz = Math.cos(owner.r);
  // 右（向きから見て）は (-cos, sin)。
  return {
    x: owner.x + fx * forward - Math.cos(owner.r) * right,
    z: owner.z + fz * forward + Math.sin(owner.r) * right,
  };
}

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** ひまなときの仕草（持ち主と、8秒ごとの区切りで決まる）。 */
function idleMode(ownerId: string, now: number): Mode {
  const slot = Math.floor(now / 8000);
  const roll = hash(`${ownerId}:${slot}`) % 10;
  return roll < 2 ? 'groom' : roll < 3 ? 'yawn' : 'sit';
}

interface Looks {
  color: THREE.Material;
  accent: THREE.Material;
  dark: THREE.Material;
  white: THREE.Material;
}

/** 4本足の動物（ねこ・いぬ・うさぎ・きつね・ドラゴン）。 */
function Quadruped({
  species,
  looks,
  refs,
}: {
  species: PetSpecies;
  looks: Looks;
  refs: PartRefs;
}) {
  const long = species === 'fox' || species === 'dragon' || species === 'cat';
  return (
    <group ref={refs.body} position={[0, 0.2, 0]}>
      <mesh material={looks.color} scale={[0.15, 0.13, long ? 0.24 : 0.2]}>
        <sphereGeometry args={[1, 18, 14]} />
      </mesh>
      {/* 胸の白い毛（きつね・ねこ）、おなか（ドラゴン）。 */}
      {(species === 'fox' || species === 'cat' || species === 'dragon') && (
        <mesh material={looks.accent} position={[0, -0.02, 0.12]} scale={[0.1, 0.09, 0.08]}>
          <sphereGeometry args={[1, 12, 10]} />
        </mesh>
      )}
      <group ref={refs.head} position={[0, 0.1, long ? 0.2 : 0.17]}>
        <mesh material={looks.color} scale={species === 'dog' ? [1.05, 1, 1] : [1, 1, 1]}>
          <sphereGeometry args={[0.12, 18, 14]} />
        </mesh>
        {(species === 'dog' || species === 'fox' || species === 'dragon') && (
          <mesh
            material={species === 'dog' ? looks.accent : looks.color}
            position={[0, -0.03, 0.1]}
            scale={[0.06, 0.05, species === 'fox' ? 0.09 : 0.07]}
          >
            <sphereGeometry args={[1, 12, 10]} />
          </mesh>
        )}
        <mesh material={looks.dark} position={[0.05, 0.03, 0.105]}>
          <sphereGeometry args={[0.018, 8, 6]} />
        </mesh>
        <mesh material={looks.dark} position={[-0.05, 0.03, 0.105]}>
          <sphereGeometry args={[0.018, 8, 6]} />
        </mesh>
        {/* 耳：とがった耳（ねこ・きつね）、たれ耳（いぬ）、長い耳（うさぎ）、角（ドラゴン）。 */}
        {[-1, 1].map((side) =>
          species === 'dog' ? (
            <mesh
              key={side}
              material={looks.accent}
              position={[side * 0.1, 0.0, 0.0]}
              rotation={[0, 0, side * 0.35]}
              scale={[0.035, 0.08, 0.05]}
            >
              <sphereGeometry args={[1, 10, 8]} />
            </mesh>
          ) : species === 'rabbit' ? (
            <group
              key={side}
              position={[side * 0.05, 0.12, -0.02]}
              rotation={[-0.15, 0, side * 0.12]}
            >
              <mesh material={looks.color} scale={[0.035, 0.13, 0.025]} position={[0, 0.09, 0]}>
                <sphereGeometry args={[1, 10, 8]} />
              </mesh>
              <mesh material={looks.accent} scale={[0.02, 0.1, 0.012]} position={[0, 0.09, 0.015]}>
                <sphereGeometry args={[1, 8, 6]} />
              </mesh>
            </group>
          ) : species === 'dragon' ? (
            <mesh
              key={side}
              material={looks.accent}
              position={[side * 0.06, 0.12, -0.03]}
              rotation={[-0.5, 0, side * 0.3]}
            >
              <coneGeometry args={[0.022, 0.09, 8]} />
            </mesh>
          ) : (
            <mesh
              key={side}
              material={looks.color}
              position={[side * 0.07, 0.11, -0.01]}
              rotation={[0, 0, side * -0.3]}
            >
              <coneGeometry args={[0.045, 0.09, 4]} />
            </mesh>
          ),
        )}
      </group>
      {/* しっぽ。 */}
      <group ref={refs.tail} position={[0, 0.03, long ? -0.22 : -0.18]}>
        {species === 'rabbit' ? (
          <mesh material={looks.white}>
            <sphereGeometry args={[0.05, 10, 8]} />
          </mesh>
        ) : species === 'fox' ? (
          <>
            <mesh
              material={looks.color}
              position={[0, 0.03, -0.1]}
              rotation={[0.9, 0, 0]}
              scale={[0.06, 0.14, 0.06]}
            >
              <sphereGeometry args={[1, 12, 10]} />
            </mesh>
            <mesh material={looks.accent} position={[0, 0.12, -0.19]} scale={[0.045, 0.05, 0.045]}>
              <sphereGeometry args={[1, 10, 8]} />
            </mesh>
          </>
        ) : (
          <mesh
            material={looks.color}
            position={[0, species === 'dog' ? 0.04 : 0.07, -0.06]}
            rotation={[species === 'dog' ? 0.6 : 0.3, 0, 0]}
          >
            <capsuleGeometry args={[0.022, species === 'dog' ? 0.07 : 0.16, 4, 8]} />
          </mesh>
        )}
      </group>
      {/* ドラゴンの小さな羽。 */}
      {species === 'dragon' &&
        [-1, 1].map((side) => (
          <mesh
            key={side}
            material={looks.accent}
            position={[side * 0.13, 0.1, -0.02]}
            rotation={[0.2, side * 0.4, side * 0.9]}
            scale={[0.12, 0.012, 0.09]}
          >
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        ))}
      {/* 足（前2本・うしろ2本）。 */}
      {(
        [
          [0.08, 0.11],
          [-0.08, 0.11],
          [0.08, -0.11],
          [-0.08, -0.11],
        ] as const
      ).map(([x, z], index) => (
        <group
          key={`${x}-${z}`}
          ref={(element) => {
            refs.legs.current[index] = element;
          }}
          position={[x, -0.07, z]}
        >
          <mesh material={looks.color} position={[0, -0.05, 0]}>
            <capsuleGeometry args={[0.03, 0.06, 4, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** 2本足の鳥（ひよこ・ペンギン）。 */
function Bird({ species, looks, refs }: { species: PetSpecies; looks: Looks; refs: PartRefs }) {
  const penguin = species === 'penguin';
  return (
    <group ref={refs.body} position={[0, penguin ? 0.2 : 0.14, 0]}>
      <mesh material={looks.color} scale={penguin ? [0.13, 0.19, 0.12] : [0.13, 0.12, 0.13]}>
        <sphereGeometry args={[1, 18, 14]} />
      </mesh>
      {penguin && (
        <mesh material={looks.white} position={[0, -0.02, 0.05]} scale={[0.1, 0.15, 0.08]}>
          <sphereGeometry args={[1, 14, 10]} />
        </mesh>
      )}
      <group ref={refs.head} position={[0, penguin ? 0.17 : 0.12, 0.02]}>
        <mesh material={looks.color}>
          <sphereGeometry args={[penguin ? 0.09 : 0.095, 16, 12]} />
        </mesh>
        <mesh material={looks.dark} position={[0.04, 0.02, 0.08]}>
          <sphereGeometry args={[0.014, 8, 6]} />
        </mesh>
        <mesh material={looks.dark} position={[-0.04, 0.02, 0.08]}>
          <sphereGeometry args={[0.014, 8, 6]} />
        </mesh>
        <mesh material={looks.accent} position={[0, -0.01, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.025, 0.05, 6]} />
        </mesh>
      </group>
      {/* 小さな羽（ぱたぱた）。 */}
      <group ref={refs.tail}>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            material={looks.color}
            position={[side * (penguin ? 0.13 : 0.12), 0, 0]}
            rotation={[0, 0, side * 0.3]}
            scale={[0.025, penguin ? 0.1 : 0.06, 0.06]}
          >
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        ))}
      </group>
      {[0.05, -0.05].map((x, index) => (
        <group
          key={x}
          ref={(element) => {
            refs.legs.current[index] = element;
          }}
          position={[x, penguin ? -0.17 : -0.1, 0.02]}
        >
          <mesh material={looks.accent} position={[0, -0.02, 0.02]} scale={[0.035, 0.012, 0.05]}>
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

interface PartRefs {
  body: RefObject<THREE.Group | null>;
  head: RefObject<THREE.Group | null>;
  tail: RefObject<THREE.Group | null>;
  legs: RefObject<(THREE.Group | null)[]>;
}

const heartTexture = (() => {
  let texture: THREE.Texture | null = null;
  return () => {
    if (texture) return texture;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#ff6f91';
      context.font = '52px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('♥', 32, 36);
    }
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
})();

export function Pet({
  ownerId,
  pet,
  owner,
  patAt,
  onTap,
}: {
  ownerId: string;
  pet: PlayerPet;
  /** 持ち主のいまの位置（毎フレーム読む）。 */
  owner: Pose;
  /** 最後になでられた時刻（うれしそうに跳ねる）。毎フレーム読む。 */
  patAt: () => number | null;
  /** 押したとき（ほかの人のペットなら、なでる）。 */
  onTap?: () => void;
}) {
  const item = catalogItem(pet.item);
  const colors = isPet(item) ? item.pet : { color: '#f2a65a', accent: '#fff1e0' };
  const looks = useMemo<Looks>(
    () => ({
      color: soft(colors.color),
      accent: soft(colors.accent),
      dark: soft('#2b2730'),
      white: soft('#fbf7ef'),
    }),
    [colors.color, colors.accent],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(looks)) material.dispose();
    },
    [looks],
  );
  const root = useRef<THREE.Group>(null);
  const hit = useRef<THREE.Mesh>(null);
  const heart = useRef<THREE.Sprite>(null);
  const refs: PartRefs = {
    body: useRef<THREE.Group>(null),
    head: useRef<THREE.Group>(null),
    tail: useRef<THREE.Group>(null),
    legs: useRef<(THREE.Group | null)[]>([]),
  };
  const start = spotNear(owner);
  const motion = useRef<Motion>({
    x: start.x,
    z: start.z,
    yaw: owner.r,
    speed: 0,
    phase: 0,
    mode: 'sit',
    modeAt: 0,
    stillSince: 0,
    lastGreet: 0,
    lastPat: patAt() ?? 0,
  });
  const tap = useRef(onTap);
  tap.current = onTap;
  const tappable = !!onTap;
  useEffect(() => {
    const target = hit.current;
    if (!tappable || !target) return;
    (target.userData as Partial<Tappable>).onTap = () => tap.current?.();
    tappables.add(target);
    return () => {
      tappables.delete(target);
    };
  }, [tappable]);
  useEffect(() => () => void petSpots.delete(ownerId), [ownerId]);
  const heartMaterial = useMemo(
    () => new THREE.SpriteMaterial({ map: heartTexture(), transparent: true, depthWrite: false }),
    [],
  );
  useEffect(() => () => heartMaterial.dispose(), [heartMaterial]);

  const biped = pet.species === 'chick' || pet.species === 'penguin';

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = clock.elapsedTime;
    const now = Date.now();
    const a = motion.current;
    if (!root.current || !refs.body.current || !refs.head.current) return;

    // なでられた：うれしそうに跳ねて、ハートが出る。
    const patted = patAt();
    if (patted !== null && patted !== a.lastPat) {
      a.lastPat = patted;
      a.mode = 'happy';
      a.modeAt = t;
    }

    // 持ち主の右うしろへ。遠いほど速く（走る持ち主にも、ついていける）。
    const goal = spotNear(owner);
    const dx = goal.x - a.x;
    const dz = goal.z - a.z;
    const distance = Math.hypot(dx, dz);
    let speed = 0;
    if (distance > 0.08) {
      speed = Math.min(RUN_SPEED * 1.15, distance * 3.2);
      const step = Math.min(distance, speed * dt);
      const next = resolvePosition(a.x + (dx / distance) * step, a.z + (dz / distance) * step);
      a.x = next.x;
      a.z = next.z;
      if (distance > 0.2) a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 8, dt);
    }
    a.speed = damp(a.speed, speed, 10, dt);
    const moving = a.speed > 0.25;
    if (moving) a.stillSince = t;

    // ひまなとき：持ち主の方を向いて、座る・毛づくろい・あくび（みんなの画面で、だいたい同じ）。
    if (!moving && a.mode !== 'happy' && a.mode !== 'greet') {
      if (t - a.stillSince > 1.2) a.mode = idleMode(ownerId, now);
      const toOwner = Math.atan2(owner.x - a.x, owner.z - a.z);
      a.yaw = dampAngle(a.yaw, toOwner, 3, dt);
    } else if (moving && a.mode !== 'happy') {
      a.mode = 'follow';
    }
    if ((a.mode === 'happy' && t - a.modeAt > 1.6) || (a.mode === 'greet' && t - a.modeAt > 1.2)) {
      a.mode = 'sit';
    }

    // ほかのペットが近くにいたら、あいさつ（向き合って、ぴょんと跳ねる）。
    const idle = !moving && a.mode !== 'happy';
    petSpots.set(ownerId, { x: a.x, z: a.z, idle });
    if (idle && t - a.lastGreet > 20) {
      for (const [other, spot] of petSpots) {
        if (other === ownerId || !spot.idle) continue;
        if (Math.hypot(spot.x - a.x, spot.z - a.z) > 1.3) continue;
        a.mode = 'greet';
        a.modeAt = t;
        a.lastGreet = t;
        a.yaw = Math.atan2(spot.x - a.x, spot.z - a.z);
        break;
      }
    }

    // 形を動かす。
    a.phase += dt * (4 + a.speed * 4.5);
    const s = Math.sin(a.phase);
    const walk = Math.min(1, a.speed / 2);
    const since = t - a.modeAt;
    const hop =
      a.mode === 'happy'
        ? Math.abs(Math.sin(since * Math.PI * 2.5)) * 0.18 * Math.max(0, 1 - since / 1.6)
        : a.mode === 'greet'
          ? Math.sin(Math.min(1, since / 0.5) * Math.PI) * 0.12
          : pet.species === 'rabbit'
            ? Math.abs(s) * 0.12 * walk
            : Math.abs(s) * 0.02 * walk;
    const sitting = a.mode === 'sit' || a.mode === 'groom' || a.mode === 'yawn';
    root.current.position.set(a.x, groundHeight(a.x, a.z) + hop, a.z);
    root.current.rotation.y = a.yaw;
    const body = refs.body.current;
    const baseY = biped ? (pet.species === 'penguin' ? 0.2 : 0.14) : 0.2;
    body.position.y = damp(body.position.y, sitting && !biped ? baseY - 0.05 : baseY, 8, dt);
    body.rotation.x = damp(body.rotation.x, sitting && !biped ? -0.35 : 0, 8, dt);
    // ペンギンは、よちよち左右にゆれる。
    body.rotation.z = biped ? s * 0.18 * walk : 0;
    const head = refs.head.current;
    const groom = a.mode === 'groom';
    const yawn = a.mode === 'yawn';
    head.rotation.x = damp(
      head.rotation.x,
      groom ? 0.6 + Math.sin(t * 6) * 0.15 : yawn ? -0.5 : sitting && !biped ? 0.3 : 0,
      6,
      dt,
    );
    head.rotation.z = damp(head.rotation.z, groom ? 0.35 : 0, 6, dt);
    const yawnScale = yawn ? 1 + Math.max(0, Math.sin((t % 2) * Math.PI)) * 0.08 : 1;
    head.scale.set(1, yawnScale, 1);
    if (refs.tail.current) {
      // しっぽを振る（うれしいと速く）。鳥は羽をぱたぱた。
      const wag = a.mode === 'happy' || a.mode === 'greet' ? 14 : moving ? 8 : 3;
      if (biped) refs.tail.current.rotation.z = Math.sin(t * wag) * (moving ? 0.4 : 0.1);
      else refs.tail.current.rotation.y = Math.sin(t * wag) * 0.45;
    }
    refs.legs.current.forEach((leg, index) => {
      if (!leg) return;
      const opposite = index === 0 || index === 3 ? 1 : -1;
      leg.rotation.x = pet.species === 'rabbit' ? 0 : s * 0.7 * walk * opposite;
    });
    if (hit.current) hit.current.position.set(0, 0.22, 0);
    if (heart.current) {
      const showing = a.mode === 'happy' && since < 1.6;
      heart.current.visible = showing;
      if (showing) {
        heart.current.position.set(0, 0.55 + since * 0.35, 0);
        heartMaterial.opacity = 1 - since / 1.6;
      }
    }
  });

  return (
    <group ref={root}>
      {biped ? (
        <Bird species={pet.species} looks={looks} refs={refs} />
      ) : (
        <Quadruped species={pet.species} looks={looks} refs={refs} />
      )}
      {tappable && (
        <mesh ref={hit}>
          <sphereGeometry args={[0.32, 10, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      )}
      <sprite ref={heart} material={heartMaterial} scale={[0.28, 0.28, 0.28]} visible={false} />
    </group>
  );
}

/** 近くにいる、ほかの人のペット（「なでる」ボタンを出す）。いちばん近い持ち主の id を知らせる。 */
export function PetWatcher({
  state,
  onNear,
}: {
  state: { selfId: string | null; poses: Map<string, Pose> };
  onNear: (owner: string | null) => void;
}) {
  const current = useRef<string | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: string | null = null;
    if (self && self.speed < 2.5) {
      let best = PAT_REACH - 0.8;
      for (const [owner, spot] of petSpots) {
        if (owner === state.selfId) continue;
        const distance = Math.hypot(spot.x - self.x, spot.z - self.z);
        if (distance < best) {
          best = distance;
          found = owner;
        }
      }
    }
    if (found === current.current) return;
    current.current = found;
    onNear(found);
  });
  return null;
}
