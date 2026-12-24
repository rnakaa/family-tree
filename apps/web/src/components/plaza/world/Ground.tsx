import { groundHeight, PLAZA_RADIUS } from '@family-tree/plaza';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Atmosphere } from '../look/atmosphere';
import { bakeTexture } from '../look/bake';
import { layers } from '../look/layers';
import { patch } from '../look/surface';
import { look, lookGlsl } from '../look/uniforms';
import type { WorldAssets } from '../look/world';

const SIZE = 520;

/** 野原の色のむら。草の葉（world/Grass.tsx）も同じ式で色を付けるので、葉と地面がなじむ。 */
export const meadowGlsl = /* glsl */ `
uniform vec3 uGrassA;
uniform vec3 uGrassB;
uniform vec3 uGrassC;
vec3 meadowColor(vec2 at) {
  float wide = texture2D(uNoise, at * 0.0062).r;
  float patchy = texture2D(uNoise, at * 0.031 + 0.4).b;
  vec3 color = mix(uGrassC, uGrassA, smoothstep(0.34, 0.6, wide));
  return mix(color, uGrassB, smoothstep(0.48, 0.72, patchy) * 0.75);
}
`;

export function meadowUniforms(air: Atmosphere): Record<string, THREE.IUniform> {
  return {
    uGrassA: { value: new THREE.Color(air.grass[0]) },
    uGrassB: { value: new THREE.Color(air.grass[1]) },
    uGrassC: { value: new THREE.Color(air.grass[2]) },
  };
}

