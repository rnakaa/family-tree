import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { type PlazaPalette, toon } from '../palette';

const DROPS = 220;

function lathe(points: [number, number][]): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    48,
  );
}

/** 真ん中の噴水。水面に輪が広がり、しぶきが弧を描いて落ちる。 */
export function Fountain({ palette }: { palette: PlazaPalette }) {
  const stone = useMemo(() => toon(palette.stone[2]), [palette]);
  const stoneDark = useMemo(() => toon(palette.stone[0]), [palette]);

  const water = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(palette.water) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - 0.5;
            float r = length(p) * 2.0;
            float rings = sin(r * 26.0 - uTime * 3.2) * 0.5 + 0.5;
            float glint = pow(sin(p.x * 40.0 + uTime * 1.3) * sin(p.y * 37.0 - uTime * 1.1) * 0.5 + 0.5, 12.0);
            vec3 color = mix(uColor * 0.82, vec3(1.0), rings * 0.16 * (1.0 - r) + glint * 0.45);
            color = mix(color, uColor * 1.08, smoothstep(0.75, 1.0, r));
            gl_FragColor = vec4(color, 0.88);
          }
        `,
      }),
    [palette],
  );

  const drops = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const seeds = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) {
      seeds[i * 3] = (i / DROPS) * Math.PI * 2 + Math.random() * 0.2;
      seeds[i * 3 + 1] = Math.random();
      seeds[i * 3 + 2] = 0.75 + Math.random() * 0.5;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#e8f8ff') } },
      vertexShader: /* glsl */ `
        attribute vec3 seed;
        uniform float uTime;
        varying float vFade;
        void main() {
          float life = fract(uTime * 0.55 * seed.z + seed.y);
          float reach = 1.35 * seed.z;
          vec3 p = vec3(cos(seed.x) * reach * life, 2.25 + life * 1.5 - life * life * 2.9, sin(seed.x) * reach * life);
          vFade = 1.0 - life;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (5.0 + seed.z * 3.0) * (18.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(uColor, (1.0 - d * 2.0) * (0.35 + vFade * 0.55));
        }
      `,
    });
    const points = new THREE.Points(geometry, material);
    // 位置はシェーダーで動かすので、見えない判定で消されないようにする。
    points.frustumCulled = false;
    return points;
  }, []);

  useFrame((_, dt) => {
    water.uniforms.uTime!.value += dt;
    (drops.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  });

  return (
    <group>
      {/* 池のふち */}
      <mesh
        material={stone}
        geometry={lathe([
          [2.7, 0],
          [3.1, 0],
          [3.15, 0.55],
          [2.95, 0.62],
          [2.78, 0.55],
          [2.75, 0.2],
        ])}
      />
      <mesh material={water} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.42, 0]}>
        <circleGeometry args={[2.78, 48]} />
      </mesh>
      {/* 柱と上の皿 */}
      <mesh material={stoneDark} position={[0, 1.0, 0]}>
        <cylinderGeometry args={[0.28, 0.38, 1.4, 16]} />
      </mesh>
      <mesh
        material={stone}
        position={[0, 1.55, 0]}
        geometry={lathe([
          [0.2, 0],
          [1.2, 0.25],
          [1.3, 0.4],
          [1.15, 0.42],
          [0.2, 0.2],
        ])}
      />
      <mesh material={water} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.93, 0]}>
        <circleGeometry args={[1.14, 32]} />
      </mesh>
      <mesh material={stoneDark} position={[0, 2.12, 0]}>
        <sphereGeometry args={[0.2, 16, 12]} />
      </mesh>
      <primitive object={drops} />
    </group>
  );
}
