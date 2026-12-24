import type { GardenWeather, Season } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlazaPalette } from '@/components/plaza/palette';
import { plank } from './GardenBeds';
import {
  BED_D,
  BED_W,
  GAP_X,
  GAP_Z,
  type GardenLayout,
  hedgeZ,
  pageDepth,
  pageWidth,
  pageX,
  seeded,
} from './layout';
import { gardenTextures, skyTexture, softDot } from './textures';

/** 庭の景色：芝・飛び石・生け垣・灯り・空もよう（#45）。 */

/** 使い終わったら片付けるものを、まとめて片付ける。 */
function useDisposable<T extends Record<string, { dispose(): void }>>(
  make: () => T,
  deps: unknown[],
): T {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 作り直すときは、呼ぶ側が決める
  const made = useMemo(make, deps);
  useEffect(
    () => () => {
      for (const item of Object.values(made)) item.dispose();
    },
    [made],
  );
  return made;
}

/** 丸く刈りこんだ葉のかたまり。 */
function bushShape(detail: number): THREE.BufferGeometry {
  const made = new THREE.SphereGeometry(1, 10 + detail * 6, 7 + detail * 4);
  const position = made.getAttribute('position');
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const bump = 1 + Math.sin(x * 7 + y * 3) * Math.sin(z * 6 - y * 5) * 0.06;
    position.setXYZ(i, x * bump, y * bump, z * bump);
    const light = 0.62 + 0.38 * Math.max(0, y * 0.6 + 0.4);
    color.set([light, light, light], i * 3);
  }
  const uv = made.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2);
  made.setAttribute('color', new THREE.BufferAttribute(color, 3));
  made.computeVertexNormals();
  return made;
}

function lanternShape(): THREE.BufferGeometry {
  const parts = [
    plank([0.07, 1.25, 0.07], [0, 0.62, 0]),
    plank([0.24, 0.03, 0.24], [0, 1.26, 0], 1.1),
    plank([0.28, 0.035, 0.28], [0, 1.53, 0], 1.1),
    plank([0.16, 0.05, 0.16], [0, 1.57, 0], 1.1),
    ...[-1, 1].flatMap((x) =>
      [-1, 1].map((z) => plank([0.022, 0.25, 0.022], [x * 0.1, 1.39, z * 0.1])),
    ),
  ];
  const made = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return made;
}

