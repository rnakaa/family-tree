import { onPath, type PlazaDecor, seededRandom } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { soft } from '../look/surface';
import { look } from '../look/uniforms';

/**
 * 季節と誕生日の飾り（rnakaa/family-tree#10）。
 * 春は花びら、夏はひまわりとほたる、秋は落ち葉、冬は雪と雪だるま。
 * お正月は門松と鏡もち、誕生日は噴水の上のケーキと風船と横断幕。
 */

function useDisposable<T extends Record<string, { dispose: () => void }>>(
  make: () => T,
  deps: unknown[],
): T {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 呼ぶ側が deps を決める
  const value = useMemo(make, deps);
  useEffect(
    () => () => {
      for (const item of Object.values(value)) item.dispose();
    },
    [value],
  );
  return value;
}

/* 舞い落ちるもの ---------------------------------------------------------- */

type Falling = 'petals' | 'leaves' | 'snow';

const fallingColors: Record<Falling, string[]> = {
  petals: ['#f8b4cd', '#fbc9da', '#f5a2c0', '#fddbe6'],
  leaves: ['#d9502f', '#e88c34', '#e9bb3f', '#b83f2a'],
  snow: ['#ffffff'],
};

/** 桜の花びら（先が割れた、しずく形）と、もみじの葉。少し反らせて、光の当たり方を変える。 */
function pieceGeometry(kind: 'petals' | 'leaves', size: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (kind === 'petals') {
    shape.moveTo(0, -size);
    shape.bezierCurveTo(size * 0.9, -size * 0.5, size * 0.9, size * 0.7, size * 0.28, size);
    shape.lineTo(0, size * 0.72);
    shape.lineTo(-size * 0.28, size);
    shape.bezierCurveTo(-size * 0.9, size * 0.7, -size * 0.9, -size * 0.5, 0, -size);
  } else {
    const points = [1, 0.42, 0.9, 0.4, 0.66, 0.3, 0.34, 0.3, 0.66, 0.4, 0.9, 0.42];
    points.forEach((r, i) => {
      const angle = (i / points.length) * Math.PI * 2 + Math.PI / 2;
      const [x, y] = [Math.cos(angle) * r * size * 1.2, Math.sin(angle) * r * size * 1.2];
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
  }
  const geometry = new THREE.ShapeGeometry(shape, 3).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    position.setY(i, ((x * x + z * z * 0.5) / size) * 0.45);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** 花びら・落ち葉・雪。広場のまわりの空から、ゆらゆら落ちてきて、また上から降る。 */
export function FallingParticles({ kind, count }: { kind: Falling; count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const random = useMemo(() => seededRandom(kind.length * 97 + count), [kind, count]);
  const particles = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (random() - 0.5) * 64,
        y: random() * 16,
        z: (random() - 0.5) * 64,
        speed: kind === 'snow' ? 0.6 + random() * 0.6 : 0.5 + random() * 0.5,
        sway: 0.4 + random() * 0.8,
        phase: random() * Math.PI * 2,
        spin: (random() - 0.5) * 4,
      })),
    [count, kind, random],
  );
  const assets = useDisposable(
    () => ({
      geometry:
        kind === 'snow'
          ? new THREE.IcosahedronGeometry(0.06, 1)
          : pieceGeometry(kind, kind === 'leaves' ? 0.12 : 0.085),
      material: soft('#ffffff', { side: THREE.DoubleSide, roughness: 0.8 }),
    }),
    [kind],
  );
  useEffect(() => {
    if (!mesh.current) return;
    const colors = fallingColors[kind];
    const color = new THREE.Color();
    for (let index = 0; index < count; index++) {
      mesh.current.setColorAt(index, color.set(colors[index % colors.length]!));
    }
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [kind, count]);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const euler = useMemo(() => new THREE.Euler(), []);
  const quaternion = useMemo(() => new THREE.Quaternion(), []);
  const position = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  useFrame(({ clock }, rawDt) => {
    if (!mesh.current) return;
    const dt = Math.min(rawDt, 0.1);
    const t = clock.elapsedTime;
    for (let index = 0; index < particles.length; index++) {
      const p = particles[index]!;
      p.y -= p.speed * dt;
      p.x += Math.sin(t * p.sway + p.phase) * 0.5 * dt + 0.15 * dt;
      p.z += Math.cos(t * p.sway * 0.8 + p.phase) * 0.4 * dt;
      if (p.y < 0.02) {
        p.y = 14 + Math.random() * 3;
        p.x = (Math.random() - 0.5) * 64;
        p.z = (Math.random() - 0.5) * 64;
      }
      position.set(p.x, p.y, p.z);
      euler.set(t * p.spin + p.phase, t * p.spin * 0.7, p.phase);
      quaternion.setFromEuler(euler);
      matrix.compose(position, quaternion, scale);
      mesh.current.setMatrixAt(index, matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[assets.geometry, assets.material, count]}
      frustumCulled={false}
    />
  );
}

/* 夏 ---------------------------------------------------------------------- */

/** 頂点に色を塗って、まとめる。 */
function painted(parts: [THREE.BufferGeometry, string, string?][]): THREE.BufferGeometry {
  const merged = mergeGeometries(
    parts.map(([part, from, to]) => {
      const plain = part.index ? part.toNonIndexed() : part;
      plain.deleteAttribute('uv');
      const position = plain.attributes.position as THREE.BufferAttribute;
      const [a, b] = [new THREE.Color(from), new THREE.Color(to ?? from)];
      const reach = Math.max(
        ...Array.from({ length: position.count }, (_, i) =>
          Math.hypot(position.getX(i), position.getY(i)),
        ),
      );
      const colors = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        const t = Math.hypot(position.getX(i), position.getY(i)) / reach;
        a.clone()
          .lerp(b, t)
          .toArray(colors, i * 3);
      }
      plain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return plain;
    }),
  );
  if (!merged) throw new Error('parts do not match');
  return merged;
}

/** 茎（高さ1。置くときに伸ばす）と、大きな葉。 */
function sunflowerStem(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.022, 0.034, 1, 7).translate(0, 0.5, 0);
  const leaf = (y: number, turn: number) => {
    const blade = new THREE.CircleGeometry(0.17, 8).scale(1, 0.62, 1).translate(0.19, 0, 0);
    const position = blade.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const [x, side] = [position.getX(i), position.getY(i)];
      position.setXYZ(i, x, 0.12 * x - x * x * 0.9 + Math.abs(side) * 0.35, side);
    }
    blade.computeVertexNormals();
    return blade.rotateY(turn).translate(0, y, 0);
  };
  return painted([
    [stem, '#4f7d33', '#7da24a'],
    [leaf(0.38, 0.5), '#4f7f35', '#7ba548'],
    [leaf(0.52, 3.4), '#4f7f35', '#7ba548'],
    [leaf(0.68, 1.9), '#4f7f35', '#85ad4e'],
  ]);
}

