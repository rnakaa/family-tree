import {
  groundHeight,
  onPath,
  PLAZA_RADIUS,
  portals,
  seededRandom,
  trees,
} from '@family-tree/plaza';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Atmosphere } from '../look/atmosphere';
import { patch } from '../look/surface';
import { MAX_PUSHERS, windUniforms } from '../wind';

const STEM = 0.46;

/** 色を頂点に塗る。amount が1の所は、花ごとの色になる（花びら）。 */
function paint(
  geometry: THREE.BufferGeometry,
  color: (y: number, r: number) => THREE.Color,
  amount: number,
): THREE.BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = plain.attributes.position as THREE.BufferAttribute;
  const tint = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const c = color(position.getY(i), Math.hypot(position.getX(i), position.getZ(i)));
    tint.set([c.r, c.g, c.b, amount], i * 4);
  }
  plain.setAttribute('aTint', new THREE.BufferAttribute(tint, 4));
  plain.deleteAttribute('uv');
  if (amount === 0) {
    // 茎と葉は、野原と同じ上向きの光で照らす（細い物が、黒い線に見えないように）。
    const normal = plain.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  }
  return plain;
}

/** 1枚の花びら：根元が細く、まん中がふくらみ、先が少し反る。 */
function petal(length: number, width: number, cup: number, steps: number): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const w = width * Math.sin(Math.PI * Math.min(0.94, 0.1 + t * 0.84)) ** 0.8;
    const y = cup * Math.sin(t * 2.2) - t * t * cup * 0.55;
    position.push(t * length, y + w * 0.25, -w, t * length, y, 0, t * length, y + w * 0.25, w);
    if (s === steps) continue;
    const k = s * 3;
    index.push(k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function stemAndLeaves(): THREE.BufferGeometry[] {
  const [dark, bright] = [new THREE.Color('#4c7a30'), new THREE.Color('#8ab352')];
  const green = (y: number) => dark.clone().lerp(bright, Math.min(1, y / STEM));
  const stem = new THREE.CylinderGeometry(0.008, 0.014, STEM, 3, 1, true).translate(0, STEM / 2, 0);
  const leaves = [0.4, 2.7].map((angle, i) =>
    petal(0.2, 0.026, 0.13, 2)
      .rotateY(angle)
      .translate(0, 0.05 + i * 0.09, 0),
  );
  return [stem, ...leaves].map((part) => paint(part, green, 0));
}

/** ひなぎく：2枚ずつ重なる細い花びらと、盛り上がった黄色い芯。 */
function daisyGeometry(light: boolean): THREE.BufferGeometry {
  const petals = light ? 6 : 10;
  const parts = stemAndLeaves();
  for (let i = 0; i < petals; i++) {
    const blade = petal(0.135 - (i % 2) * 0.012, light ? 0.05 : 0.04, 0.03, 1);
    blade.rotateY((i / petals) * Math.PI * 2).translate(0, STEM + 0.004 + (i % 2) * 0.006, 0);
    parts.push(
      paint(blade, (_, r) => new THREE.Color().setScalar(0.72 + Math.min(1, r / 0.1) * 0.3), 1),
    );
  }
  const heart = new THREE.SphereGeometry(0.04, light ? 5 : 7, 3, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(1, 0.7, 1)
    .translate(0, STEM + 0.008, 0);
  parts.push(
    paint(
      heart,
      (_, r) => new THREE.Color('#f4b323').lerp(new THREE.Color('#b8741a'), r / 0.06),
      0,
    ),
  );
  return finish(parts);
}

/** チューリップ：外と内の3枚ずつが、合わさった杯。 */
function tulipGeometry(light: boolean): THREE.BufferGeometry {
  const parts = stemAndLeaves();
  const count = light ? 4 : 6;
  for (let i = 0; i < count; i++) {
    const inner = i % 2;
    const steps = 2;
    const blade = petal(0.19, 0.066 - inner * 0.01, 0.0, steps);
    const position = blade.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < position.count; k++) {
      const t = position.getX(k) / 0.19;
      const side = position.getZ(k);
      const r = Math.sin(Math.min(1, t * 1.5 + 0.08) * 1.7) * 0.07 - t * t * 0.022 - inner * 0.01;
      position.setXYZ(k, r - side * side * 6, t * 0.185, side);
    }
    blade.computeVertexNormals();
    blade.rotateY((i / count) * Math.PI * 2).translate(0, STEM - 0.012, 0);
    parts.push(
      paint(blade, (y) => new THREE.Color().setScalar(0.66 + ((y - STEM) / 0.18) * 0.42), 1),
    );
  }
  return finish(parts);
}

function finish(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('flower parts do not match');
  for (const part of parts) part.dispose();
  return merged;
}

interface Placement {
  x: number;
  z: number;
  y: number;
  scale: number;
  yaw: number;
  color: number;
  tulip: boolean;
}

function blocked(x: number, z: number): boolean {
  if (Math.hypot(x, z) < PLAZA_RADIUS + 1.2) return true;
  if (onPath(x, z)) return true;
  if (portals.some((spec) => Math.hypot(spec.x - x, spec.z - z) < 4.5)) return true;
  return trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 1.1 * tree.scale);
}