/** 真ん中ほど細かい格子（足元のうねりはなめらかに、遠くの丘は少ない三角形で）。 */
function terrain(rings: number, sectors: number): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const r = ring === 0 ? 0 : 20 * (SIZE / 2 / 20) ** ((ring - 1) / (rings - 1));
    for (let i = 0; i < sectors; i++) {
      const angle = (i / sectors) * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      position.push(x, groundHeight(x, z), z);
      if (ring === rings) continue;
      const a = ring * sectors + i;
      const b = ring * sectors + ((i + 1) % sectors);
      index.push(a, b, b + sectors, a, b + sectors, a + sectors);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 地面の色を決める式。毎こま計算するか（ふつう）、一度だけ計算して絵にする（軽い画質）。 */
const paintHead = (relief: boolean) => /* glsl */ `
uniform sampler2D uMask;
uniform mediump sampler2DArray uColors;
${relief ? 'uniform mediump sampler2DArray uNormals;' : ''}
${meadowGlsl}
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

/** 同心円に敷いた石畳。x：石の内側か、y：ふちの傾き、z：石ごとの乱数、tilt：傾く向き。 */
vec3 cobble(vec2 p, out vec2 tilt) {
  float width = 0.47;
  float r = length(p);
  float ring = floor(r / width);
  float count = max(5.0, floor(6.2831853 * (ring + 0.5) * width / 0.56));
  float turn = (atan(p.y, p.x) / 6.2831853 + 0.5 + hash2(vec2(ring, 3.0))) * count;
  float id = floor(turn);
  float seed = hash2(vec2(ring, mod(id, count)));
  vec2 cell = vec2((fract(turn) - 0.5) * 6.2831853 * r / count, (fract(r / width) - 0.5) * width);
  vec2 halfSize = vec2(3.14159265 * r / count, width * 0.5) - 0.024 - seed * 0.012;
  float corner = 0.1;
  vec2 q = abs(cell) - halfSize + corner;
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  edge += (texture2D(uNoise, p * 0.55).g - 0.5) * 0.03;
  vec2 radial = p / max(r, 0.001);
  vec2 around = vec2(-radial.y, radial.x);
  vec2 slope = normalize(max(q, 0.0) + 0.0001) * sign(cell);
  if (max(q.x, q.y) < 0.0) slope = q.x > q.y ? vec2(sign(cell.x), 0.0) : vec2(0.0, sign(cell.y));
  tilt = around * slope.x + radial * slope.y;
  float soft = max(0.012, fwidth(r) * 1.2);
  return vec3(smoothstep(soft * 0.5, -soft, edge), smoothstep(-0.085, 0.0, edge), seed);
}`;

const paintColor = /* glsl */ `
  vec2 at = vWorld.xz;
  float reach = length(at);
  vec2 within = at / (2.0 * uSpan) + 0.5;
  vec4 mask = texture2D(uMask, within);
  float outside = smoothstep(uSpan - 3.0, uSpan - 0.5, max(abs(at.x), abs(at.y)));
  mask = mix(mask, vec4(0.0, 1.0, 1.0, 1.0), outside);
  float shadeMap = mask.b;

  // 草：大きさのちがう2枚を重ね、くり返しを消す。
  vec3 blade = texture(uColors, vec3(at / 2.1, ${layers.indexOf('grass')}.0)).rgb;
  vec3 broad = texture(uColors, vec3(at.yx / 7.3 + 0.3, ${layers.indexOf('grass')}.0)).rgb;
  vec3 texel = blade * broad * 4.0;
  vec3 color = meadowColor(at) * mix(vec3(1.0), texel, 0.75) * 0.9;
  float rough = 0.95;
  vec2 lean = vec2(0.0);
  vec2 reliefAt = at / 2.1;
  float reliefLayer = ${layers.indexOf('grass')}.0;
  float reliefSize = 0.8;

  // 道：砂利まじりの土。草との境目は、草の濃い所ほど残る。
  float path = smoothstep(0.32, 0.62, mask.r + (blade.g - 0.5) * 0.7);
  if (path > 0.0 && outside < 1.0) {
    vec3 grit = texture(uColors, vec3(at / 1.7, ${layers.indexOf('gravel')}.0)).rgb;
    vec3 soil = vec3(0.62, 0.47, 0.32) * grit * grit * 4.0;
    soil *= 0.86 + 0.28 * texture2D(uNoise, at * 0.07).r;
    color = mix(color, soil, path);
    if (path > 0.5) { reliefAt = at / 1.7; reliefLayer = ${layers.indexOf('gravel')}.0; reliefSize = 1.1; }
  }
  float covered = 1.0;
  if (reach < ${(PLAZA_RADIUS + 0.35).toFixed(2)}) {
    vec2 tilt;
    vec3 stone = cobble(at, tilt);
    vec3 face = texture(uColors, vec3(at / 1.25 + stone.z * 3.0, ${layers.indexOf('stone')}.0)).rgb;
    // 石の色：あたたかい灰と、生成り。ところどころに、色のちがう石の輪。
    float ring = floor(reach / 0.47);
    vec3 pale = mix(vec3(0.72, 0.6, 0.46), vec3(0.52, 0.45, 0.37), smoothstep(0.25, 0.95, stone.z));
    pale = mix(pale, vec3(0.79, 0.67, 0.5), step(0.86, stone.z));
    if (ring == 9.0 || ring == 24.0) pale = mix(vec3(0.36, 0.34, 0.345), vec3(0.45, 0.4, 0.37), stone.z);
    if (ring == 10.0 || ring == 23.0) pale = vec3(0.68, 0.45, 0.3) * (0.85 + stone.z * 0.3);
    pale *= face * face * 4.0 * (0.88 + 0.24 * fract(stone.z * 7.0));
    // すり減って、人がよく通る所はなめらかに明るい。
    float worn = texture2D(uNoise, at * 0.045 + 0.2).b;
    pale *= 0.88 + 0.24 * worn;
    vec3 joint = mix(vec3(0.27, 0.215, 0.15), meadowColor(at) * 0.5, 0.75 * smoothstep(0.56, 0.72, texture2D(uNoise, at * 0.09).r)) * (0.6 + blade.g * 0.8);
    color = mix(joint, pale, stone.x);
    shadeMap *= mix(0.62, 1.0 - stone.y * 0.22, stone.x);
    rough = mix(0.98, 0.74 - worn * 0.16, stone.x);
    lean = tilt * stone.y * 0.62 * stone.x;
    covered = stone.x;
    reliefAt = at / 1.25 + stone.z * 3.0;
    reliefLayer = ${layers.indexOf('stone')}.0;
    reliefSize = 0.55;
  }
  // 雪：野原には厚く、道と広場は、踏まれてまだらに。
  float drift = texture2D(uNoise, at * 0.05).r * 0.6 + texture2D(uNoise, at * 0.31).g * 0.4;
  float trodden = max(path * 0.85, step(reach, ${(PLAZA_RADIUS + 0.35).toFixed(2)}));
  float snow = uSnow * mix(1.0, smoothstep(0.5, 0.62, drift + (1.0 - covered) * 0.12 + smoothstep(9.0, 12.5, reach) * 0.07), trodden) * smoothstep(0.25, 0.7, shadeMap);
  snow *= 0.93 + 0.07 * blade.g;
  color = mix(color, vec3(0.83, 0.885, 0.97), snow);
  rough = mix(rough, 0.72, snow);
  lean *= 1.0 - snow * 0.7;
`;

/** 絵にする広さは、道や石畳のある所（±span m）。1点は 5cm ほど。 */
const SHEET = 1536;

function paintUniforms(air: Atmosphere, assets: WorldAssets): Record<string, THREE.IUniform> {
  return {
    ...meadowUniforms(air),
    uMask: { value: assets.mask },
    uColors: { value: assets.colors },
    uNormals: { value: assets.normals },
  };
}

/** 地面の色（平方根にして、暗い所の段差を防ぐ）と陰りを、1枚の絵にする。 */
function bakedGround(
  gl: THREE.WebGLRenderer,
  air: Atmosphere,
  assets: WorldAssets,
): THREE.WebGLRenderTarget {
  const paint = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { ...look, ...paintUniforms(air, assets) },
    vertexShader: /* glsl */ `
      uniform float uSpan;
      varying vec3 vWorld;
      void main() {
        vWorld = vec3(position.x * uSpan, 0.0, position.y * uSpan);
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      ${lookGlsl}
      ${paintHead(false)}
      void main() {
        ${paintColor}
        gl_FragColor = vec4(sqrt(clamp(color, 0.0, 1.0)), shadeMap);
      }
    `,
  });
  return bakeTexture(gl, paint, SHEET, SHEET, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
}