/** 花：2重の花びらと、まんなかの種。 */
function sunflowerHead(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, string, string?][] = [];
  for (let i = 0; i < 26; i++) {
    const outer = i % 2 === 0;
    const length = outer ? 0.19 : 0.165;
    const blade = new THREE.PlaneGeometry(length, 0.075, 2, 2).translate(0.12 + length / 2, 0, 0);
    const position = blade.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < position.count; k++) {
      const t = (position.getX(k) - 0.12) / length;
      const side = position.getY(k) * (t > 0.9 ? 0.08 : t > 0.4 ? 1.05 : 0.6);
      const lift = (outer ? 0 : 0.022) + 0.05 * Math.sin(t * 2.4) - Math.abs(side) * 0.35;
      position.setXYZ(k, position.getX(k), side, lift);
    }
    blade.computeVertexNormals();
    parts.push([blade.rotateZ((i / 26) * Math.PI * 2), '#e8960f', '#ffd23a']);
  }
  const heart = new THREE.SphereGeometry(0.15, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2)
    .rotateX(Math.PI / 2)
    .scale(1, 1, 0.42);
  parts.push([heart, '#7a5426', '#3d2412']);
  const back = new THREE.SphereGeometry(0.14, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2)
    .rotateX(-Math.PI / 2)
    .scale(1, 1, 0.5);
  parts.push([back, '#5f8a3a', '#6f9a42']);
  return painted(parts);
}

