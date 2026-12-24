import * as THREE from 'three';
import { detectQuality } from '../quality';
import { look, lookGlsl } from './uniforms';
import type { WorldAssets } from './world';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** 軽い画質（GPU のない端末）では、反射とでこぼこを省いた材質にする。 */
export const isLight = (): boolean => detectQuality().quality === 'low';

/**
 * three.js の材質に、ひろばの光（灯りの地図・かすみ・色の調子）を足す。
 * vertex / fragment には、材質ごとの追加分を渡す。
 */
export function patch(
  shader: Shader,
  parts: {
    uniforms?: Record<string, THREE.IUniform>;
    vertexHead?: string;
    /** transformed（その物の中の位置）を動かすところ。 */
    vertexMove?: string;
    vertexEnd?: string;
    head?: string;
    color?: string;
    roughness?: string;
    normal?: string;
    glow?: string;
    /** 陰り。0〜1 の float の式。 */
    occlusion?: string;
    /** 色が決まった後（かすみの前）。 */
    finish?: string;
  } = {},
): void {
  Object.assign(shader.uniforms, look, parts.uniforms);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vWorld;\n${parts.vertexHead ?? ''}`,
    )
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${parts.vertexMove ?? ''}`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
#ifdef USE_INSTANCING
  vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
${parts.vertexEnd ?? ''}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vWorld;\n${lookGlsl}\n${parts.head ?? ''}`,
    )
    .replace('#include <map_fragment>', `#include <map_fragment>\n${parts.color ?? ''}`)
    .replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>\n${parts.roughness ?? ''}`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>\n${parts.normal ?? ''}`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n${parts.glow ?? ''}`,
    )
    .replace(
      '#include <aomap_fragment>',
      `#ifdef LAMBERT
  float skyward = 0.5 + 0.5 * inverseTransformDirection(normal, viewMatrix).y;
  reflectedLight.indirectDiffuse += mix(uAmbientGround, uAmbientSky, skyward) * diffuseColor.rgb * RECIPROCAL_PI;
#endif
${
  parts.occlusion
    ? `float shade = ${parts.occlusion};
  reflectedLight.indirectDiffuse *= shade;
  reflectedLight.directDiffuse *= 0.55 + 0.45 * shade;
#ifdef STANDARD
  reflectedLight.indirectSpecular *= shade * shade;
#endif`
    : 'float shade = 1.0;'
}`,
    )
    .replace(
      '#include <opaque_fragment>',
      `vec3 outward = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += lampLight(vWorld, outward) * diffuseColor.rgb * shade;
  ${parts.finish ?? ''}
  outgoingLight = applyHaze(gradeColor(outgoingLight), vWorld, cameraPosition);
  #include <opaque_fragment>`,
    )
    .replace('#include <fog_fragment>', '');
}

/** 接線を持たない形に、でこぼこの絵を当てる（画面の上での傾きから、向きを求める）。 */
export const bumpGlsl = /* glsl */ `
vec3 bumpNormal(vec3 n, vec2 tilt, vec2 at, vec3 eye) {
  vec3 q0 = dFdx(eye);
  vec3 q1 = dFdy(eye);
  vec2 st0 = dFdx(at);
  vec2 st1 = dFdy(at);
  vec3 q1perp = cross(q1, n);
  vec3 q0perp = cross(n, q0);
  vec3 t = q1perp * st0.x + q0perp * st1.x;
  vec3 b = q1perp * st0.y + q0perp * st1.y;
  float size = max(dot(t, t), dot(b, b));
  float scale = size == 0.0 ? 0.0 : inversesqrt(size);
  return normalize((t * tilt.x + b * tilt.y) * scale + n);
}
`;

