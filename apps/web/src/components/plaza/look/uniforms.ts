import * as THREE from 'three';

/** 何も写っていない絵（ひろばの外で使われる材質が、灯りの地図を読んでも暗いように）。 */
function blank(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array([0, 128, 128, 0]), 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}
export const noLight = blank();

/**
 * ひろばの材質が、みんなで見る値。空と光（look/Light.tsx）が書きこみ、ひろばを出たら元に戻す。
 * アバターの材質は、花壇やゲームの部屋でも使うので、初めの値では、ただの柔らかい材質になる。
 */
export const look = {
  uTime: { value: 0 },
  uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
  uHaze: { value: new THREE.Color('#ffffff') },
  uHazeSun: { value: new THREE.Color('#ffffff') },
  uHazeDensity: { value: 0 },
  uLightMap: { value: noLight as THREE.Texture },
  uSpan: { value: 42 },
  /** 反射のいらない材質（草・葉・地面）に当てる、空からの光と、地面の照り返し。 */
  uAmbientSky: { value: new THREE.Color(0) },
  uAmbientGround: { value: new THREE.Color(0) },
  uLamp: { value: 0 },
  uWindow: { value: 0 },
  uSnow: { value: 0 },
  uShadowTint: { value: new THREE.Color('#808080') },
  uLightTint: { value: new THREE.Color('#ffffff') },
  uGrade: { value: new THREE.Vector2(1, 1) },
  /** 雲やむらに使う、つなぎ目のない乱れの絵。 */
  uNoise: { value: noLight as THREE.Texture },
};

export const lookGlsl = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uHaze;
uniform vec3 uHazeSun;
uniform float uHazeDensity;
uniform sampler2D uLightMap;
uniform float uSpan;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uLamp;
uniform float uWindow;
uniform float uSnow;
uniform vec3 uShadowTint;
uniform vec3 uLightTint;
uniform vec2 uGrade;
uniform sampler2D uNoise;

/** 街灯・ランタン・窓・坑道の炎が、その場所に届ける光。灯りがいくつあっても、絵を1回読むだけ。 */
vec3 lampLight(vec3 world, vec3 normal) {
  vec4 lit = texture2D(uLightMap, world.xz / (2.0 * uSpan) + 0.5);
  vec2 toward = lit.gb * 2.0 - 1.0;
  float facing = 0.5 + 0.5 * dot(normal, normalize(vec3(toward.x * 1.6, 0.75, toward.y * 1.6)));
  float height = exp(-max(0.0, world.y - 2.7) * 0.6);
  float flicker = 0.9 + 0.1 * sin(uTime * 7.3) * sin(uTime * 13.1 + 1.0);
  vec3 light = vec3(1.0, 0.62, 0.27) * lit.r * lit.r * 2.5 * uLamp
    + vec3(1.0, 0.27, 0.06) * lit.a * lit.a * 2.5 * flicker * (0.35 + 0.65 * min(uLamp, 1.0));
  return light * facing * height;
}

/** 影は青く、明るい所は温かく。あざやかさと、めりはりも、ここでそろえる。 */
vec3 gradeColor(vec3 color) {
  float level = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 cool = uShadowTint * 2.0;
  color *= mix(mix(vec3(1.0), cool / max(0.001, dot(cool, vec3(0.2126, 0.7152, 0.0722))), 0.13), vec3(1.0), smoothstep(0.0, 0.32, level));
  color *= mix(vec3(1.0), uLightTint, smoothstep(0.18, 0.9, level) * 0.7);
  color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uGrade.x);
  return 0.2 * pow(max(color, 0.0) / 0.2, vec3(uGrade.y));
}

/** 遠くほど、空の色にとける。太陽の方は、日の色にかすむ。低い所ほど、もやが濃い。 */
vec3 applyHaze(vec3 color, vec3 world, vec3 eye) {
  vec3 ray = world - eye;
  float distance = length(ray);
  float low = exp(-max(0.0, world.y) * 0.035);
  float amount = 1.0 - exp(-pow(distance * uHazeDensity * low, 1.35));
  float sun = pow(max(dot(ray / max(distance, 0.001), uSunDirection), 0.0), 6.0);
  return mix(color, mix(uHaze, uHazeSun, sun * 0.75), amount);
}
`;