/** 広場のふちの野原に並ぶ、ひまわり。 */
export function Sunflowers({ count }: { count: number }) {
  const stems = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const random = seededRandom(2024);
    const list: { x: number; z: number; h: number; r: number }[] = [];
    let attempts = 0;
    while (list.length < count && attempts < count * 20) {
      attempts++;
      const angle = random() * Math.PI * 2;
      // 入ってきた人の目の前（南）には植えない。広場が見えなくなるので。
      if (Math.abs(angle - Math.PI / 2) < 0.95) continue;
      const radius = 14.2 + random() * 4.5;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (onPath(x, z, 2.2)) continue;
      if (list.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 0.8)) continue;
      // 顔は広場の真ん中のほうを向く。
      list.push({ x, z, h: 1.2 + random() * 0.6, r: Math.atan2(-x, -z) });
    }
    return list;
  }, [count]);
  const assets = useDisposable(() => {
    const material = soft('#ffffff', { side: THREE.DoubleSide, roughness: 0.7 });
    material.vertexColors = true;
    return { material, stem: sunflowerStem(), head: sunflowerHead() };
  }, []);
  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    spots.forEach((spot, index) => {
      matrix.compose(
        new THREE.Vector3(spot.x, 0, spot.z),
        new THREE.Quaternion(),
        new THREE.Vector3(1, spot.h, 1),
      );
      stems.current?.setMatrixAt(index, matrix);
      quaternion.setFromEuler(new THREE.Euler(-0.3, spot.r, 0));
      matrix.compose(
        new THREE.Vector3(spot.x, spot.h, spot.z),
        quaternion,
        new THREE.Vector3(1, 1, 1),
      );
      heads.current?.setMatrixAt(index, matrix);
    });
    for (const mesh of [stems.current, heads.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  }, [spots]);
  return (
    <group>
      <instancedMesh ref={stems} args={[assets.stem, assets.material, spots.length]} castShadow />
      <instancedMesh ref={heads} args={[assets.head, assets.material, spots.length]} castShadow />
    </group>
  );
}

/** 夕方の、ほたる。ふわふわ飛んで、ぽうっと光る。 */
export function Fireflies({ count }: { count: number }) {
  const flies = useMemo(() => {
    const random = seededRandom(77);
    return Array.from({ length: count }, () => {
      const angle = random() * Math.PI * 2;
      const radius = 11 + random() * 14;
      return {
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        y: 0.5 + random() * 1.8,
        phase: random() * Math.PI * 2,
        speed: 0.3 + random() * 0.4,
      };
    });
  }, [count]);
  const points = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const seeds = new Float32Array(flies.flatMap((fly) => [fly.x, fly.y, fly.z]));
    geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    geometry.setAttribute(
      'aBeat',
      new THREE.BufferAttribute(
        new Float32Array(flies.flatMap((fly) => [fly.phase, fly.speed])),
        2,
      ),
    );
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: look.uTime },
      vertexShader: /* glsl */ `
        attribute vec2 aBeat;
        uniform float uTime;
        varying float vGlow;
        void main() {
          float k = uTime * aBeat.y + aBeat.x;
          vec3 p = position + vec3(sin(k) * 1.4, sin(k * 1.7) * 0.4, cos(k * 0.8) * 1.4);
          float beat = max(0.0, sin(uTime * 2.2 + aBeat.x * 3.0));
          vGlow = beat * beat;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = min(64.0, (150.0 + 190.0 * vGlow) / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float halo = pow(max(0.0, 1.0 - d), 3.0) * 0.5;
          float core = smoothstep(0.2, 0.05, d);
          gl_FragColor = vec4(vec3(0.72, 1.0, 0.26) * halo + vec3(0.95, 1.0, 0.66) * core, 1.0) * (0.12 + 0.88 * vGlow);
        }
      `,
    });
    const object = new THREE.Points(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = 4;
    return object;
  }, [flies]);
  useEffect(
    () => () => {
      points.geometry.dispose();
      (points.material as THREE.Material).dispose();
    },
    [points],
  );
  return <primitive object={points} />;
}

/* 秋 ---------------------------------------------------------------------- */

