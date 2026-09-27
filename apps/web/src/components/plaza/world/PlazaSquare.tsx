import {
  benches,
  groundHeight,
  lamps,
  PLAZA_RADIUS,
  portals,
  seededRandom,
} from '@family-tree/plaza';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type PlazaPalette, toon } from '../palette';
import { type Tappable, tappables } from './tappables';

/** 同心円に並べた丸い石畳を、1枚の絵として描く。 */
function cobblestoneTexture(palette: PlazaPalette): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = seededRandom(12);
  const [base, dark, light] = palette.stone;
  ctx.fillStyle = dark!;
  ctx.fillRect(0, 0, size, size);
  const center = size / 2;
  const ringWidth = 34;
  for (let radius = 20; radius < center; radius += ringWidth) {
    const count = Math.max(6, Math.round((2 * Math.PI * radius) / 40));
    const offset = random() * Math.PI;
    for (let i = 0; i < count; i++) {
      const angle = offset + (i / count) * Math.PI * 2;
      const width = ((2 * Math.PI * radius) / count) * 0.86;
      ctx.save();
      ctx.translate(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
      ctx.rotate(angle + Math.PI / 2);
      const tone = random();
      ctx.fillStyle = tone < 0.45 ? base! : tone < 0.8 ? light! : dark!;
      ctx.globalAlpha = 0.85 + random() * 0.15;
      ctx.beginPath();
      ctx.roundRect(-width / 2, -ringWidth * 0.42, width, ringWidth * 0.84, 11);
      ctx.fill();
      // 石の上面にうっすら光を足して、ころんとした丸みを出す。
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(
        -width * 0.12,
        -ringWidth * 0.12,
        width * 0.28,
        ringWidth * 0.16,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** ベンチを押しやすくする、見えない箱（#39）。 */
const benchHitMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

function Bench({
  x,
  z,
  rotation,
  onTap,
}: {
  x: number;
  z: number;
  rotation: number;
  /** ベンチを押した（空いている席まで歩いて座る、#39）。 */
  onTap?: () => void;
}) {
  const wood = useMemo(() => toon('#c9905f'), []);
  const iron = useMemo(() => toon('#4b5a52'), []);
  const hit = useRef<THREE.Mesh>(null);
  const tap = useRef(onTap);
  tap.current = onTap;
  useEffect(() => {
    const target = hit.current;
    if (!target) return;
    (target.userData as Partial<Tappable>).onTap = () => tap.current?.();
    tappables.add(target);
    return () => {
      tappables.delete(target);
    };
  }, []);
  return (
    <group position={[x, 0, z]} rotation={[0, rotation + Math.PI, 0]}>
      <mesh ref={hit} material={benchHitMaterial} position={[0, 0.5, 0]}>
        <boxGeometry args={[1.9, 1, 0.8]} />
      </mesh>
      <mesh material={wood} position={[0, 0.42, 0]}>
        <boxGeometry args={[1.7, 0.08, 0.5]} />
      </mesh>
      <mesh material={wood} position={[0, 0.72, 0.22]} rotation={[-0.18, 0, 0]}>
        <boxGeometry args={[1.7, 0.32, 0.06]} />
      </mesh>
      {[-0.7, 0.7].map((side) => (
        <mesh key={side} material={iron} position={[side, 0.21, 0]}>
          <boxGeometry args={[0.07, 0.42, 0.45]} />
        </mesh>
      ))}
    </group>
  );
}

function Lamp({ x, z, glow }: { x: number; z: number; glow: number }) {
  const iron = useMemo(() => toon('#3f4f48'), []);
  const light = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fff2c4').multiplyScalar(0.75 + glow * 0.35),
      }),
    [glow],
  );
  return (
    <group position={[x, 0, z]}>
      <mesh material={iron} position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.06, 0.09, 2.4, 8]} />
      </mesh>
      <mesh material={light} position={[0, 2.55, 0]}>
        <sphereGeometry args={[0.24, 16, 12]} />
      </mesh>
      <mesh material={iron} position={[0, 2.82, 0]}>
        <coneGeometry args={[0.3, 0.22, 8]} />
      </mesh>
      {glow > 0.5 && (
        <pointLight position={[0, 2.5, 0]} color="#ffd79a" intensity={6} distance={9} decay={1.6} />
      )}
    </group>
  );
}

/** 広場から各入口へ続く飛び石。 */
function SteppingStones({ palette }: { palette: PlazaPalette }) {
  const stones = useMemo(() => {
    const random = seededRandom(33);
    const list: { x: number; z: number; r: number; yaw: number; tone: number }[] = [];
    for (const spec of portals) {
      const length = Math.hypot(spec.x, spec.z);
      const ux = spec.x / length;
      const uz = spec.z / length;
      const end = length - spec.body.r - 1.2;
      for (let d = PLAZA_RADIUS + 1; d < end; d += 1.05) {
        for (const side of [-0.55, 0.55]) {
          const jitter = (random() - 0.5) * 0.3;
          list.push({
            x: ux * (d + jitter) - uz * side,
            z: uz * (d + jitter) + ux * side,
            r: 0.38 + random() * 0.14,
            yaw: random() * Math.PI,
            tone: random(),
          });
        }
      }
    }
    return list;
  }, []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.CylinderGeometry(1, 1.06, 0.1, 9), []);
  const material = useMemo(() => toon('#ffffff'), []);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const base = new THREE.Color(palette.path);
    stones.forEach((stone, index) => {
      matrix.compose(
        new THREE.Vector3(stone.x, groundHeight(stone.x, stone.z) + 0.03, stone.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, stone.yaw, 0)),
        new THREE.Vector3(stone.r * 1.25, 1, stone.r),
      );
      mesh.current?.setMatrixAt(index, matrix);
      color.copy(base).offsetHSL(0, 0, (stone.tone - 0.5) * 0.08);
      mesh.current?.setColorAt(index, color);
    });
    if (mesh.current) {
      mesh.current.instanceMatrix.needsUpdate = true;
      if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
      mesh.current.computeBoundingSphere();
    }
  }, [stones, palette]);
  return <instancedMesh ref={mesh} args={[geometry, material, stones.length]} />;
}

/** 真ん中の石畳の広場（噴水は別）。 */
export function PlazaSquare({
  palette,
  onBench,
}: {
  palette: PlazaPalette;
  /** ベンチを押した（何番目のベンチか、#39）。 */
  onBench?: (bench: number) => void;
}) {
  const texture = useMemo(() => cobblestoneTexture(palette), [palette]);
  const curb = useMemo(() => toon(palette.stone[2]), [palette]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} name="plaza-floor">
        <circleGeometry args={[PLAZA_RADIUS + 0.35, 96]} />
        <meshLambertMaterial map={texture} />
      </mesh>
      <mesh
        material={curb}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.04, 0]}
        scale={[1, 1, 0.45]}
      >
        <torusGeometry args={[PLAZA_RADIUS + 0.4, 0.2, 8, 120]} />
      </mesh>
      <SteppingStones palette={palette} />
      {benches.map((bench, index) => (
        <Bench
          key={`${bench.x}-${bench.z}`}
          {...bench}
          onTap={onBench ? () => onBench(index) : undefined}
        />
      ))}
      {lamps.map((lamp) => (
        <Lamp key={`${lamp.x}-${lamp.z}`} {...lamp} glow={palette.lampGlow} />
      ))}
    </group>
  );
}
