import { portals } from '@family-tree/plaza';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Atmosphere } from '../look/atmosphere';
import { skyGlsl, skyUniforms } from '../look/sky';
import { look, lookGlsl } from '../look/uniforms';

const lookUniforms = {
  uHaze: look.uHaze,
  uHazeSun: look.uHazeSun,
  uHazeDensity: look.uHazeDensity,
  uLightMap: look.uLightMap,
  uSpan: look.uSpan,
  uLamp: look.uLamp,
  uWindow: look.uWindow,
  uSnow: look.uSnow,
  uShadowTint: look.uShadowTint,
  uLightTint: look.uLightTint,
  uGrade: look.uGrade,
  uNoise: look.uNoise,
};

/**
 * 水面。空を映し、浅い所は底の石がすけて、光の網がゆれる。
 * ripple は、輪が広がる中心からの強さ（噴水の池は、落ちる水のまわりから輪が立つ）。
 */
function waterMaterial(
  air: Atmosphere,
  options: { radius: number; fall: number; deep: string; shallow: string },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      ...skyUniforms(air),
      ...lookUniforms,
      uSunLight: { value: new THREE.Color(air.sunColor).multiplyScalar(air.sunIntensity) },
      uDeep: { value: new THREE.Color(options.deep) },
      uShallow: { value: new THREE.Color(options.shallow) },
      uAmbient: {
        value: new THREE.Color(air.middle)
          .lerp(new THREE.Color(air.horizon), 0.5)
          .multiplyScalar(air.ambient),
      },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      ${lookGlsl}
      ${skyGlsl}
      uniform vec3 uSunLight;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uAmbient;
      varying vec3 vWorld;
      varying vec2 vLocal;

      /** 波の高さ。さざ波と、水の落ちる所から広がる輪。 */
      float wave(vec2 p) {
        float r = length(p);
        float small = texture2D(uNoise, p * 0.17 + vec2(uTime * 0.021, uTime * 0.013)).r
          + texture2D(uNoise, p * 0.29 - vec2(uTime * 0.026, -uTime * 0.018)).b;
        float fall = ${options.fall.toFixed(2)};
        float rings = fall > 0.0 ? sin((r - fall) * 17.0 - uTime * 6.0) * exp(-abs(r - fall) * 1.9) * 0.16 : 0.0;
        return small * 0.42 + rings;
      }
      /** 底にゆれる、光の網。 */
      float net(vec2 p) {
        float a = texture2D(uNoise, p * 0.23 + vec2(uTime * 0.017, uTime * 0.011)).r;
        float b = texture2D(uNoise, p * 0.23 + vec2(-uTime * 0.013, uTime * 0.016) + 0.37).r;
        // 負の数のべき乗は、GPU によっては「数でない値」になり、黒い点になる。
        return pow(max(0.0, 1.0 - abs(a - b) * 5.0), 6.0);
      }
      void main() {
        float r = length(vLocal) / ${options.radius.toFixed(2)};
        float e = 0.045;
        float h = wave(vLocal);
        vec2 slope = vec2(wave(vLocal + vec2(e, 0.0)) - h, wave(vLocal + vec2(0.0, e)) - h) / e;
        vec3 normal = normalize(vec3(-slope.x * 0.34, 1.0, slope.y * 0.34));
        vec3 eye = normalize(cameraPosition - vWorld);
        float facing = clamp(dot(normal, eye), 0.0, 1.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
        vec3 back = reflect(-eye, normal);
        back.y = abs(back.y);
        vec3 mirror = clearSky(back, uSunDirection);
        vec3 half_ = normalize(uSunDirection + eye);
        mirror += uSunLight * pow(max(dot(normal, half_), 0.0), 420.0) * 7.0;
        // 底：まんなかほど深い色。
        vec2 bent = vLocal - slope * 0.06;
        vec3 light = uSunLight * max(uSunDirection.y, 0.0) * 0.32 + uAmbient * 0.85 + lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * 1.4;
        vec3 floor_ = mix(uDeep, uShallow, smoothstep(0.45, 1.0, r) * 0.7 + 0.16);
        vec3 color = floor_ * light * (0.86 + net(bent) * 0.85);
        color = mix(color, mirror, fresnel);
        // 街灯の映りこみ
        color += lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * smoothstep(0.55, 0.95, h) * 0.55;
        // 池の中の灯り：夜は、水の底から、あたたかい光がゆらめく。
        color += vec3(1.0, 0.66, 0.32) * uLamp * (0.1 + net(bent) * 0.3) * ${options.fall > 0 ? 'smoothstep(1.05, 0.35, r)' : '0.35'} * 0.55;
        // 泡：水の落ちる所と、岸ぎわ
        float froth = texture2D(uNoise, vLocal * 0.9 + uTime * 0.05).g;
        float foam = ${options.fall > 0 ? `smoothstep(0.24, 0.0, abs(length(vLocal) - ${options.fall.toFixed(2)})) * 0.8` : '0.0'};
        foam += smoothstep(0.965, 1.0, r) * 0.3;
        foam *= smoothstep(0.38, 0.66, froth);
        color = mix(color, vec3(0.92, 0.97, 1.0) * light, clamp(foam, 0.0, 0.85));
        gl_FragColor = vec4(applyHaze(gradeColor(color), vWorld, cameraPosition), 0.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 水盤のふちから、うすく落ちる水の幕。 */
function curtain(
  top: number,
  topRadius: number,
  bottom: number,
  bottomRadius: number,
): THREE.BufferGeometry {
  const points = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    // 横へは一定の速さ、下へは速くなりながら落ちる。
    return new THREE.Vector2(
      topRadius + (bottomRadius - topRadius) * t,
      top - (top - bottom) * t * t,
    );
  });
  return new THREE.LatheGeometry(points, 64);
}

function curtainMaterial(air: Atmosphere, streaks: number): THREE.ShaderMaterial {
  const light = new THREE.Color(air.middle)
    .multiplyScalar(air.ambient * 0.8)
    .add(new THREE.Color(air.sunColor).multiplyScalar(air.sunIntensity * 0.14));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...lookUniforms,
      uTime: look.uTime,
      uSunDirection: look.uSunDirection,
      uLight: { value: light },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${lookGlsl}
      uniform vec3 uLight;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float fall = sqrt(vUv.y);
        float thread = texture2D(uNoise, vec2(vUv.x * ${streaks.toFixed(1)}, fall * 0.35 - uTime * 0.42)).g;
        float gather = texture2D(uNoise, vec2(vUv.x * ${(streaks / 3).toFixed(1)}, 0.2)).g;
        float alpha = smoothstep(0.43, 0.74, thread * 0.55 + gather * 0.45 - vUv.y * 0.07);
        alpha *= smoothstep(0.0, 0.06, vUv.y) * 0.62;
        vec3 color = (uLight + lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * 0.6) * (0.75 + thread * 0.7);
        gl_FragColor = vec4(applyHaze(gradeColor(color), vWorld, cameraPosition), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 噴き上がる水と、しぶき。 */
function dropsMaterial(air: Atmosphere): THREE.ShaderMaterial {
  const light = new THREE.Color(air.middle)
    .lerp(new THREE.Color('#ffffff'), 0.55)
    .multiplyScalar(0.3 + air.ambient * 0.5 + air.sunIntensity * 0.09);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: look.uTime, uColor: { value: light } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      varying float vFade;
      void main() {
        float life = fract(uTime * 0.62 * (0.85 + aSeed.z * 0.3) + aSeed.y);
        vec3 p;
        if (aSeed.w < 0.62) {
          // てっぺんから噴き上がり、上の水盤へ落ちる。
          float out_ = 0.12 + aSeed.z * 0.36;
          p = vec3(cos(aSeed.x) * out_ * life, 2.98 + life * (1.5 + aSeed.z * 0.7) - life * life * (1.86 + aSeed.z * 0.7), sin(aSeed.x) * out_ * life);
        } else {
          // 池に落ちた所の、はね返り。
          float out_ = 1.62 + (aSeed.z - 0.5) * 0.34;
          float hop = life * (1.0 - life) * 4.0;
          p = vec3(cos(aSeed.x) * (out_ + life * 0.12), 0.46 + hop * (0.06 + aSeed.z * 0.16), sin(aSeed.x) * (out_ + life * 0.12));
        }
        vFade = 1.0 - life * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.6 + aSeed.z * 3.4) * (16.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float ring = 0.45 + 0.55 * smoothstep(0.2, 0.9, d);
        gl_FragColor = vec4(uColor * (0.8 + (1.0 - d) * 0.8), (1.0 - d * d) * ring * vFade * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 噴水の水と、潜水艇のドックの水。石の形は、建物と一緒に描く。 */
export function Water({ air, drops }: { air: Atmosphere; drops: number }) {
  const dock = portals.find((portal) => portal.id === 'subdive');
  const assets = useMemo(() => {
    const spray = new THREE.BufferGeometry();
    const seeds = new Float32Array(drops * 4);
    for (let i = 0; i < drops; i++) {
      seeds[i * 4] = ((i * 0.618) % 1) * Math.PI * 2;
      seeds[i * 4 + 1] = (i * 0.7548) % 1;
      seeds[i * 4 + 2] = (i * 0.5698) % 1;
      seeds[i * 4 + 3] = (i * 0.2361) % 1;
    }
    spray.setAttribute('position', new THREE.BufferAttribute(new Float32Array(drops * 3), 3));
    spray.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    const stone = { deep: '#2d6f7d', shallow: '#9dbfb2' };
    return {
      pool: waterMaterial(air, { radius: 2.72, fall: 1.62, ...stone }),
      bowl: waterMaterial(air, { radius: 1.2, fall: 0.6, ...stone }),
      cup: waterMaterial(air, { radius: 0.5, fall: 0.2, ...stone }),
      dock: waterMaterial(air, { radius: 1.5, fall: 0, deep: '#1c5f6e', shallow: '#4b9a97' }),
      large: curtainMaterial(air, 9),
      small: curtainMaterial(air, 5),
      spray,
      sprayMaterial: dropsMaterial(air),
      poolShape: new THREE.CircleGeometry(2.74, 64),
      bowlShape: new THREE.RingGeometry(0.12, 1.22, 48),
      cupShape: new THREE.RingGeometry(0.06, 0.5, 32),
      dockShape: new THREE.CircleGeometry(1.5, 40),
      largeShape: curtain(2.0, 1.33, 0.46, 1.62),
      smallShape: curtain(2.66, 0.545, 1.96, 0.62),
    };
  }, [air, drops]);
  useEffect(
    () => () => {
      for (const item of Object.values(assets)) item.dispose();
    },
    [assets],
  );
  const points = useMemo(() => {
    const object = new THREE.Points(assets.spray, assets.sprayMaterial);
    object.frustumCulled = false;
    object.renderOrder = 4;
    return object;
  }, [assets]);
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  return (
    <group>
      <mesh
        geometry={assets.poolShape}
        material={assets.pool}
        rotation={flat}
        position={[0, 0.44, 0]}
        renderOrder={2}
      />
      <mesh
        geometry={assets.bowlShape}
        material={assets.bowl}
        rotation={flat}
        position={[0, 1.965, 0]}
        renderOrder={2}
      />
      <mesh
        geometry={assets.cupShape}
        material={assets.cup}
        rotation={flat}
        position={[0, 2.645, 0]}
        renderOrder={2}
      />
      <mesh geometry={assets.largeShape} material={assets.large} renderOrder={3} />
      <mesh geometry={assets.smallShape} material={assets.small} renderOrder={3} />
      <primitive object={points} />
      {dock && (
        <mesh
          geometry={assets.dockShape}
          material={assets.dock}
          rotation={flat}
          position={[
            dock.body.x - Math.sin(dock.rotation) * 0.3,
            0.14,
            dock.body.z - Math.cos(dock.rotation) * 0.3,
          ]}
          renderOrder={2}
        />
      )}
    </group>
  );
}