/** 石畳に落ちた桜の花びら、または、もみじとイチョウ。 */
export function Fallen({ kind, count }: { kind: 'petals' | 'leaves'; count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const assets = useDisposable(
    () => ({
      geometry: pieceGeometry(kind, kind === 'leaves' ? 0.12 : 0.08),
      material: soft('#ffffff', { side: THREE.DoubleSide, roughness: 0.8 }),
    }),
    [kind],
  );
  useEffect(() => {
    if (!mesh.current) return;
    const random = seededRandom(kind === 'leaves' ? 31 : 37);
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const colors = fallingColors[kind];
    for (let index = 0; index < count; index++) {
      const angle = random() * Math.PI * 2;
      const radius = 3.6 + random() * 9;
      matrix.makeRotationY(random() * Math.PI * 2);
      matrix.setPosition(
        Math.cos(angle) * radius,
        0.035 + random() * 0.01,
        Math.sin(angle) * radius,
      );
      mesh.current.setMatrixAt(index, matrix);
      mesh.current.setColorAt(index, color.set(colors[index % colors.length]!));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [kind, count]);
  return <instancedMesh ref={mesh} args={[assets.geometry, assets.material, count]} />;
}

/* 冬 ---------------------------------------------------------------------- */

function Snowman({ x, z, turn }: { x: number; z: number; turn: number }) {
  const assets = useDisposable(
    () => ({
      snow: soft('#fbfdff'),
      coal: soft('#2b2730'),
      carrot: soft('#ff8a2a'),
      scarf: soft('#e0584a'),
      bucket: soft('#5a7ab8'),
    }),
    [],
  );
  const head = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (head.current) head.current.rotation.z = Math.sin(clock.elapsedTime * 1.3 + x) * 0.06;
  });
  return (
    <group position={[x, 0, z]} rotation={[0, turn, 0]}>
      <mesh material={assets.snow} position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.58, 20, 16]} />
      </mesh>
      <group ref={head} position={[0, 1.22, 0]}>
        <mesh material={assets.snow}>
          <sphereGeometry args={[0.38, 20, 16]} />
        </mesh>
        {[-0.12, 0.12].map((ex) => (
          <mesh key={ex} material={assets.coal} position={[ex, 0.08, 0.34]}>
            <sphereGeometry args={[0.04, 8, 6]} />
          </mesh>
        ))}
        <mesh material={assets.carrot} position={[0, -0.02, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.05, 0.22, 10]} />
        </mesh>
        <mesh material={assets.bucket} position={[0.04, 0.38, 0]} rotation={[0, 0, -0.15]}>
          <cylinderGeometry args={[0.2, 0.24, 0.26, 16]} />
        </mesh>
      </group>
      <mesh material={assets.scarf} position={[0, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.3, 0.07, 8, 20]} />
      </mesh>
      {[0.25, 0.5].map((y) => (
        <mesh key={y} material={assets.coal} position={[0, 0.5 + y * 0.6 - 0.2, 0.55 - y * 0.08]}>
          <sphereGeometry args={[0.045, 8, 6]} />
        </mesh>
      ))}
    </group>
  );
}

export function Snowmen() {
  const spots = [
    { x: 11.5, z: 7.5 },
    { x: -12, z: 7 },
    { x: 14.5, z: -4 },
    { x: -14, z: -3.5 },
  ];
  return (
    <>
      {spots.map((spot) => (
        <Snowman key={`${spot.x}`} x={spot.x} z={spot.z} turn={Math.atan2(-spot.x, -spot.z)} />
      ))}
    </>
  );
}

/* 文字の横断幕 ------------------------------------------------------------ */

function bannerTexture(text: string, background: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 1024, 160);
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(6, 6, 1012, 148, 30);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 72;
    ctx.font = `800 ${size}px "Noto Sans JP", sans-serif`;
    while (ctx.measureText(text).width > 940 && size > 30) {
      size -= 4;
      ctx.font = `800 ${size}px "Noto Sans JP", sans-serif`;
    }
    ctx.fillText(text, 512, 84, 960);
    texture.needsUpdate = true;
  };
  draw();
  void document.fonts?.ready.then(draw);
  return texture;
}