/** 花の置き場所。歩く所は、色のそろった群れに。丘の上は、色の帯になるほど一面に。 */
function placeFlowers(count: number, colors: number): Placement[] {
  const random = seededRandom(77);
  const out: Placement[] = [];
  const inner = PLAZA_RADIUS + 1.2;
  let guard = 0;
  while (out.length < count && guard < count * 14) {
    guard++;
    // 半分は、歩く辺りに。残りを丘へ。
    const near = random() < 0.5;
    const [from, to] = near ? [inner, 38] : [38, 118];
    const r = Math.sqrt(random() * (to * to - from * from) + from * from);
    const angle = random() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    // 咲く所と咲かない所を、はっきり分ける（ぱらぱら散ると、ごみのように見える）。
    const clump = near
      ? Math.sin(x * 0.35 + Math.cos(z * 0.21) * 2) * Math.cos(z * 0.31 - Math.sin(x * 0.17) * 2)
      : Math.sin(x * 0.071 + Math.cos(z * 0.043) * 2) *
        Math.cos(z * 0.063 - Math.sin(x * 0.031) * 2);
    if (random() > 0.015 + Math.max(0, clump - 0.3) * 3.2) continue;
    if (blocked(x, z)) continue;
    // 同じ色が、かたまって咲く。丘では、うねる帯になる。
    const wave = near
      ? x * 0.13 + Math.sin(z * 0.19) * 1.6 + 40
      : (x * 0.55 + z * 0.84) / 10 + Math.sin(x * 0.04) * 1.3 + 40;
    const band = Math.floor(wave + (random() - 0.5) * (near ? 1.4 : 0.4));
    const color = ((band % colors) + colors) % colors;
    out.push({
      x,
      z,
      y: groundHeight(x, z),
      scale: near ? 0.72 + random() * 0.45 : 1.25 + random() * 0.7,
      yaw: random() * Math.PI * 2,
      color,
      tulip: near ? band % 3 === 1 : random() < 0.35,
    });
  }
  return out;
}

