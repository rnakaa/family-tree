import * as THREE from 'three';

/**
 * 花と草の塗り（#45）。色・風・しおれ・花の開き具合は、1本ずつの値（instanced attribute）から
 * GPU が決めるので、何百本あっても、毎フレーム計算し直すものがほとんどない。
 *
 * 1本ずつの値：iBase / iTip / iCenter（花びらの根もと・先・芯の色）、
 * iState（x=揺れのずれ、y=しおれ 0〜1、z=開き具合 0〜1、w=夜の光 0〜1）。
 */
export interface FloraUniforms {
  uTime: { value: number };
  /** 風の強さ。 */
  uWind: { value: number };
  /** 花びらが光をとおす明るさ。 */
  uGlow: { value: number };
}

export function floraUniforms(): FloraUniforms {
  return { uTime: { value: 0 }, uWind: { value: 1 }, uGlow: { value: 0.2 } };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec3 aClosed;
attribute vec2 aPaint;
attribute vec3 iBase;
attribute vec3 iTip;
attribute vec3 iCenter;
attribute vec4 iState;
uniform float uTime;
uniform float uWind;
varying vec3 vFlora;
varying vec2 vPetal;
vec3 floraBend(vec3 p) {
  // しおれると、上へいくほど前へ折れ曲がる。
  float angle = iState.y * smoothstep(0.02, 0.75, p.y) * 1.9;
  float c = cos(angle);
  float s = sin(angle);
  p.y *= 1.0 - iState.y * 0.12;
  p = vec3(p.x, p.y * c - p.z * s * 0.6, p.z * c + p.y * s * 0.55);
  // 風：庭を渡る大きな波と、1本ずつの小さな揺れ。
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float gust = sin(uTime * 0.9 - root.x * 0.55 + root.z * 0.3) * 0.5 + 0.5;
  float flutter = sin(uTime * 2.6 + iState.x) * 0.35 + sin(uTime * 4.7 + iState.x * 2.3) * 0.12;
  float push = (gust * gust * 0.75 + flutter * 0.45) * uWind * (1.0 - iState.y * 0.6);
  vec3 wind = vec3(push, 0.0, push * 0.35 * sin(iState.x));
  mat3 basis = mat3(instanceMatrix);
  float scale = max(dot(basis[1], basis[1]), 1e-5);
  float h = max(p.y, 0.0);
  p += (transpose(basis) * wind) / scale * h * h * 0.12;
  return p;
}
`;

const VERTEX_COLOR = /* glsl */ `
  vec3 floraPetal = mix(iBase, iTip, smoothstep(0.0, 1.0, aPaint.y)) * color;
  vec3 floraCenter = iCenter * color;
  vFlora = aPaint.x < 0.5 ? color : (aPaint.x < 1.5 ? floraPetal : floraCenter);
  // しおれた花は、色あせる。
  vFlora = mix(vFlora, vec3(dot(vFlora, vec3(0.35, 0.5, 0.15))) * vec3(1.0, 0.88, 0.62), iState.y * 0.55);
  vPetal = vec2(aPaint.x > 0.5 ? 1.0 : 0.35, iState.w);
`;

export function floraMaterial(uniforms: FloraUniforms): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 color;\n${VERTEX_HEAD}`)
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = floraBend(mix(aClosed, position, iState.z));\n${VERTEX_COLOR}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vFlora;\nvarying vec2 vPetal;\nuniform float uGlow;',
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vFlora;')
      .replace(
        '#include <emissivemap_fragment>',
        // 花びらは薄いので、裏からの光もとおす。夜に光る花は、もっと明るく。
        'totalEmissiveRadiance += vFlora * (uGlow * vPetal.x + vPetal.y * 0.75);',
      );
  };
  material.customProgramCacheKey = () => 'flora-2';
  return material;
}