/** 2本の柱に渡した横断幕と、三角の旗。 */
function Banner({
  text,
  z,
  height,
  background,
  color,
}: {
  text: string;
  z: number;
  height: number;
  background: string;
  color: string;
}) {
  const assets = useDisposable(() => {
    const map = bannerTexture(text, background, color);
    return {
      map,
      banner: new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }),
      pole: soft('#a0724e'),
    };
  }, [text, background, color]);
  const flags = ['#ff6b8f', '#ffd43b', '#69db7c', '#4dabf7', '#c77dff'];
  const cloth = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (cloth.current) cloth.current.rotation.x = Math.sin(clock.elapsedTime * 1.6) * 0.05;
  });
  return (
    <group position={[0, 0, z]}>
      {[-5.2, 5.2].map((x) => (
        <mesh key={x} material={assets.pole} position={[x, height / 2 + 0.3, 0]}>
          <cylinderGeometry args={[0.09, 0.11, height + 0.6, 10]} />
        </mesh>
      ))}
      <mesh ref={cloth} material={assets.banner} position={[0, height, 0]}>
        <planeGeometry args={[9.6, 1.5]} />
      </mesh>
      {Array.from({ length: 12 }, (_, index) => {
        const x = -4.6 + (index * 9.2) / 11;
        return (
          <mesh
            key={x}
            position={[x, height - 1.05 - Math.sin((index / 11) * Math.PI) * 0.25, 0]}
            rotation={[0, 0, Math.PI]}
          >
            <coneGeometry args={[0.2, 0.36, 3]} />
            <meshBasicMaterial color={flags[index % flags.length]} side={THREE.DoubleSide} />
          </mesh>
        );
      })}
    </group>
  );
}

/* お正月 ------------------------------------------------------------------ */

function Kadomatsu({ x, z }: { x: number; z: number }) {
  const assets = useDisposable(
    () => ({
      bamboo: soft('#6fae4a'),
      cut: soft('#e8f5c8'),
      pine: soft('#2f6a3a'),
      straw: soft('#d9b56a'),
      rope: soft('#8a5a36'),
    }),
    [],
  );
  const stalks = [
    { dx: 0, dz: -0.08, h: 1.5 },
    { dx: -0.16, dz: 0.1, h: 1.2 },
    { dx: 0.16, dz: 0.1, h: 1.05 },
  ];
  return (
    <group position={[x, 0, z]}>
      <mesh material={assets.straw} position={[0, 0.28, 0]}>
        <cylinderGeometry args={[0.42, 0.46, 0.56, 16]} />
      </mesh>
      {[0.14, 0.42].map((y) => (
        <mesh key={y} material={assets.rope} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.45, 0.03, 6, 20]} />
        </mesh>
      ))}
      {stalks.map((stalk) => (
        <group key={stalk.dx} position={[stalk.dx, 0, stalk.dz]}>
          <mesh material={assets.bamboo} position={[0, stalk.h / 2 + 0.3, 0]}>
            <cylinderGeometry args={[0.1, 0.1, stalk.h, 12]} />
          </mesh>
          <mesh material={assets.cut} position={[0, stalk.h + 0.31, 0]} rotation={[0.6, 0, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.02, 12]} />
          </mesh>
        </group>
      ))}
      {[0, 1, 2, 3, 4].map((index) => {
        const angle = (index / 5) * Math.PI * 2;
        return (
          <mesh
            key={angle}
            material={assets.pine}
            position={[Math.cos(angle) * 0.34, 0.66, Math.sin(angle) * 0.34]}
          >
            <coneGeometry args={[0.18, 0.4, 7]} />
          </mesh>
        );
      })}
    </group>
  );
}

