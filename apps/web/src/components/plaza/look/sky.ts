import * as THREE from 'three';
import type { Atmosphere } from './atmosphere';
import { bakeTexture } from './bake';
import { noiseTexture } from './noise';
import { look } from './uniforms';

/** 空の色を決める値。空そのものと、水に映る空が、同じ値を使う。 */
export function skyUniforms(air: Atmosphere): Record<string, THREE.IUniform> {
  const color = (value: string) => ({ value: new THREE.Color(value) });
  return {
    uZenith: color(air.zenith),
    uMiddle: color(air.middle),
    uHorizon: color(air.horizon),
    uHalo: color(air.halo),
    uHaloStrength: { value: air.haloStrength },
    uCloudLight: color(air.cloudLight),
    uCloudShade: color(air.cloudShade),
    uCloudCover: { value: air.cloudCover },
    uRidge: color(air.ridge),
    uStars: { value: air.stars },
    uBounce: color(air.bounce),
    uNight: { value: air.mood === 'night' ? 1 : 0 },
    uSky: { value: noiseTexture() },
    uSunDirection: look.uSunDirection,
    uTime: look.uTime,
  };
}

export const skyGlsl = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uMiddle;
uniform vec3 uHorizon;
uniform vec3 uHalo;
uniform float uHaloStrength;

