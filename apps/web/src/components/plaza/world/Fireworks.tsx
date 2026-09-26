import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/** 1回の花火の、火の粉の数。 */
const SPARKS = 110;
/** 同時に開いている花火の数（使い回す）。 */
const POOL = 8;
/** 花火が上がり続ける時間（ミリ秒）。 */
export const FIREWORKS_MS = 20_000;
const COLORS = ['#ff4d7a', '#ffc21a', '#3ad16a', '#2f9bff', '#8a5cff', '#ff8a1f', '#ff5ad1'];

/** 火の粉の形：まん中が明るく、ふちがぼやける丸（点のままだと四角く見える）。 */
function sparkTexture(): THREE.Texture {
  const size = 64;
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
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface Burst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  life: number;
  alive: boolean;
}

/**
 * 花火（#28、大みそかと誕生日の夜の #40 でも使う）。startedAt から20秒のあいだ、
 * カメラの向いている先の空で、ぱっと開いては消える。火の粉は少し落ちながら、光ってうすれる。
 * そのあいだカメラは空を見上げる（useSkyGlance）。
 */
export function Fireworks({ startedAt }: { startedAt: number }) {
  const group = useRef<THREE.Group>(null);
  const next = useRef(0);
  const camera = useThree((state) => state.camera);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const center = useMemo(() => new THREE.Vector3(), []);
  const spark = useMemo(sparkTexture, []);
  const bursts = useMemo<Burst[]>(
    () =>
      Array.from({ length: POOL }, () => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3),
        );
        const material = new THREE.PointsMaterial({
          size: 1.1,
          map: spark,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        });
        const points = new THREE.Points(geometry, material);
        points.frustumCulled = false;
        return {
          points,
          velocities: new Float32Array(SPARKS * 3),
          age: 0,
          life: 1.8,
          alive: false,
        };
      }),
    [spark],
  );
  useEffect(
    () => () => {
      for (const burst of bursts) {
        burst.points.geometry.dispose();
        (burst.points.material as THREE.Material).dispose();
      }
      spark.dispose();
    },
    [bursts, spark],
  );

  /** 空いている花火を1つ、カメラの前の空のどこかで開かせる。 */
  const launch = () => {
    const burst = bursts.find((candidate) => !candidate.alive) ?? bursts[0]!;
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const distance = 36 + Math.random() * 18;
    const side = (Math.random() - 0.5) * 40;
    center.set(
      camera.position.x + forward.x * distance - forward.z * side,
      8 + Math.random() * 6,
      camera.position.z + forward.z * distance + forward.x * side,
    );
    const positions = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const speed = 7 + Math.random() * 4;
    for (let index = 0; index < SPARKS; index++) {
      // 球の表面に、まんべんなく散らす。
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      burst.velocities[index * 3] = r * Math.cos(theta) * speed;
      burst.velocities[index * 3 + 1] = u * speed;
      burst.velocities[index * 3 + 2] = r * Math.sin(theta) * speed;
      positions.setXYZ(index, center.x, center.y, center.z);
    }
    positions.needsUpdate = true;
    const material = burst.points.material as THREE.PointsMaterial;
    material.color.set(COLORS[Math.floor(Math.random() * COLORS.length)]!);
    material.opacity = 1;
    burst.age = 0;
    burst.life = 1.6 + Math.random() * 0.6;
    burst.alive = true;
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    // 空気で少しずつ遅くなる（1秒に60回描くときの 0.97 倍ずつ。描く速さが違っても同じに）。
    const drag = 0.97 ** (dt * 60);
    const elapsed = Date.now() - startedAt;
    if (elapsed < FIREWORKS_MS) {
      next.current -= dt;
      if (next.current <= 0) {
        launch();
        next.current = 0.45 + Math.random() * 0.7;
      }
    }
    for (const burst of bursts) {
      if (!burst.alive) continue;
      burst.age += dt;
      const positions = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const velocity = burst.velocities;
      for (let index = 0; index < SPARKS; index++) {
        // 空気で遅くなり、下へ引かれる。
        const vx = (velocity[index * 3] ?? 0) * drag;
        const vy = (velocity[index * 3 + 1] ?? 0) * drag - 3.2 * dt;
        const vz = (velocity[index * 3 + 2] ?? 0) * drag;
        velocity[index * 3] = vx;
        velocity[index * 3 + 1] = vy;
        velocity[index * 3 + 2] = vz;
        positions.setXYZ(
          index,
          positions.getX(index) + vx * dt,
          positions.getY(index) + vy * dt,
          positions.getZ(index) + vz * dt,
        );
      }
      positions.needsUpdate = true;
      const material = burst.points.material as THREE.PointsMaterial;
      material.opacity = Math.max(0, 1 - burst.age / burst.life);
      if (burst.age >= burst.life) burst.alive = false;
    }
  });

  return (
    <group ref={group}>
      {bursts.map((burst) => (
        <primitive key={burst.points.uuid} object={burst.points} />
      ))}
    </group>
  );
}