function KagamiMochi() {
  const assets = useDisposable(
    () => ({
      mochi: soft('#fffaf0'),
      orange: soft('#ff9a2a'),
      leaf: soft('#3f8a45'),
      stand: soft('#c9462c'),
    }),
    [],
  );
  return (
    <group position={[0, 0, 4.4]}>
      <mesh material={assets.stand} position={[0, 0.2, 0]}>
        <boxGeometry args={[0.9, 0.4, 0.9]} />
      </mesh>
      <mesh material={assets.mochi} position={[0, 0.55, 0]} scale={[1, 0.55, 1]}>
        <sphereGeometry args={[0.42, 20, 14]} />
      </mesh>
      <mesh material={assets.mochi} position={[0, 0.82, 0]} scale={[1, 0.55, 1]}>
        <sphereGeometry args={[0.3, 20, 14]} />
      </mesh>
      <mesh material={assets.orange} position={[0, 1.03, 0]}>
        <sphereGeometry args={[0.13, 14, 10]} />
      </mesh>
      <mesh
        material={assets.leaf}
        position={[0.06, 1.14, 0]}
        rotation={[0, 0, -0.6]}
        scale={[1, 0.3, 0.6]}
      >
        <sphereGeometry args={[0.08, 8, 6]} />
      </mesh>
    </group>
  );
}

export function NewYear({ banner }: { banner: string | null }) {
  // 南の入り口（入ってきた人が立つ側）と、北のトロッコへの道の両わきに門松。
  const pairs = [
    { x: -1.8, z: 11.6 },
    { x: 1.8, z: 11.6 },
    { x: -1.9, z: -12.2 },
    { x: 1.9, z: -12.2 },
  ];
  return (
    <group>
      {pairs.map((spot) => (
        <Kadomatsu key={`${spot.x}${spot.z}`} x={spot.x} z={spot.z} />
      ))}
      <KagamiMochi />
      {banner && (
        <Banner text={banner} z={-5.2} height={2.9} background="#c9302c" color="#fff3d6" />
      )}
    </group>
  );
}

/* 誕生日 ------------------------------------------------------------------ */

/** 噴水の上の大きなケーキ（ろうそくの火がゆらゆら）。 */
function Cake() {
  const assets = useDisposable(
    () => ({
      cream: soft('#fff7f0'),
      pink: soft('#ffb3c8'),
      berry: soft('#e0304a'),
      candle: soft('#8ec5ff'),
      flame: new THREE.MeshBasicMaterial({ color: '#ffd36b' }),
    }),
    [],
  );
  const flames = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!flames.current) return;
    flames.current.children.forEach((flame, index) => {
      const s = 1 + Math.sin(clock.elapsedTime * 12 + index * 1.7) * 0.18;
      flame.scale.set(1, s, 1);
    });
  });
  const tiers = [
    { r: 0.95, h: 0.42, y: 2.14 },
    { r: 0.7, h: 0.36, y: 2.53 },
    { r: 0.46, h: 0.3, y: 2.86 },
  ];
  const berries = Array.from({ length: 10 }, (_, index) => (index / 10) * Math.PI * 2);
  const candles = Array.from({ length: 5 }, (_, index) => (index / 5) * Math.PI * 2);
  return (
    <group>
      {tiers.map((tier) => (
        <group key={tier.y} position={[0, tier.y, 0]}>
          <mesh material={assets.cream}>
            <cylinderGeometry args={[tier.r, tier.r, tier.h, 32]} />
          </mesh>
          <mesh material={assets.pink} position={[0, -tier.h / 2 + 0.05, 0]}>
            <torusGeometry args={[tier.r, 0.05, 8, 32]} />
          </mesh>
        </group>
      ))}
      {berries.map((angle) => (
        <mesh
          key={angle}
          material={assets.berry}
          position={[Math.cos(angle) * 0.62, 2.74, Math.sin(angle) * 0.62]}
        >
          <sphereGeometry args={[0.07, 10, 8]} />
        </mesh>
      ))}
      {candles.map((angle) => (
        <mesh
          key={angle}
          material={assets.candle}
          position={[Math.cos(angle) * 0.28, 3.14, Math.sin(angle) * 0.28]}
        >
          <cylinderGeometry args={[0.03, 0.03, 0.26, 8]} />
        </mesh>
      ))}
      <group ref={flames}>
        {candles.map((angle) => (
          <mesh
            key={angle}
            material={assets.flame}
            position={[Math.cos(angle) * 0.28, 3.32, Math.sin(angle) * 0.28]}
          >
            <coneGeometry args={[0.04, 0.12, 8]} />
          </mesh>
        ))}
      </group>
      <pointLight position={[0, 3.6, 0]} color="#ffcf7a" intensity={3} distance={5} />
    </group>
  );
}

