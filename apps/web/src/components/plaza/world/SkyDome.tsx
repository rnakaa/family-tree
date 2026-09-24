import { useMemo } from 'react';
import * as THREE from 'three';
import type { PlazaPalette } from '../palette';

/** 上は青く、地平線はやわらかい桃色に溶ける空。太陽（夜は月）のまわりがぼんやり光る。 */
export function SkyDome({ palette }: { palette: PlazaPalette }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color(palette.skyTop) },
          uHorizon: { value: new THREE.Color(palette.skyHorizon) },
          uSun: { value: new THREE.Color(palette.sun) },
          uSunDir: { value: new THREE.Vector3(0.35, 0.42, -0.84).normalize() },
          uNight: { value: palette.night ? 1 : 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          uniform vec3 uSun;
          uniform vec3 uSunDir;
          uniform float uNight;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 color = mix(uHorizon, uTop, pow(smoothstep(-0.05, 0.75, h), 0.8));
            float sun = max(dot(normalize(vDir), uSunDir), 0.0);
            color += uSun * (pow(sun, 380.0) * 1.2 + pow(sun, 12.0) * 0.28);
            if (uNight > 0.5) {
              vec3 cell = floor(vDir * 260.0);
              float star = step(0.9965, hash(cell)) * smoothstep(0.05, 0.4, h);
              color += vec3(star) * 0.9;
            }
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    [palette],
  );
  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[480, 32, 16]} />
    </mesh>
  );
}
