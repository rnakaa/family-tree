import { catalogItem, giftWrapColors, groundHeight } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { GiftBox, PlazaState } from '@/lib/plaza/state';
import { toon } from '../palette';

const PAPERS = ['#ff8fb8', '#8ec5ff', '#ffd66e', '#9ddb7a', '#c9a6ff'];
const CONFETTI = ['#ff6b8f', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#ffa94d'];
const FALL_SECONDS = 0.95;
const DROP_HEIGHT = 7;

function paperOf(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PAPERS[hash % PAPERS.length]!;
}

/** 紙吹雪（開けたときに、ぱっと飛び散る）。 */
function Confetti({ startedAt }: { startedAt: number }) {
  const count = 40;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 1.6 + Math.random() * 1.8;
        return {
          vx: Math.cos(angle) * speed,
          vz: Math.sin(angle) * speed,
          vy: 4.2 + Math.random() * 2.5,
          spin: (Math.random() - 0.5) * 16,
          color: new THREE.Color(CONFETTI[index % CONFETTI.length]),
        };
      }),
    [],
  );
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const rotation = useMemo(() => new THREE.Euler(), []);
  const quaternion = useMemo(() => new THREE.Quaternion(), []);
  const position = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    if (!mesh.current) return;
    for (let index = 0; index < pieces.length; index++) {
      mesh.current.setColorAt(index, pieces[index]!.color);
    }
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [pieces]);
  useFrame(() => {
    if (!mesh.current) return;
    const t = (performance.now() - startedAt) / 1000;
    pieces.forEach((piece, index) => {
      position.set(piece.vx * t, 0.6 + piece.vy * t - 4.9 * t * t, piece.vz * t);
      if (position.y < 0.02) position.y = 0.02;
      rotation.set(piece.spin * t, piece.spin * 0.7 * t, 0);
      quaternion.setFromEuler(rotation);
      const fade = Math.max(0, 1 - Math.max(0, t - 2.2));
      scale.setScalar(fade);
      matrix.compose(position, quaternion, scale);
      mesh.current!.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]}>
      <planeGeometry args={[0.09, 0.13]} />
      <meshBasicMaterial side={THREE.DoubleSide} vertexColors={false} />
    </instancedMesh>
  );
}

/**
 * プレゼントの箱1つ。空から落ちてきて、ぽよんと弾む。ときどき「開けて」とゆれる。
 * 開くと、ふたが飛んで紙吹雪が舞い、中身の色の玉がきらきら昇っていく。
 */