export function GardenGround({
  palette,
  season,
  layout,
  page,
  lit,
  shadows,
  detail,
}: {
  palette: PlazaPalette;
  season: Season;
  layout: GardenLayout;
  page: number;
  /** 灯りがともっている。 */
  lit: boolean;
  shadows: boolean;
  detail: 0 | 1;
}) {
  const period = pageX(1, layout);
  const back = hedgeZ(layout);
  const front = pageDepth(layout) / 2;
  const x = pageX(page, layout);
  const maps = useDisposable(
    () => ({
      grass: gardenTextures.grass(),
      leaves: gardenTextures.leaves(),
      stone: gardenTextures.stone(),
      wood: gardenTextures.wood(),
      dot: softDot(),
    }),
    [],
  );
  const shapes = useDisposable(
    () => ({
      bush: bushShape(detail),
      lantern: lanternShape(),
      stone: (() => {
        const made = new THREE.CylinderGeometry(1, 1.06, 0.05, 9);
        const position = made.getAttribute('position');
        const random = seeded('stone');
        const wobble = Array.from({ length: 9 }, () => 0.86 + random() * 0.25);
        for (let i = 0; i < position.count; i++) {
          const angle = Math.atan2(position.getZ(i), position.getX(i));
          const k = wobble[Math.round(((angle + Math.PI) / (Math.PI * 2)) * 9) % 9]!;
          position.setX(i, position.getX(i) * k);
          position.setZ(i, position.getZ(i) * k);
        }
        made.computeVertexNormals();
        return made;
      })(),
    }),
    [detail],
  );
  const looks = useDisposable(() => {
    const winter = season === 'winter';
    const leaf = palette.night
      ? '#4c8560'
      : winter
        ? '#8fae95'
        : season === 'autumn'
          ? '#8f9f4d'
          : '#84b066';
    // ページが動いても模様がずれないよう、ページの幅でちょうどくり返す。
    // 芝は、花の色が引き立つよう、少しくすませる。
    const grass = new THREE.Color(palette.grass[0]).lerp(
      new THREE.Color(palette.night ? '#3c4a55' : '#c9c08a'),
      winter ? 0 : 0.3,
    );
    maps.grass.repeat.set(5 * Math.round(period / 1.9), 18);
    return {
      grass: new THREE.MeshLambertMaterial({ color: grass, map: maps.grass }),
      leaf: new THREE.MeshLambertMaterial({ color: leaf, map: maps.leaves, vertexColors: true }),
      tree: new THREE.MeshLambertMaterial({ map: maps.leaves, vertexColors: true }),
      stone: new THREE.MeshLambertMaterial({
        color: palette.night ? '#9a98ad' : '#e0d6c3',
        map: maps.stone,
      }),
      post: new THREE.MeshLambertMaterial({
        color: palette.night ? '#8b6a4c' : '#96704c',
        map: maps.wood,
        vertexColors: true,
      }),
      glass: new THREE.MeshBasicMaterial({ color: lit ? '#ffd98a' : '#f3ead2', toneMapped: false }),
      halo: new THREE.SpriteMaterial({
        map: maps.dot,
        color: '#ffbf66',
        transparent: true,
        opacity: palette.night ? 0.6 : 0.4,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      pool: new THREE.MeshBasicMaterial({
        map: maps.dot,
        color: '#ffb45c',
        transparent: true,
        opacity: palette.night ? 0.34 : 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    };
  }, [palette, season, lit, period]);

  // 並べ方は、どのページでも同じ形が続くように、ページの幅でくり返す。
  const placedParts = useMemo(() => {
    const bushes: THREE.Matrix4[] = [];
    const trees: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    const stones: THREE.Matrix4[] = [];
    const matrix = (
      [px, py, pz]: readonly [number, number, number],
      [sx, sy, sz]: readonly [number, number, number],
      turn: number,
    ) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(px, py, pz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
        new THREE.Vector3(sx, sy, sz),
      );
    // 花壇の列のあいだと、いちばん手前の小道。
    const lanes = Array.from(
      { length: layout.rows },
      (_, row) => (row - (layout.rows - 1) / 2) * (BED_D + GAP_Z) + BED_D / 2 + GAP_Z / 2 + 0.08,
    );
    for (let copy = -2; copy <= 2; copy++) {
      const random = seeded('hedge');
      const left = x + (copy - 0.5) * period;
      const row = (gap: number, put: (at: number) => void) => {
        const count = Math.round(period / gap);
        for (let i = 0; i < count; i++) put(left + (i / count) * period);
      };
      row(0.62, (at) => {
        bushes.push(
          matrix(
            [at + random() * 0.15, 0.42, back],
            [0.52 + random() * 0.1, 0.62 + random() * 0.1, 0.5],
            random() * 7,
          ),
        );
      });
      row(1.15, (at) => {
        const tall = 1.1 + random() * 1.1;
        trees.push({
          matrix: matrix(
            [at + random() * 0.5, tall * 0.75, back - 2 - random() * 2.4],
            [0.95 + random() * 0.6, tall, 0.9],
            random() * 7,
          ),
          color: new THREE.Color(
            palette.treeLeaves[Math.floor(random() * palette.treeLeaves.length)],
          ).lerp(new THREE.Color(palette.fog), 0.18),
        });
      });
      for (const lane of lanes) {
        row(0.52, (at) => {
          const big = 0.16 + random() * 0.05;
          stones.push(
            matrix(
              [at + (random() - 0.5) * 0.12, 0.004, lane + (random() - 0.5) * 0.16],
              [big * 1.15, 1, big],
              random() * 7,
            ),
          );
        });
      }
    }
    return { bushes, trees, stones };
  }, [x, period, back, layout, palette]);

  const bushes = useRef<THREE.InstancedMesh>(null);
  const trees = useRef<THREE.InstancedMesh>(null);
  const stones = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    placedParts.bushes.forEach((matrix, i) => {
      bushes.current?.setMatrixAt(i, matrix);
    });
    placedParts.trees.forEach(({ matrix, color }, i) => {
      trees.current?.setMatrixAt(i, matrix);
      trees.current?.setColorAt(i, color);
    });
    placedParts.stones.forEach((matrix, i) => {
      stones.current?.setMatrixAt(i, matrix);
    });
    for (const mesh of [bushes.current, trees.current, stones.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [placedParts]);

  // 灯りは、ページの境目と、生け垣のまえ（花壇の列のあいだ）。
  const gap = (BED_W + GAP_X) / 2;
  const lanterns = [
    ...[-1, 0, 1, 2].map((offset) => [x + (offset - 0.5) * period, front - 0.6] as const),
    ...(layout.columns === 2 ? [0] : [-gap, gap]).flatMap((at) =>
      [-1, 0, 1].map((copy) => [x + copy * period + at, back + 0.72] as const),
    ),
  ];
  return (
    <group>
      <mesh
        material={looks.grass}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[x, 0, 0]}
        receiveShadow={shadows}
      >
        <planeGeometry args={[period * 5, 34]} />
      </mesh>
      <instancedMesh
        key={`bush-${placedParts.bushes.length}`}
        ref={bushes}
        args={[shapes.bush, looks.leaf, placedParts.bushes.length]}
        frustumCulled={false}
        receiveShadow={shadows}
      />
      <instancedMesh
        key={`tree-${placedParts.trees.length}`}
        ref={trees}
        args={[shapes.bush, looks.tree, placedParts.trees.length]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`stone-${placedParts.stones.length}`}
        ref={stones}
        args={[shapes.stone, looks.stone, placedParts.stones.length]}
        frustumCulled={false}
        receiveShadow={shadows}
      />
      {lanterns.map(([at, depth]) => (
        <group key={`${at}:${depth}`} position={[at, 0, depth]}>
          <mesh geometry={shapes.lantern} material={looks.post} castShadow={shadows} />
          <mesh material={looks.glass} position={[0, 1.39, 0]}>
            <boxGeometry args={[0.17, 0.22, 0.17]} />
          </mesh>
          {lit && (
            <>
              <sprite material={looks.halo} position={[0, 1.39, 0.12]} scale={1.9} />
              <mesh material={looks.pool} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                <planeGeometry args={[5.4, 5.4]} />
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

/* 光と空 ---------------------------------------------------------------------- */

/** 太陽（夜は月）。時刻で向きが変わり、影も動く。影は、花が動いたときだけ描き直す。 */
export function GardenLight({
  palette,
  hour,
  lit,
  weather,
  layout,
  page,
  shadowSize,
}: {
  palette: PlazaPalette;
  hour: number;
  lit: boolean;
  weather: GardenWeather;
  layout: GardenLayout;
  page: number;
  /** 影の細かさ（0 なら影なし）。 */
  shadowSize: number;
}) {
  const { gl, scene } = useThree();
  const light = useRef<THREE.DirectionalLight>(null);
  const x = pageX(page, layout);
  const reach = Math.max(pageWidth(layout), pageDepth(layout)) / 2 + 1;
  const sky = useDisposable(
    () => ({ map: skyTexture(palette.skyTop, palette.skyHorizon) }),
    [palette],
  );
  useEffect(() => {
    scene.background = sky.map;
    return () => {
      scene.background = null;
    };
  }, [scene, sky]);
  // 朝は東（右）から、夕方は西（左）から。夜は、左上の月。
  const angle =
    palette.night || lit ? -0.55 : THREE.MathUtils.clamp((12.5 - hour) / 6.5, -1, 1) * 0.95;
  const from = new THREE.Vector3(Math.sin(angle) * 9, 5.5 + Math.cos(angle) * 4.5, 5.5);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 光の向きか、ページが変わったら、影を描き直す
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    const sun = light.current;
    if (!sun) return;
    sun.target.position.set(x, 0, 0);
    sun.target.updateMatrixWorld();
  }, [gl, x, angle, shadowSize, reach]);
  const soft = weather === 'sunny' ? 1 : 0.55;
  // 縦長の画面はカメラが遠いので、かすみはじめも遠く。
  const near = layout.rows > 2 ? 17 : 9.5;
  return (
    <>
      <fog attach="fog" args={[palette.fog, near, near + 15]} />
      <hemisphereLight
        args={[
          palette.hemiSky,
          palette.hemiGround,
          palette.hemiIntensity * ((palette.night ? 2.2 : 1.35) + (1 - soft) * 0.7),
        ]}
      />
      <directionalLight
        ref={light}
        position={[x + from.x, from.y, from.z]}
        intensity={palette.sunIntensity * (palette.night ? 3.4 : 2.1) * soft}
        color={palette.sun}
        castShadow={shadowSize > 0}
        shadow-mapSize={[shadowSize || 512, shadowSize || 512]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
        shadow-radius={3}
      >
        <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach, -reach, 1, 26]} />
      </directionalLight>
      {/* 灯りのあたたかい光。手前から花を照らす。 */}
      {lit && (
        <directionalLight
          position={[x + 3, 2.6, 8]}
          intensity={palette.night ? 1.15 : 0.7}
          color="#ffb066"
        />
      )}
    </>
  );
}

/* 雨と雪 --------------------------------------------------------------------- */

const BOX = [15, 6, 11] as const;

/** 雨や雪は GPU が降らせる（1粒ずつ計算しない）。 */
export function GardenWeatherFall({
  kind,
  count,
  x,
}: {
  kind: 'rain' | 'snow';
  count: number;
  x: number;
}) {
  const assets = useDisposable(() => {
    const random = seeded(kind);
    const rain = kind === 'rain';
    const per = rain ? 2 : 1;
    const position = new Float32Array(count * per * 3);
    const seed = new Float32Array(count * per * 2);
    for (let i = 0; i < count; i++) {
      const spot = BOX.map((size, axis) => (random() - (axis === 1 ? 0 : 0.5)) * size);
      const own = random();
      for (let k = 0; k < per; k++) {
        position.set(spot, (i * per + k) * 3);
        seed.set([own, k], (i * per + k) * 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    return {
      geometry,
      material: new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        vertexShader: rain
          ? `attribute vec2 aSeed; uniform float uTime; varying float vFade;
             void main() {
               vec3 p = position;
               p.y = mod(p.y - uTime * (7.0 + aSeed.x * 2.0), ${BOX[1]}.0) + aSeed.y * 0.2;
               p.x += p.y * 0.07;
               vFade = 1.0 - aSeed.y * 0.8;
               gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
             }`
          : `attribute vec2 aSeed; uniform float uTime; varying float vFade;
             void main() {
               vec3 p = position;
               p.y = mod(p.y - uTime * (0.45 + aSeed.x * 0.4), ${BOX[1]}.0);
               p.x += sin(uTime * 0.7 + aSeed.x * 40.0) * 0.25;
               p.z += cos(uTime * 0.5 + aSeed.x * 60.0) * 0.2;
               vFade = smoothstep(0.0, 0.4, p.y);
               vec4 view = modelViewMatrix * vec4(p, 1.0);
               gl_PointSize = (14.0 + aSeed.x * 22.0) / -view.z * 2.0;
               gl_Position = projectionMatrix * view;
             }`,
        fragmentShader: rain
          ? 'varying float vFade; void main() { gl_FragColor = vec4(0.86, 0.93, 1.0, 0.42 * vFade); }'
          : `varying float vFade; void main() {
               float d = length(gl_PointCoord - 0.5);
               gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.15, d) * 0.9 * vFade);
             }`,
      }),
    };
  }, [kind, count]);
  useFrame(({ clock }) => {
    assets.material.uniforms.uTime!.value = clock.elapsedTime;
  });
  return kind === 'rain' ? (
    <lineSegments
      position={[x, 0, 0.5]}
      geometry={assets.geometry}
      material={assets.material}
      frustumCulled={false}
    />
  ) : (
    <points
      position={[x, 0, 0.5]}
      geometry={assets.geometry}
      material={assets.material}
      frustumCulled={false}
    />
  );
}
