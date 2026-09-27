import {
  groundHeight,
  type Shell,
  type ShellKind,
  scheduledShells,
  setShells,
} from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Quality } from '../quality';

/**
 * 花火（#28 の花火セット、#40 の大みそかと誕生日の夜）。
 * 火の粉は1つの Points にまとめ、打ち上げたときの位置・速さ・時刻だけを書きこむ。
 * そこからの動き（空気で遅くなり、下へ引かれる）と光の尾は、シェーダーが毎フレーム計算する。
 * 玉は見ている人の前の空に開く（いつ・どんな玉かは、みんな同じ）。
 */

/** 端末ごとの量：粒の入れ物の大きさ・火の粉の数の倍率・光の尾の長さ（粒の数）。 */
const budgets: Record<Quality, { capacity: number; sparks: number; trail: number }> = {
  high: { capacity: 24_000, sparks: 1, trail: 6 },
  medium: { capacity: 10_000, sparks: 0.7, trail: 3 },
  low: { capacity: 4_000, sparks: 0.5, trail: 2 },
};

type Shape = 'sphere' | 'ring' | 'heart' | 'smile' | 'star';

interface KindSpec {
  shape: Shape;
  sparks: number;
  /** 空気で遅くなる強さと、下へ引かれる強さ。 */
  drag: number;
  gravity: number;
  /** 火の粉が光っている秒数。 */
  life: number;
  /** 光の尾の粒の数と、1粒ごとの遅れ（秒）。 */
  trail: number;
  lag: number;
  /** ちかちか光る強さ（0〜1）。 */
  flicker: number;
}

const kinds: Record<ShellKind, KindSpec> = {
  chrysanthemum: {
    shape: 'sphere',
    sparks: 110,
    drag: 1.6,
    gravity: 2.4,
    life: 2.4,
    trail: 6,
    lag: 0.045,
    flicker: 0.15,
  },
  peony: {
    shape: 'sphere',
    sparks: 100,
    drag: 2.2,
    gravity: 1.6,
    life: 1.8,
    trail: 1,
    lag: 0.03,
    flicker: 0.45,
  },
  willow: {
    shape: 'sphere',
    sparks: 70,
    drag: 0.9,
    gravity: 4.5,
    life: 3.8,
    trail: 8,
    lag: 0.09,
    flicker: 0.5,
  },
  ring: {
    shape: 'ring',
    sparks: 64,
    drag: 1.9,
    gravity: 1.4,
    life: 2,
    trail: 3,
    lag: 0.04,
    flicker: 0.2,
  },
  heart: {
    shape: 'heart',
    sparks: 72,
    drag: 2,
    gravity: 1.2,
    life: 2.2,
    trail: 2,
    lag: 0.04,
    flicker: 0.2,
  },
  smile: {
    shape: 'smile',
    sparks: 84,
    drag: 2,
    gravity: 1.2,
    life: 2.4,
    trail: 2,
    lag: 0.04,
    flicker: 0.2,
  },
  star: {
    shape: 'star',
    sparks: 70,
    drag: 2,
    gravity: 1.2,
    life: 2.2,
    trail: 2,
    lag: 0.04,
    flicker: 0.3,
  },
};

/** 打ち上げの光の玉が、開く所まで上がる秒数の目安。 */
const RISE = 1.25;
const ROCKET_DRAG = 1;
const ROCKET_COLOR = new THREE.Color('#ffe2a8');
const WHITE = new THREE.Color('#fff6e6');