/** 野原の花。茎・葉・花びらをまとめて、種類ごとに1回で描く。 */
export function Meadow({
  air,
  colors,
  count,
  light,
}: {
  air: Atmosphere;
  colors: string[];
  count: number;
  light: boolean;
}) {
  const plan = useMemo(() => {
    // 雪の季節は、雪の間からのぞくくらいに。
    const flowers = placeFlowers(Math.round(count * (1 - air.snow * 0.96)), colors.length);
    // 丘の花は、形を簡単にする。
    const far = (flower: Placement) => Math.hypot(flower.x, flower.z) > 38;
    return [
      flowers.filter((flower) => !flower.tulip && !far(flower)),
      flowers.filter((flower) => flower.tulip && !far(flower)),
      flowers.filter((flower) => !flower.tulip && far(flower)),
      flowers.filter((flower) => flower.tulip && far(flower)),
    ];
  }, [count, air.snow, colors.length]);

  const assets = useMemo(() => {
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      patch(shader, {
        uniforms: { uPushers: windUniforms.uPushers },
        vertexHead: `
attribute vec4 aTint;
varying vec3 vPetal;
varying float vUp;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uPushers[${MAX_PUSHERS}];`,
        vertexMove: `
  vPetal = aTint.rgb;
#ifdef USE_INSTANCING_COLOR
  vPetal *= mix(vec3(1.0), instanceColor, aTint.a);
#endif
  vUp = clamp(position.y / ${STEM.toFixed(2)}, 0.0, 1.0);`,
        head: 'varying vec3 vPetal;\nvarying float vUp;',
        color: 'diffuseColor.rgb = vPetal;',
        occlusion: 'mix(0.62, 1.0, vUp)',
        finish: `
  // うすい花びらに、日がすける。
  float through = pow(max(dot(normalize(vWorld - cameraPosition), uSunDirection), 0.0), 2.0);
  outgoingLight += diffuseColor.rgb * uHazeSun * (0.05 + through * 0.4) * vUp;`,
      });
      // 花ごとの色は花びらだけに掛けてあるので、three.js が全体へ掛ける分は外す（茎が黒ずむため）。
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');
      // 裏から見た花びらも、表と同じ明るさに。
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;',
      );
      // 向きを変えて置いたあとの、世界の中で曲げる（どの花も、同じ風下へなびく）。
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 placed = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
vec2 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
float bend = vUp * vUp;
float gust = texture2D(uNoise, root * 0.011 - vec2(uTime * 0.021, uTime * 0.012)).r;
vec2 lean = vec2(0.85, 0.5) * (smoothstep(0.4, 0.75, gust) * 0.13 + 0.022 * sin(uTime * 2.6 + root.x * 3.0 + root.y));
for (int i = 0; i < ${light ? 1 : MAX_PUSHERS}; i++) {
  vec2 gap = root - uPushers[i].xz;
  float far = length(gap);
  if (far < uPushers[i].y) lean += normalize(gap + 0.0001) * (1.0 - far / uPushers[i].y) * 0.5;
}
placed.xz += lean * bend;
placed.y -= dot(lean, lean) * bend * 0.45;
vWorld = placed.xyz;
vec4 mvPosition = viewMatrix * placed;
gl_Position = projectionMatrix * mvPosition;`,
      );
    };
    material.customProgramCacheKey = () => `plaza-flower-${light}`;
    return {
      shapes: [
        daisyGeometry(light),
        tulipGeometry(light),
        daisyGeometry(true),
        tulipGeometry(true),
      ],
      material,
    };
  }, [light]);
  useEffect(
    () => () => {
      for (const shape of assets.shapes) shape.dispose();
      assets.material.dispose();
    },
    [assets],
  );

  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const color = new THREE.Color();
    const tones = colors.map((value) => new THREE.Color(value).offsetHSL(0, 0.04, -0.05));
    plan.forEach((flowers, kind) => {
      const mesh = meshes.current[kind];
      if (!mesh) return;
      flowers.forEach((flower, index) => {
        rotation.setFromEuler(
          euler.set(Math.sin(flower.yaw * 3) * 0.2, flower.yaw, Math.cos(flower.yaw * 5) * 0.2),
        );
        matrix.compose(
          new THREE.Vector3(flower.x, flower.y, flower.z),
          rotation,
          new THREE.Vector3(flower.scale, flower.scale * (0.85 + (index % 5) * 0.08), flower.scale),
        );
        mesh.setMatrixAt(index, matrix);
        color
          .copy(tones[flower.color]!)
          .offsetHSL(((index % 7) - 3) * 0.004, 0, ((index % 5) - 2) * 0.018);
        mesh.setColorAt(index, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }, [plan, colors]);

  return (
    <group>
      {plan.map((flowers, kind) => (
        <instancedMesh
          // biome-ignore lint/suspicious/noArrayIndexKey: 4つの組は、いつも同じ順
          key={`${kind}-${flowers.length}`}
          ref={(mesh) => {
            meshes.current[kind] = mesh;
          }}
          args={[assets.shapes[kind], assets.material, flowers.length]}
          frustumCulled={false}
          receiveShadow
        />
      ))}
    </group>
  );
}
