import { seededRandom } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Atmosphere } from '../look/atmosphere';
import { patch } from '../look/surface';
import type { WorldAssets } from '../look/world';
import { MAX_PUSHERS, windUniforms } from '../wind';
import { meadowGlsl, meadowUniforms } from './Ground';

/** 草を生やす四角の、一辺（m）。カメラについてきて、通りすぎた草は前へ回る。 */
const FIELD = 46;

/** 先のとがった葉を、少しずつ向きを変えて束ねる。 */
function tuft(blades: number, segments: number): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < blades; b++) {
    const angle = (b / blades) * Math.PI * 2 + b * 1.7;
    const lean = 0.35 + ((b * 7) % 5) * 0.11;
    const height = 0.72 + ((b * 13) % 7) * 0.05;
    const out = 0.02 + (b % 3) * 0.016;
    const [ox, oz] = [Math.cos(angle * 2.3) * out * 2.4, Math.sin(angle * 2.3) * out * 2.4];
    const start = position.length / 3;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const w = 0.021 * (1 - t) ** 0.7;
      const bend = t * t * lean * 0.42;
      const [cx, cz] = [Math.cos(angle) * bend + ox, Math.sin(angle) * bend + oz];
      const [sx, sz] = [-Math.sin(angle) * w, Math.cos(angle) * w];
      if (s === segments) position.push(cx, t * height, cz);
      else position.push(cx - sx, t * height, cz - sz, cx + sx, t * height, cz + sz);
      if (s < segments) {
        const k = start + s * 2;
        if (s === segments - 1) index.push(k, k + 1, k + 2);
        else index.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  const normal = new Float32Array(position.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/** 足元から野原へ広がる草。風が渡り、人が通ると、よける。 */
export function Grass({
  air,
  assets,
  count,
  share,
}: {
  air: Atmosphere;
  assets: WorldAssets;
  count: number;
  /** 生やす割合（遅い端末で減らす）。 */
  share: number;
}) {
  const light = !assets.normals;
  const mesh = useRef<THREE.Mesh>(null);
  const camera = useThree((state) => state.camera);
  const center = useMemo(() => ({ value: new THREE.Vector2() }), []);
  const geometry = useMemo(() => {
    const base = light ? tuft(3, 1) : tuft(5, 2);
    const instanced = new THREE.InstancedBufferGeometry();
    instanced.setAttribute('position', base.attributes.position!);
    instanced.setAttribute('normal', base.attributes.normal!);
    instanced.setIndex(base.index);
    const seeds = new Float32Array(count * 4);
    // 縦横のますに1本ずつ、位置をずらして置く（かたよらず、列にも見えない）。
    const random = seededRandom(91);
    const side = Math.ceil(Math.sqrt(count));
    const order = Array.from({ length: side * side }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [order[i], order[k]] = [order[k]!, order[i]!];
    }
    for (let i = 0; i < count; i++) {
      const cell = order[i]!;
      seeds[i * 4] = ((cell % side) + random()) / side;
      seeds[i * 4 + 1] = (Math.floor(cell / side) + random()) / side;
      seeds[i * 4 + 2] = random();
      seeds[i * 4 + 3] = random();
    }
    instanced.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    instanced.instanceCount = count;
    return instanced;
  }, [count, light]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    geometry.instanceCount = Math.round(count * share);
  }, [geometry, count, share]);
  const material = useMemo(() => {
    // 葉の面の向きは使わず、地面と同じ上向きの光で照らす（ちらつかず、野原とひと続きに見える）。
    const blades = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    blades.onBeforeCompile = (shader) => {
      patch(shader, {
        uniforms: {
          ...meadowUniforms(air),
          uTip: { value: new THREE.Color(air.grassTip) },
          uMask: { value: assets.mask },
          uCenter: center,
          uPushers: windUniforms.uPushers,
        },
        vertexHead: `
attribute vec4 aSeed;
uniform float uTime;
uniform float uSnow;
uniform float uSpan;
uniform vec2 uCenter;
uniform sampler2D uMask;
uniform sampler2D uNoise;
uniform vec3 uTip;
uniform vec3 uPushers[${MAX_PUSHERS}];
varying vec3 vBlade;
varying float vShade;
${meadowGlsl}
float hill(vec2 p) {
  float r = length(p);
  if (r <= 33.0) return 0.0;
  float rise = smoothstep(33.0, 110.0, r);
  float waves = sin(p.x * 0.045 + 1.3) * cos(p.y * 0.052 - 0.4) * 3.2 + sin((p.x + p.y) * 0.021) * 2.4 + cos(p.x * 0.11 - p.y * 0.07) * 0.6;
  return rise * (7.0 + waves) + smoothstep(33.0, 60.0, r) * 0.6;
}`,
        vertexMove: `
  vec2 root = aSeed.xy * ${FIELD.toFixed(1)};
  root = uCenter + mod(root - uCenter + ${(FIELD / 2).toFixed(1)}, ${FIELD.toFixed(1)}) - ${(FIELD / 2).toFixed(1)};
  vec4 mask = texture2D(uMask, root / (2.0 * uSpan) + 0.5);
  float inside = step(max(abs(root.x), abs(root.y)), uSpan - 1.0);
  mask = mix(vec4(0.0, 1.0, 1.0, 1.0), mask, inside);
  float clump = texture2D(uNoise, root * 0.043).r * 0.65 + texture2D(uNoise, root * 0.21).g * 0.35;
  float away = length(root - uCenter) / ${(FIELD / 2).toFixed(1)};
  // 雪の季節は、雪からのぞく枯れ草が、かたまって少しだけ。
  float grow = mask.g * mix(1.0, smoothstep(0.56, 0.62, clump) * step(aSeed.z, 0.55), uSnow) * smoothstep(0.02, 0.25, aSeed.z + mask.g - 0.55) * (1.0 - smoothstep(0.78, 1.0, away));
  float tall = (0.13 + 0.25 * smoothstep(0.32, 0.68, clump) + 0.08 * aSeed.w) * grow * mix(1.0, 0.5, uSnow);
  float yaw = aSeed.w * 6.2831853;
  mat2 turn = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw));
  float up = position.y;
  vec3 blade = vec3(turn * position.xz, up).xzy;
  blade = vec3(blade.x * (0.55 + tall * 2.0) * step(0.01, tall), up * tall, blade.z * (0.55 + tall * 2.0) * step(0.01, tall));
  // 風：野原をゆっくり渡る大きな波と、葉先のふるえ。
  float gust = texture2D(uNoise, root * 0.011 - vec2(uTime * 0.021, uTime * 0.012)).r;
  float bend = (smoothstep(0.4, 0.75, gust) * 0.75 + 0.12 * sin(uTime * 3.1 + aSeed.z * 40.0)) * up * up * tall;
  blade.xz += vec2(0.85, 0.5) * bend;
  for (int i = 0; i < ${light ? 1 : MAX_PUSHERS}; i++) {
    float reachOut = uPushers[i].y * 0.8;
    vec2 gap = root - uPushers[i].xz;
    float far = length(gap);
    if (reachOut > 0.0 && far < reachOut) {
      float press = 1.0 - far / reachOut;
      blade.xz += normalize(gap + 0.0001) * press * up * 0.3;
      blade.y *= 1.0 - press * 0.65;
    }
  }
  transformed = vec3(root.x, hill(root), root.y) + blade;
  vec3 ground = meadowColor(root);
  vBlade = mix(ground * 0.66, mix(ground, uTip, 0.42 + 0.3 * aSeed.z) * 1.12, up);
  vBlade = mix(vBlade, vec3(0.62, 0.54, 0.4) * (0.7 + 0.5 * up), uSnow * 0.8);
  vShade = mask.b * mix(0.6, 1.0, up);`,
        head: `
varying vec3 vBlade;
varying float vShade;`,
        color: 'diffuseColor.rgb = vBlade;',
        occlusion: 'vShade',
        finish: `
  // 日にすける葉
  float through = pow(max(dot(normalize(vWorld - cameraPosition), uSunDirection), 0.0), 3.0);
  outgoingLight += diffuseColor.rgb * uHazeSun * through * 0.35 * shade;`,
      });
      // 裏から見た葉も、上向きの光で照らす。
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;',
      );
    };
    blades.customProgramCacheKey = () => `plaza-grass-${light}`;
    return blades;
  }, [air, assets, center, light]);
  useEffect(() => () => material.dispose(), [material]);
  const forward = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    // 見ている先を中心に生やす（背中側には、ほとんど生やさない）。
    camera.getWorldDirection(forward);
    const flat = Math.hypot(forward.x, forward.z) || 1;
    const ahead = FIELD * 0.42;
    center.value.set(
      camera.position.x + (forward.x / flat) * ahead,
      camera.position.z + (forward.z / flat) * ahead,
    );
  });
  return (
    <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} receiveShadow />
  );
}