/** 平らな形（輪・ハート・笑顔・星）の点。半径1に収まる。 */
function flatPoints(shape: Exclude<Shape, 'sphere'>, count: number): [number, number][] {
  const points: [number, number][] = [];
  switch (shape) {
    case 'ring':
      for (let index = 0; index < count; index++) {
        const angle = (index / count) * Math.PI * 2;
        points.push([Math.cos(angle), Math.sin(angle)]);
      }
      break;
    case 'heart':
      for (let index = 0; index < count; index++) {
        const t = (index / count) * Math.PI * 2;
        const x = 16 * Math.sin(t) ** 3;
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        points.push([x / 17, y / 17 + 0.15]);
      }
      break;
    case 'star': {
      // 10個の角（外と内を交互に）を結ぶ線の上に、同じ間かくで並べる。
      const corners = Array.from({ length: 10 }, (_, index) => {
        const angle = Math.PI / 2 + (index / 10) * Math.PI * 2;
        const radius = index % 2 === 0 ? 1 : 0.45;
        return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
      });
      for (let index = 0; index < count; index++) {
        const along = (index / count) * 10;
        const edge = Math.floor(along);
        const t = along - edge;
        const a = corners[edge]!;
        const b = corners[(edge + 1) % 10]!;
        points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      break;
    }
    case 'smile': {
      // 顔の輪・目・口。
      const face = Math.round(count * 0.55);
      const eyes = Math.max(4, Math.round(count * 0.08));
      const mouth = count - face - eyes * 2;
      for (let index = 0; index < face; index++) {
        const angle = (index / face) * Math.PI * 2;
        points.push([Math.cos(angle), Math.sin(angle)]);
      }
      for (const side of [-0.36, 0.36]) {
        for (let index = 0; index < eyes; index++) {
          const angle = (index / eyes) * Math.PI * 2;
          points.push([side + Math.cos(angle) * 0.08, 0.3 + Math.sin(angle) * 0.1]);
        }
      }
      for (let index = 0; index < mouth; index++) {
        const angle = Math.PI * (1.15 + (index / Math.max(1, mouth - 1)) * 0.7);
        points.push([Math.cos(angle) * 0.55, -0.05 + Math.sin(angle) * 0.5]);
      }
      break;
    }
  }
  return points;
}

const ATTRIBUTES = {
  aOrigin: 3,
  aVelocity: 3,
  /** 生まれた時刻・光っている長さ・尾の遅れ。 */
  aTiming: 3,
  aColor: 3,
  /** 大きさ・空気で遅くなる強さ・下へ引かれる強さ・明るさ。 */
  aShape: 4,
  /** ちかちかの強さ・ばらつき。 */
  aSpark: 2,
} as const;
type AttributeName = keyof typeof ATTRIBUTES;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform float uCalm;
  attribute vec3 aOrigin;
  attribute vec3 aVelocity;
  attribute vec3 aTiming;
  attribute vec3 aColor;
  attribute vec4 aShape;
  attribute vec2 aSpark;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float age = uTime - aTiming.x - aTiming.z;
    float life = aTiming.y;
    if (age < 0.0 || age > life) {
      vAlpha = 0.0;
      vColor = vec3(0.0);
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // 空気で遅くなり（drag）、下へ引かれる（gravity）ときの位置。
    float k = max(aShape.y, 0.05);
    float e = exp(-k * age);
    float g = aShape.z / k;
    vec3 p = aOrigin + (aVelocity + vec3(0.0, g, 0.0)) * (1.0 - e) / k - vec3(0.0, g * age, 0.0);
    float fadeOut = 1.0 - smoothstep(life * 0.55, life, age);
    float fadeIn = uCalm > 0.5 ? smoothstep(0.0, 0.6, age) : 1.0;
    float twinkle = 0.5 + 0.5 * sin(uTime * 38.0 + aSpark.y * 60.0);
    float flicker = 1.0 - aSpark.x * twinkle * smoothstep(life * 0.3, life * 0.7, age);
    vAlpha = aShape.w * fadeOut * fadeIn * flicker;
    // 開いた瞬間は白く、すぐに色がつく。
    vColor = mix(vec3(1.0, 0.97, 0.9), aColor, smoothstep(0.0, 0.18, age));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aShape.x * uScale / max(-mv.z, 0.1), 0.0, 72.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0 || vAlpha <= 0.003) discard;
    float glow = pow(1.0 - d, 1.6);
    float core = smoothstep(0.35, 0.0, d);
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.55), (glow + core * 0.4) * vAlpha);
  }