/** 建物と小物の材質。1つの材質で、木・石・漆喰・金属・布・岩を描き分ける。 */
export function worldMaterial(
  assets: WorldAssets,
  /** カメラのすぐ前に来たら、細かな網目で透かす（街灯）。 */
  { clearing = false }: { clearing?: boolean } = {},
): THREE.Material {
  const light = !assets.normals;
  const material = light
    ? new THREE.MeshLambertMaterial()
    : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  material.onBeforeCompile = (shader) =>
    patch(shader, {
      uniforms: { uColors: { value: assets.colors }, uNormals: { value: assets.normals } },
      vertexHead: `
attribute float aSky;
attribute vec2 aUv;
attribute vec4 aTint;
attribute vec4 aSurface;
varying vec2 vAt;
varying float vSky;
varying vec4 vTint;
varying vec4 vSurface;
uniform float uTime;`,
      vertexMove: `
  vAt = aUv / 2048.0;
  vSky = aSky;
  vTint = aTint;
  vSurface = aSurface;
  if (aSurface.w > 0.0) {
    vec3 at = (modelMatrix * vec4(position, 1.0)).xyz;
    float push = sin(uTime * 1.7 + at.x * 1.3 + at.z) * 0.6 + sin(uTime * 3.9 + at.y * 4.0 + at.x * 2.0) * 0.4 + 0.25;
    transformed += objectNormal * push * aSurface.w * 0.16 / length(modelMatrix[0].xyz);
  }`,
      head: `
uniform mediump sampler2DArray uColors;
${light ? '' : 'uniform mediump sampler2DArray uNormals;'}
varying vec2 vAt;
varying float vSky;
varying vec4 vTint;
varying vec4 vSurface;
${light ? '' : bumpGlsl}`,
      color: `
  ${
    clearing
      ? `vec3 gap = cameraPosition - vWorld;
  float clear = smoothstep(2.6, 4.4, length(vec3(gap.x, max(0.0, cameraPosition.y - 3.6), gap.z)));
  if (clear < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= clear) discard;`
      : ''
  }
  float layer = floor(vSurface.x * 255.0 + 0.5);
  vec3 texel = texture(uColors, vec3(vAt, layer)).rgb;
  texel *= texel * 4.0;
  diffuseColor.rgb = vTint.rgb * vTint.rgb * texel;
  ${light ? '' : 'vec3 relief = texture(uNormals, vec3(vAt, layer)).rgb;'}
  float glow = max(0.0, vSurface.z * 2.0 - 1.0);
  // 雪：上を向いていて、屋根や木にさえぎられていない所に積もる。
  vec3 upward = inverseTransformDirection(normalize(vNormal), viewMatrix);
  float snow = uSnow * smoothstep(0.35, 0.95, vSky) * smoothstep(0.42, 0.72, upward.y + (texel.g - 1.0) * 0.22) * (1.0 - step(0.001, glow));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.98), snow);`,
      roughness: `
  roughnessFactor = mix(clamp(vSurface.y * (0.6 + relief.b * 0.55), 0.06, 1.0), 0.8, snow);
  metalnessFactor = (vSurface.z < 0.5 ? vSurface.z * 2.0 : 0.0) * (1.0 - snow);`,
      normal: light
        ? ''
        : `normal = bumpNormal(normal, (relief.xy * 2.0 - 1.0) * (1.0 - snow * 0.8) * 1.15, vAt, -vViewPosition);`,
      glow: `
  totalEmissiveRadiance += vTint.rgb * vTint.rgb * mix(texel, vec3(1.0), 0.5) * glow * glow * uWindow * 2.4;`,
      occlusion: 'vTint.a',
    });
  material.customProgramCacheKey = () => `plaza-world-${light}-${clearing}`;
  return material;
}

/**
 * やわらかい材質（アバター・ペット・贈り物・季節の飾り）。日の当たらない側にも光が回りこみ、
 * 輪かくがほんのり明るい。粘土のように見えないよう、影の境目に、肌や布の色をにじませる。
 */
export function soft(
  color: THREE.ColorRepresentation,
  extra: {
    roughness?: number;
    metalness?: number;
    map?: THREE.Texture | null;
    side?: THREE.Side;
    transparent?: boolean;
    opacity?: number;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    alphaTest?: number;
    depthWrite?: boolean;
    /** 影の境目ににじむ色（肌は赤みを強く）。 */
    bleed?: number;
    /** 布の目。 */
    weave?: boolean;
    /** 挽いた木の年輪と、足元の陰り（盤の駒）。 */
    grain?: boolean;
  } = {},
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const {
    roughness = 0.72,
    metalness = 0,
    bleed = 0.35,
    weave = false,
    grain = false,
    ...common
  } = extra;
  const material = isLight()
    ? new THREE.MeshLambertMaterial({ color, ...common })
    : new THREE.MeshStandardMaterial({ color, roughness, metalness, ...common });
  material.onBeforeCompile = (shader) =>
    patch(shader, {
      vertexHead: 'varying vec3 vInner;',
      vertexMove: 'vInner = position;',
      head: `varying vec3 vInner;`,
      color: grain
        ? `
  float ring = length(vInner.xz * vec2(1.0, 0.55) + vec2(0.31 + sin(vInner.y * 5.0) * 0.012, 0.06));
  float year = sin(ring * 120.0 + sin(vInner.y * 9.0) * 1.2);
  diffuseColor.rgb *= 1.0 + (year * 0.09 + sin(ring * 47.0) * 0.06) * (1.0 - smoothstep(0.4, 1.4, fwidth(ring * 120.0)));
  diffuseColor.rgb *= 0.62 + 0.38 * smoothstep(-0.02, 0.2, vInner.y);`
        : weave
          ? `
  vec3 thread = vInner * 210.0;
  float fade = 1.0 - smoothstep(0.35, 1.2, fwidth(thread.y));
  diffuseColor.rgb *= 1.0 + (sin(thread.y) * sin(thread.x + thread.z) * 0.13 - 0.03) * fade;`
          : '',
      finish: `
  vec3 toEye = normalize(vViewPosition);
  float edge = pow(1.0 - max(dot(normal, toEye), 0.0), 3.0);
#if NUM_DIR_LIGHTS > 0
  // 回りこむ光：影の側の、境目から少し先まで。
  float side = dot(normal, directionalLights[0].direction);
  float wrap = max(0.0, (side + 0.45) / 1.45) - max(0.0, side);
  vec3 tone = mix(vec3(1.0), diffuseColor.rgb / max(0.02, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), ${bleed.toFixed(2)});
  outgoingLight += diffuseColor.rgb * tone * directionalLights[0].color * wrap * 0.24;
  outgoingLight += (0.25 + diffuseColor.rgb) * directionalLights[0].color * edge * (0.5 + 0.5 * side) * 0.055;
#endif`,
    });
  material.customProgramCacheKey = () => `plaza-soft-${bleed}-${weave}-${grain}`;
  return material;
}

export type SoftMaterial = ReturnType<typeof soft>;
