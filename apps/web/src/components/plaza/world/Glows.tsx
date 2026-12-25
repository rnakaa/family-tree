import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { look } from '../look/uniforms';
import type { WorldAssets } from '../look/world';

/**
 * 街灯・ランタン・炎のまわりの、にじんだ光。画面全体をぼかす後処理のかわりに、
 * 灯りの数だけ丸い光を重ねる（遅い端末でも、手間がほとんどかからない）。
 */
export function Glows({ assets, strength }: { assets: WorldAssets; strength: number }) {
  const points = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const glows = assets.glows;
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(glows.flatMap(([x, y, z]) => [x!, y!, z!])), 3),
    );
    geometry.setAttribute(
      'aGlow',
      new THREE.BufferAttribute(new Float32Array(glows.flatMap((g) => [g[3]!, g[4]!])), 2),
    );
    const height = { value: 400 };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: look.uTime, uLamp: look.uLamp, uHeight: height },
      vertexShader: /* glsl */ `
        attribute vec2 aGlow;
        uniform float uTime;
        uniform float uHeight;
        varying vec3 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // 灯りの入れ物に隠れないように、少し手前に。
          mv.xyz *= 1.0 - 0.45 / max(1.0, length(mv.xyz));
          float beat = aGlow.y > 0.5
            ? 0.82 + 0.18 * sin(uTime * 7.3 + position.x) * sin(uTime * 13.1)
            : 0.97 + 0.03 * sin(uTime * 2.1 + position.x * 3.0);
          vColor = mix(vec3(1.0, 0.66, 0.3), vec3(1.0, 0.36, 0.1), aGlow.y) * beat * min(1.0, 0.45 + aGlow.x * 0.4);
          // カメラのすぐ前の灯りは、透ける街灯といっしょに消す。
          vColor *= smoothstep(2.6, 4.4, length(mv.xyz));
          gl_Position = projectionMatrix * mv;
          float reach = 1.35 + 0.75 * aGlow.x;
          gl_PointSize = min(420.0, reach * projectionMatrix[1][1] * uHeight / -mv.z);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLamp;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float halo = pow(1.0 - d, 2.6) * 0.5 + pow(1.0 - d, 9.0) * 0.7;
          gl_FragColor = vec4(vColor * halo * min(uLamp, 2.0) * 0.5, 1.0);
        }
      `,
    });
    const object = new THREE.Points(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = 5;
    object.onBeforeRender = (renderer) => {
      height.value = renderer.domElement.height / 2;
    };
    return object;
  }, [assets]);
  useEffect(
    () => () => {
      points.geometry.dispose();
      (points.material as THREE.Material).dispose();
    },
    [points],
  );
  // 昼は見えないので、描かない。
  return strength > 0.1 ? <primitive object={points} /> : null;
}