function GiftBoxMesh({ box }: { box: GiftBox }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const orb = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const opened = box.opened ? catalogItem(box.opened.item) : undefined;
  // 中身の色（服はその色、エサはエサの色）。
  const item =
    opened?.kind === 'wear'
      ? { color: opened.wear.color, accent: opened.wear.accent }
      : opened?.kind === 'bait'
        ? { color: opened.bait.color, accent: undefined }
        : undefined;
  const wrap = box.gift.wrap ? giftWrapColors[box.gift.wrap] : null;
  const materials = useMemo(
    () => ({
      // 包み紙を選んで贈られた箱は、その色（#26）。無料のプレゼントは、いつもの色。
      paper: toon(wrap?.box ?? paperOf(box.gift.id)),
      ribbon: toon(wrap?.ribbon ?? '#fff6e0'),
      glow: new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, depthWrite: false }),
    }),
    [box.gift.id, wrap],
  );
  const orbMaterials = useMemo(
    () => ({
      main: toon(item?.color ?? '#ffffff', {
        emissive: new THREE.Color(item?.color ?? '#ffffff'),
        emissiveIntensity: 0.25,
      }),
      accent: new THREE.MeshBasicMaterial({ color: item?.accent ?? '#ffffff' }),
    }),
    [item?.color, item?.accent],
  );
  useEffect(
    () => () => {
      for (const material of [...Object.values(materials), ...Object.values(orbMaterials)]) {
        material.dispose();
      }
    },
    [materials, orbMaterials],
  );
  const floor = groundHeight(box.x, box.z);

  useFrame(({ clock }) => {
    if (!group.current || !body.current || !lid.current || !ring.current) return;
    const now = performance.now();
    const t = (now - box.droppedAt) / 1000;
    let y = 0;
    let squash = 0;
    if (t < FALL_SECONDS) {
      const k = t / FALL_SECONDS;
      y = DROP_HEIGHT * (1 - k * k);
    } else {
      const since = t - FALL_SECONDS;
      y = Math.abs(Math.sin(since * 9)) * Math.exp(-since * 5) * 0.6;
      squash = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) * 0.25 : 0;
    }
    group.current.position.set(box.x, floor + y, box.z);
    // ときどき「開けて」とゆれる。
    const wiggle =
      !box.opened && t > 2 && clock.elapsedTime % 3 < 0.5
        ? Math.sin(clock.elapsedTime * 30) * 0.12
        : 0;
    body.current.rotation.set(0, 0.4, wiggle);
    body.current.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);

    const glow = materials.glow;
    ring.current.visible = !box.opened && t > FALL_SECONDS;
    glow.opacity = 0.35 + Math.sin(clock.elapsedTime * 3) * 0.2;
    ring.current.position.y = 0.03 - y;

    if (box.opened) {
      const k = (now - box.opened.at) / 1000;
      // ふたがくるくる飛んでいき、箱は小さくなって消える。
      lid.current.position.set(k * 0.8, 0.5 + k * 3 - 4.9 * k * k * 0.6, 0);
      lid.current.rotation.set(k * 6, 0, k * 4);
      const shrink = Math.max(0, 1 - Math.max(0, k - 1.2) * 1.5);
      body.current.scale.multiplyScalar(shrink);
      if (orb.current) {
        orb.current.visible = true;
        orb.current.position.set(0, 0.6 + Math.min(k, 1.5) * 1.1, 0);
        orb.current.rotation.y = k * 3;
        const pop = k < 0.4 ? (k / 0.4) * 1.25 : 1.25 - Math.min(0.25, (k - 0.4) * 0.8);
        orb.current.scale.setScalar(
          Math.max(0, pop * (k > 3.4 ? Math.max(0, 1 - (k - 3.4) * 2) : 1)),
        );
      }
    } else {
      lid.current.position.set(0, 0.5, 0);
      lid.current.rotation.set(0, 0, 0);
      if (orb.current) orb.current.visible = false;
    }
  });

  return (
    <group ref={group}>
      <mesh ref={ring} material={materials.glow} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.56, 36]} />
      </mesh>
      <group ref={body}>
        <mesh material={materials.paper} position={[0, 0.24, 0]}>
          <boxGeometry args={[0.48, 0.48, 0.48]} />
        </mesh>
        <mesh material={materials.ribbon} position={[0, 0.24, 0]}>
          <boxGeometry args={[0.5, 0.49, 0.1]} />
        </mesh>
        <mesh material={materials.ribbon} position={[0, 0.24, 0]}>
          <boxGeometry args={[0.1, 0.49, 0.5]} />
        </mesh>
        <group ref={lid}>
          <mesh material={materials.paper}>
            <boxGeometry args={[0.54, 0.1, 0.54]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              material={materials.ribbon}
              position={[side * 0.08, 0.1, 0]}
              rotation={[0, 0, side * 0.6]}
            >
              <torusGeometry args={[0.08, 0.025, 8, 16]} />
            </mesh>
          ))}
        </group>
      </group>
      {box.opened && (
        <>
          <group ref={orb} visible={false}>
            <mesh material={orbMaterials.main}>
              <sphereGeometry args={[0.2, 24, 16]} />
            </mesh>
            <mesh material={orbMaterials.accent} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.28, 0.02, 8, 32]} />
            </mesh>
          </group>
          <Confetti startedAt={box.opened.at} />
        </>
      )}
    </group>
  );
}

export function GiftBoxes({ state }: { state: PlazaState }) {
  useSyncExternalStore(state.subscribe, state.getVersion);
  return (
    <>
      {[...state.gifts.values()].map((box) => (
        <GiftBoxMesh key={box.gift.id} box={box} />
      ))}
    </>
  );
}