/** 噴水のまわりの風船（ゆらゆら）。 */
function Balloons() {
  const colors = [
    '#ff6b8f',
    '#ffd43b',
    '#69db7c',
    '#4dabf7',
    '#c77dff',
    '#ffa94d',
    '#ff8fb8',
    '#7fd1ff',
  ];
  const group = useRef<THREE.Group>(null);
  const assets = useDisposable(
    () => ({
      string: new THREE.MeshBasicMaterial({ color: '#9a9a9a' }),
      ...Object.fromEntries(colors.map((color) => [color, soft(color)])),
    }),
    [],
  );
  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.children.forEach((balloon, index) => {
      balloon.position.y = Math.sin(clock.elapsedTime * 1.3 + index) * 0.08;
      balloon.rotation.z = Math.sin(clock.elapsedTime * 0.9 + index * 2) * 0.08;
    });
  });
  return (
    <group ref={group}>
      {colors.map((color, index) => {
        // 手前半分だけに並べる（奥に置くと、横断幕の字にかぶる）。
        const angle = -0.35 + (index / (colors.length - 1)) * (Math.PI + 0.7);
        const x = Math.cos(angle) * 3.25;
        const z = Math.sin(angle) * 3.25;
        const top = 1.9 + (index % 3) * 0.3;
        return (
          <group key={color} position={[x, 0, z]}>
            <mesh material={assets.string} position={[0, (top + 0.55) / 2, 0]}>
              <cylinderGeometry args={[0.006, 0.006, top - 0.55, 4]} />
            </mesh>
            <mesh
              material={assets[color as keyof typeof assets] as THREE.Material}
              position={[0, top + 0.3, 0]}
              scale={[1, 1.18, 1]}
            >
              <sphereGeometry args={[0.3, 16, 12]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function BirthdayParty({ banner }: { banner: string }) {
  return (
    <group>
      <Cake />
      <Balloons />
      <Banner text={banner} z={-5.2} height={2.9} background="#fff3f8" color="#e0306a" />
    </group>
  );
}

/** 季節ごとの飾りを、まとめて置く。 */
export function SeasonalDecor({
  decor,
  night,
  lowQuality,
  birthdayBanner,
  newYearBanner,
}: {
  decor: PlazaDecor;
  /** 夕方か、暗いテーマ（ほたるが飛ぶ）。 */
  night: boolean;
  lowQuality: boolean;
  birthdayBanner: string | null;
  newYearBanner: string | null;
}) {
  const scale = lowQuality ? 0.5 : 1;
  const group = useRef<THREE.Group>(null);
  // 大きな飾り（門松・雪だるま・ケーキ・柱）は、影を落とす。
  useEffect(() => {
    group.current?.traverse((item) => {
      if (!(item instanceof THREE.Mesh) || item instanceof THREE.InstancedMesh) return;
      const material = item.material as THREE.Material;
      if (material.transparent || material instanceof THREE.MeshBasicMaterial) return;
      item.castShadow = true;
      item.receiveShadow = true;
    });
  });
  return (
    <group ref={group}>
      {decor.season === 'spring' && (
        <>
          <FallingParticles kind="petals" count={Math.round(320 * scale)} />
          <Fallen kind="petals" count={Math.round(240 * scale)} />
        </>
      )}
      {decor.season === 'summer' && <Sunflowers count={Math.round(60 * scale)} />}
      {decor.season === 'summer' && night && <Fireflies count={Math.round(70 * scale)} />}
      {decor.season === 'autumn' && (
        <>
          <FallingParticles kind="leaves" count={Math.round(200 * scale)} />
          <Fallen kind="leaves" count={Math.round(160 * scale)} />
        </>
      )}
      {decor.season === 'winter' && (
        <>
          <FallingParticles kind="snow" count={Math.round(520 * scale)} />
          <Snowmen />
        </>
      )}
      {decor.newYear && <NewYear banner={birthdayBanner ? null : newYearBanner} />}
      {birthdayBanner && <BirthdayParty banner={birthdayBanner} />}
    </group>
  );
}