`;

/** 火の粉の入れ物。古い粒から順に使い回す。 */
class SparkPool {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  private readonly arrays: Record<AttributeName, Float32Array>;
  private readonly attributes: Record<AttributeName, THREE.BufferAttribute>;
  private cursor = 0;
  private dirtyFrom = Number.POSITIVE_INFINITY;
  private dirtyTo = 0;

  constructor(readonly capacity: number) {
    const geometry = new THREE.BufferGeometry();
    // 位置はシェーダーで決めるので、position は使わない（three.js が数を知るためだけに置く）。
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
    const arrays = {} as Record<AttributeName, Float32Array>;
    const attributes = {} as Record<AttributeName, THREE.BufferAttribute>;
    for (const [name, size] of Object.entries(ATTRIBUTES) as [AttributeName, number][]) {
      const array = new Float32Array(capacity * size);
      const attribute = new THREE.BufferAttribute(array, size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      arrays[name] = array;
      attributes[name] = attribute;
    }
    // まだ使っていない粒は、生まれていないことにする（ずっと先の時刻）。
    arrays.aTiming.fill(1e9);
    this.arrays = arrays;
    this.attributes = attributes;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 400 }, uCalm: { value: 0 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** count 個ぶんの場所をとる（入れ物の終わりにはみ出すなら、はじめから）。 */
  take(count: number): number {
    if (count > this.capacity) return -1;
    if (this.cursor + count > this.capacity) this.cursor = 0;
    const start = this.cursor;
    this.cursor += count;
    this.dirtyFrom = Math.min(this.dirtyFrom, start);
    this.dirtyTo = Math.max(this.dirtyTo, start + count);
    return start;
  }

  write(
    index: number,
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    timing: [birth: number, life: number, lag: number],
    color: THREE.Color,
    shape: [size: number, drag: number, gravity: number, alpha: number],
    spark: [flicker: number, seed: number],
  ): void {
    const { aOrigin, aVelocity, aTiming, aColor, aShape, aSpark } = this.arrays;
    aOrigin.set([origin.x, origin.y, origin.z], index * 3);
    aVelocity.set([velocity.x, velocity.y, velocity.z], index * 3);
    aTiming.set(timing, index * 3);
    aColor.set([color.r, color.g, color.b], index * 3);
    aShape.set(shape, index * 4);
    aSpark.set(spark, index * 2);
  }

  /** 書きこんだところだけを、GPU へ送る。 */
  flush(): void {
    if (this.dirtyTo <= this.dirtyFrom) return;
    for (const [name, size] of Object.entries(ATTRIBUTES) as [AttributeName, number][]) {
      const attribute = this.attributes[name];
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(this.dirtyFrom * size, (this.dirtyTo - this.dirtyFrom) * size);
      attribute.needsUpdate = true;
    }
    this.dirtyFrom = Number.POSITIVE_INFINITY;
    this.dirtyTo = 0;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

export interface FireworksProps {
  /** ひろばの時計（サーバーに合わせた時刻。開発用の日付なら、その日の時刻）。 */
  clock: () => number;
  /** 今日が生きている家族の誕生日か（夜に花火が上がる）。 */
  birthday: boolean;
  /** 花火セットを打ち上げた時刻（この画面の時計、#28）。 */
  setAt: number | null;
  /** 動きを減らす設定：ゆっくり光るだけにする。 */
  calm: boolean;
  /** 玉を1つ打ち上げた（E2E が数える）。 */
  onBurst?: () => void;
}

/** 花火を描く。大みそか・誕生日の夜・花火セットのときだけ置く。 */
export function Fireworks({
  clock,
  birthday,
  setAt,
  calm,
  onBurst,
  quality,
  night,
}: FireworksProps & { quality: Quality; night: boolean }) {
  const budget = budgets[quality];
  const pool = useMemo(() => new SparkPool(budget.capacity), [budget.capacity]);
  useEffect(() => () => pool.dispose(), [pool]);
  useEffect(() => {
    // 夜は光が重なるほど明るく、昼は空の色に負けないよう、ふつうに重ねる。
    pool.material.blending = night ? THREE.AdditiveBlending : THREE.NormalBlending;
    pool.material.needsUpdate = true;
  }, [pool, night]);
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  const gl = useThree((state) => state.gl);
  const last = useRef<{ plaza: number; local: number } | null>(null);
  // シェーダーの時計は、置いたときから数える（大きな数だと、float の細かさが足りなくなる）。
  const epoch = useMemo(() => performance.now(), []);
  const burst = useRef(onBurst);
  burst.current = onBurst;
  const scratch = useMemo(
    () => ({
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
      center: new THREE.Vector3(),
      origin: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      color: new THREE.Color(),
      accent: new THREE.Color(),
    }),
    [],
  );

  /** 玉を1つ打ち上げる。born は打ち上げた時刻（シェーダーの時計、秒）。 */
  const launch = (shell: Shell, born: number) => {
    const spec = kinds[shell.kind];
    const { forward, right, up, center, origin, velocity, direction, color, accent } = scratch;
    // 見ている人の前の空（横は画面に収まるくらいまで）。
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    right.set(-forward.z, 0, forward.x);
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const spread = Math.min(0.5, halfWidth * 0.75);
    center
      .copy(camera.position)
      .addScaledVector(forward, shell.distance)
      .addScaledVector(right, shell.side * shell.distance * spread);
    center.y = groundHeight(center.x, center.z) + shell.height;
    color.set(shell.color);
    accent.set(shell.accent);
    const grand = shell.grand ? 1.25 : 1;
    const sparkSize = 0.7 * grand;
    const life = spec.life * (calm ? 1.8 : 1);
    const trail = calm ? 0 : Math.min(spec.trail, budget.trail);
    const count = Math.max(12, Math.round(spec.sparks * budget.sparks * grand));

    // 打ち上げの光の玉（動きを減らす設定なら、上がらずに、その場で開く）。
    const rise = calm ? 0 : RISE * (0.9 + (shell.at % 7) * 0.05) * grand;
    if (rise > 0) {
      const samples = Math.max(2, budget.trail + 2);
      const start = pool.take(samples);
      if (start >= 0) {
        origin.set(center.x, groundHeight(center.x, center.z) + 0.3, center.z);
        velocity
          .copy(center)
          .sub(origin)
          .multiplyScalar(ROCKET_DRAG / (1 - Math.exp(-ROCKET_DRAG * rise)));
        for (let index = 0; index < samples; index++) {
          const fade = 1 - index / samples;
          pool.write(
            start + index,
            origin,
            velocity,
            [born, rise, index * 0.035],
            ROCKET_COLOR,
            [0.5 * (0.4 + fade * 0.6), ROCKET_DRAG, 0, 0.9 * fade],
            [0.6, index * 0.37],
          );
        }
      }
    }

    // 開いたときの、ぱっと光る玉。
    const opened = born + rise;
    if (!calm) {
      const flash = pool.take(1);
      if (flash >= 0) {
        origin.copy(center);
        velocity.set(0, 0, 0);
        pool.write(
          flash,
          origin,
          velocity,
          [opened, 0.35, 0],
          WHITE,
          [shell.size * 2.2, 5, 0, 0.8],
          [0, 0],
        );
      }
    }

    // 火の粉。平らな形は、見ている人の方を向ける。
    const samples = trail + 1;
    const start = pool.take(count * samples);
    if (start < 0) return;
    const flat = spec.shape === 'sphere' ? null : flatPoints(spec.shape, count);
    const facing = direction.copy(camera.position).sub(center).setY(0).normalize();
    const planeRight = new THREE.Vector3(facing.z, 0, -facing.x);
    const cos = Math.cos(shell.tilt);
    const sin = Math.sin(shell.tilt);
    const drag = spec.drag * (calm ? 0.6 : 1);
    const reach = shell.size * spec.drag * (calm ? 0.4 : 1);
    const gravity = spec.gravity * (calm ? 0.3 : 1);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let spark = 0; spark < count; spark++) {
      const jitter = 0.9 + ((spark * 7919) % 100) / 500;
      if (flat) {
        const [px, py] = flat[spark]!;
        const x = px * cos - py * sin;
        const y = px * sin + py * cos;
        velocity
          .copy(planeRight)
          .multiplyScalar(x)
          .addScaledVector(up, y)
          .multiplyScalar(reach * jitter);
      } else {
        // 球の表面に、まんべんなく（黄金角で）散らす。
        const y = 1 - (2 * (spark + 0.5)) / count;
        const radius = Math.sqrt(1 - y * y);
        const angle = spark * golden;
        velocity
          .set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
          .multiplyScalar(reach * jitter);
      }
      const tint = spark % 4 === 0 ? accent : color;
      for (let index = 0; index < samples; index++) {
        const fade = 1 - index / (samples + 1);
        pool.write(
          start + spark * samples + index,
          center,
          velocity,
          [opened, life, index * spec.lag],
          tint,
          [sparkSize * (1 - (0.55 * index) / samples), drag, gravity, 0.95 * fade],
          [calm ? 0 : spec.flicker, (spark * 13 + index) * 0.618],
        );
      }
    }
    burst.current?.();
  };

  useFrame(() => {
    const seconds = (performance.now() - epoch) / 1000;
    const plaza = clock();
    const local = Date.now();
    // 画面を隠していたあいだの玉は、まとめて上げない。
    const previous = last.current ?? { plaza, local };
    const from = {
      plaza: Math.max(previous.plaza, plaza - 1500),
      local: Math.max(previous.local, local - 1500),
    };
    last.current = { plaza, local };
    for (const shell of scheduledShells(from.plaza, plaza, birthday)) {
      launch(shell, seconds - (plaza - shell.at) / 1000);
    }
    if (setAt !== null) {
      for (const shell of setShells(setAt, from.local, local)) {
        launch(shell, seconds - (local - shell.at) / 1000);
      }
    }
    pool.flush();
    const uniforms = pool.material.uniforms;
    uniforms.uTime!.value = seconds;
    uniforms.uCalm!.value = calm ? 1 : 0;
    uniforms.uScale!.value =
      (size.height * gl.getPixelRatio() * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  });

  return <primitive object={pool.points} />;
}
