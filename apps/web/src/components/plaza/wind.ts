import * as THREE from 'three';

export const MAX_PUSHERS = 8;

/**
 * 風と、歩く人に押されてしなる草花。すべての草花で同じ値を共有する。
 * pushers は [x, 届く半径, z]（半径が0なら使わない）。
 */
export const windUniforms = {
  uTime: { value: 0 },
  uStrength: { value: 1 },
  uPushers: {
    value: Array.from({ length: MAX_PUSHERS }, () => new THREE.Vector3(0, 0, 0)),
  },
};

/**
 * 草花の材質に風を足す。根元（高さ0）は動かず、先ほど大きく揺れる。
 * `height` はその草花の背丈（先がどれだけ揺れるかの基準）。
 */
export function withWind<T extends THREE.Material>(material: T, height: number, sway = 0.12): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uStrength = windUniforms.uStrength;
    shader.uniforms.uPushers = windUniforms.uPushers;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uStrength;
uniform vec3 uPushers[${MAX_PUSHERS}];`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 worldPosition4 = modelMatrix * mvPosition;
#ifdef USE_INSTANCING
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
float tip = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.4);
float bend = tip * tip;
float gust = sin(uTime * 1.25 + root.x * 0.19 + root.z * 0.13) * 0.55
  + sin(uTime * 2.9 + root.x * 0.61 - root.z * 0.37) * 0.22 + 0.3;
vec2 offset = vec2(0.85, 0.5) * gust * uStrength * ${sway.toFixed(3)};
for (int i = 0; i < ${MAX_PUSHERS}; i++) {
  float reach = uPushers[i].y;
  if (reach > 0.0) {
    vec2 away = root.xz - uPushers[i].xz;
    float dist = length(away);
    if (dist < reach) {
      offset += normalize(away + vec2(0.0001)) * (1.0 - dist / reach) * ${(height * 1.1).toFixed(3)};
    }
  }
}
worldPosition4.xz += offset * bend;
worldPosition4.y -= dot(offset, offset) * bend * 0.45;
mvPosition = viewMatrix * worldPosition4;
gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  // 同じ種類の草花は同じシェーダーを使い回す。
  material.customProgramCacheKey = () => `wind-${height}-${sway}`;
  return material;
}