/** 雲のない空。 */
vec3 clearSky(vec3 dir, vec3 sun) {
  float h = max(dir.y, 0.0);
  vec3 color = mix(uHorizon, uMiddle, smoothstep(0.0, 0.26, h));
  color = mix(color, uZenith, smoothstep(0.16, 0.85, h));
  float near = max(dot(dir, sun), 0.0);
  color += uHalo * uHaloStrength * (pow(near, 5.0) * 0.22 + pow(near, 48.0) * 0.4) * (1.0 - h * 0.35);
  return color;
}
`;

const domeVertex = /* glsl */ `
  varying vec3 vDir;
  varying vec2 vUv;
  void main() {
    vDir = position;
    vUv = uv;
    vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

/** 球に貼る絵の、1点ごとの向き（three.js の SphereGeometry の貼り方に合わせる）。 */
const sheetVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const sheetDirection = /* glsl */ `
  float turn = vUv.x * 6.2831853;
  float fall = (1.0 - vUv.y) * 3.14159265;
  vec3 dir = vec3(-cos(turn) * sin(fall), cos(fall), sin(turn) * sin(fall));`;

/** 空を一度だけ描いた絵と、それを貼る材質（軽い画質）。 */
export function bakedSky(
  gl: THREE.WebGLRenderer,
  air: Atmosphere,
): { material: THREE.Material; dispose: () => void } {
  const target = bakeTexture(gl, skyMaterial(air, 'sheet'), 1536, 768, {
    type: THREE.HalfFloatType,
    wrapS: THREE.RepeatWrapping,
  });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uSheet: { value: target.texture } },
    vertexShader: domeVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSheet;
      varying vec2 vUv;
      void main() {
        gl_FragColor = vec4(texture2D(uSheet, vUv).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return {
    material,
    dispose: () => {
      material.dispose();
      target.dispose();
    },
  };
}

/**
 * 空：グラデーション、日（月）、流れる雲、星、遠くの山なみ。
 * light は、まわりからの光を作るための控えめな空。sheet は、球に貼る1枚の絵。
 */
export function skyMaterial(
  air: Atmosphere,
  use: 'dome' | 'light' | 'sheet' = 'dome',
): THREE.ShaderMaterial {
  const bake = use === 'light';
  return new THREE.ShaderMaterial({
    side: use === 'sheet' ? THREE.FrontSide : THREE.BackSide,
    depthWrite: false,
    depthTest: use === 'dome',
    fog: false,
    uniforms: skyUniforms(air),
    vertexShader: use === 'sheet' ? sheetVertex : domeVertex,
    fragmentShader: /* glsl */ `
      ${skyGlsl}
      uniform vec3 uCloudLight;
      uniform vec3 uCloudShade;
      uniform float uCloudCover;
      uniform vec3 uRidge;
      uniform float uStars;
      uniform vec3 uBounce;
      uniform float uNight;
      uniform sampler2D uSky;
      uniform vec3 uSunDirection;
      uniform float uTime;
      varying vec3 vDir;
      varying vec2 vUv;

      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

      float cloudAt(vec2 at) {
        float shape = texture2D(uSky, at).r * 0.66 + texture2D(uSky, at * 2.7 + 0.31).b * 0.34;
        return smoothstep(0.66 - uCloudCover * 0.34, 0.9 - uCloudCover * 0.3, shape);
      }

      void main() {
        ${use === 'sheet' ? sheetDirection : 'vec3 dir = normalize(vDir);'}
        vec3 color = clearSky(dir, uSunDirection);
        float near = max(dot(dir, uSunDirection), 0.0);
        ${
          bake
            ? 'color = mix(color, mix(uCloudShade, uCloudLight, 0.6), uCloudCover * 0.35 * smoothstep(0.02, 0.3, dir.y));'
            : `
        // 星（明るさも、またたきも、まちまち）。
        if (uStars > 0.0 && dir.y > 0.0) {
          vec3 grid = dir * 190.0;
          vec3 cell = floor(grid);
          float pick = hash(cell);
          float spot = 1.0 - smoothstep(0.08, 0.5, length(fract(grid) - 0.5));
          float twinkle = 0.7 + 0.3 * sin(uTime * (1.0 + pick * 3.0) + pick * 90.0);
          color += vec3(0.85, 0.9, 1.0) * step(0.988, pick) * spot * twinkle * (0.4 + 1.6 * hash(cell + 7.0)) * uStars * smoothstep(0.03, 0.35, dir.y);
          // 天の川
          float band = exp(-pow(dot(dir, normalize(vec3(0.55, 0.32, 0.77))) * 3.6, 2.0));
          color += vec3(0.32, 0.38, 0.62) * band * texture2D(uSky, dir.xz * 0.9).r * 0.16 * uStars;
        }
        // 日と月
        float disc = smoothstep(0.99925, 0.9995, near);
        float moon = smoothstep(0.9989, 0.99915, near);
        if (uNight > 0.5) {
          vec3 side = normalize(cross(uSunDirection, vec3(0.0, 1.0, 0.0)));
          vec2 face = vec2(dot(dir, side), dir.y - uSunDirection.y) * 26.0;
          float sea = texture2D(uSky, face * 0.22 + 0.4).r;
          color += vec3(1.0, 0.96, 0.86) * moon * (0.72 + 0.6 * smoothstep(0.62, 0.36, sea));
        } else color += uHalo * disc * 14.0;

        // 雲：平らな層を下から見上げる。日の側のふちが明るく、腹が陰る。
        if (dir.y > 0.015) {
          vec2 at = dir.xz / (dir.y + 0.16) * 0.085 + vec2(uTime * 0.0011, uTime * 0.0004);
          float cloud = cloudAt(at);
          vec2 lit = uSunDirection.xz * 0.02;
          float thick = cloud - cloudAt(at + lit) * 0.85;
          vec3 body = mix(uCloudShade, uCloudLight, clamp(0.42 + thick * 1.5 + (1.0 - cloud) * 0.45, 0.0, 1.0));
          body += uHalo * pow(near, 14.0) * (1.0 - cloud * 0.6) * uHaloStrength * 0.6;
          color = mix(color, body, cloud * smoothstep(0.015, 0.16, dir.y) * 0.93);
        }`
        }
        // 遠くの山なみ（3重。奥ほど空にとける）
        float around = atan(dir.x, dir.z) / 6.2831853;
        for (int i = 0; i < 3; i++) {
          float k = float(i);
          float line = 0.135 - k * 0.032 + (texture2D(uSky, vec2(around * (2.0 + k), 0.13 + k * 0.29)).r - 0.5) * (0.17 - k * 0.035)
            + (texture2D(uSky, vec2(around * (9.0 + k * 3.0), 0.6 + k * 0.2)).r - 0.5) * 0.022;
          float inside = smoothstep(0.004, -0.004, dir.y - line);
          vec3 tone = mix(uHorizon, uRidge, 0.38 + k * 0.24);
          tone = mix(tone, uHorizon, smoothstep(line, line - 0.13, dir.y) * 0.6);
          color = mix(color, tone, inside);
        }
        ${bake ? 'color = mix(color, uBounce, smoothstep(0.02, -0.12, dir.y));' : ''}
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