/**
 * 地面。草・道の砂利・丸く敷いた石畳を、1枚の上に描き分ける。
 * 石畳は計算で描くので、どれだけ近づいてもぼやけない（軽い画質では、一度だけ描いた絵を貼る）。
 */
export function Ground({ air, assets }: { air: Atmosphere; assets: WorldAssets | null }) {
  const light = !assets?.normals;
  const geometry = useMemo(() => (light ? terrain(26, 72) : terrain(56, 160)), [light]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const gl = useThree((three) => three.gl);
  const sheet = useMemo(
    () => (assets && light ? bakedGround(gl, air, assets) : null),
    [gl, air, assets, light],
  );
  useEffect(() => () => sheet?.dispose(), [sheet]);
  const material = useMemo(() => {
    if (!assets) return new THREE.MeshLambertMaterial({ color: air.grass[0] });
    // 画面のいちばん広い所を占めるので、空の映りこみは計算しない。石のつやは、下で日の光だけを足す。
    const ground = new THREE.MeshLambertMaterial();
    if (sheet) {
      ground.onBeforeCompile = (shader) =>
        patch(shader, {
          uniforms: { ...meadowUniforms(air), uSheet: { value: sheet.texture } },
          head: `
uniform sampler2D uSheet;
${meadowGlsl}`,
          color: `
  vec4 sheet = texture2D(uSheet, vWorld.xz / (2.0 * uSpan) + 0.5);
  vec3 color = sheet.rgb * sheet.rgb;
  float shadeMap = sheet.a;
  float outside = smoothstep(uSpan - 3.0, uSpan - 0.5, max(abs(vWorld.x), abs(vWorld.z)));
  if (outside > 0.0) {
    vec3 field = mix(meadowColor(vWorld.xz) * 0.9, vec3(0.83, 0.885, 0.97), uSnow * 0.96);
    color = mix(color, field, outside);
    shadeMap = mix(shadeMap, 1.0, outside);
  }
  diffuseColor.rgb = color;`,
          occlusion: 'shadeMap',
        });
      ground.customProgramCacheKey = () => 'plaza-ground-sheet';
      return ground;
    }
    ground.onBeforeCompile = (shader) =>
      patch(shader, {
        uniforms: paintUniforms(air, assets),
        head: paintHead(true),
        color: `${paintColor}
  diffuseColor.rgb = color;`,
        normal: `
  vec2 relief = (texture(uNormals, vec3(reliefAt, reliefLayer)).xy * 2.0 - 1.0) * reliefSize * (1.0 - snow * 0.75);
  relief *= 1.0 - smoothstep(25.0, 60.0, length(vViewPosition));
  vec3 up = inverseTransformDirection(normal, viewMatrix);
  up = normalize(up + vec3(lean.x + relief.x, 0.0, lean.y - relief.y));
  normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);`,
        occlusion: 'shadeMap',
        finish: `
#if NUM_DIR_LIGHTS > 0
  // 石畳のつや
  vec3 halfway = normalize(directionalLights[0].direction + normalize(vViewPosition));
  float gloss = pow(max(dot(normal, halfway), 0.0), 26.0) * (1.0 - rough) * 1.6;
  outgoingLight += gloss * reflectedLight.directDiffuse;
#endif
  // 雪のきらめき
  if (uSnow > 0.0) {
    float grain = hash2(floor(at * 34.0));
    float spark = step(0.9965, grain) * pow(max(0.0, sin(grain * 900.0 + dot(normalize(vViewPosition), vec3(41.0, 23.0, 37.0)))), 8.0);
    outgoingLight += spark * snow * 1.6 * (1.0 - smoothstep(12.0, 28.0, length(vViewPosition))) * reflectedLight.directDiffuse;
  }`,
      });
    ground.customProgramCacheKey = () => 'plaza-ground';
    return ground;
  }, [air, assets, sheet]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} name="ground" receiveShadow />;
}
