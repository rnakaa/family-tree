import { visitors as specs, type VisitorId } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BED_D, BED_W, type PlacedBed, seeded } from './layout';

/**
 * 庭に来る生き物（#45）。虫は花のまわりを飛び、鳥は花壇のふちにとまり、小さな動物は手前の芝を歩く。
 * 体は1つの形にまとめ、羽だけ別に動かす。
 */

type Vec = readonly [number, number, number];

/** 色のついた丸（だ円）。体は、ほとんどこれでできている。 */
function blob(
  color: string,
  size: Vec,
  at: Vec,
  turn: Vec = [0, 0, 0],
  sides = 12,
): THREE.BufferGeometry {
  return tint(
    new THREE.SphereGeometry(1, sides, Math.max(6, Math.round(sides * 0.7))),
    color,
    size,
    at,
    turn,
  );
}

function cone(color: string, size: Vec, at: Vec, turn: Vec = [0, 0, 0]): THREE.BufferGeometry {
  return tint(new THREE.ConeGeometry(1, 1, 8), color, size, at, turn);
}

function tint(
  shape: THREE.BufferGeometry,
  color: string,
  size: Vec,
  at: Vec,
  turn: Vec,
): THREE.BufferGeometry {
  const made = shape.toNonIndexed();
  shape.dispose();
  made.deleteAttribute('uv');
  made.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
      new THREE.Vector3(...size),
    ),
  );
  const c = new THREE.Color(color);
  const count = made.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
  made.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return made;
}

/** 左右に同じものを。 */
const both = (make: (side: 1 | -1) => THREE.BufferGeometry) => [make(1), make(-1)];
const eyes = (x: number, y: number, z: number, size: number) => [
  ...both((s) => blob('#1d1a1c', [size, size, size], [x * s, y, z], [0, 0, 0], 8)),
  ...both((s) =>
    blob(
      '#ffffff',
      [size * 0.35, size * 0.35, size * 0.35],
      [x * s * 0.92, y + size * 0.4, z + size * 0.75],
      [0, 0, 0],
      6,
    ),
  ),
];

interface Build {
  body: THREE.BufferGeometry[];
  /** 羽（根もとが原点。右の羽を作り、左は反対にして使う）。 */
  wing?: THREE.BufferGeometry[];
  wingAt?: Vec;
  /** 羽ばたきの速さと大きさ。 */
  flap?: readonly [number, number];
  /** 羽がすけている。 */
  clear?: boolean;
  move: 'hover' | 'perch' | 'hop' | 'crawl';
  /** 体の大きさ。 */
  scale: number;
  glow?: string;
}

/** チョウの羽（形を点で決める）。 */
function wingShape(
  outline: readonly (readonly [number, number])[],
  color: string,
  edge: string,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    outline.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  const points = curve.getPoints(22);
  const position: number[] = [];
  const colors: number[] = [];
  const inner = new THREE.Color(color);
  const outer = new THREE.Color(edge);
  const push = (p: THREE.Vector3, c: THREE.Color) => {
    position.push(p.x, p.y, p.z);
    colors.push(c.r, c.g, c.b);
  };
  const core = new THREE.Vector3(outline[0]![0] * 0.9, 0, outline[0]![1] * 0.9);
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const [am, bm] = [core.clone().lerp(a, 0.78), core.clone().lerp(b, 0.78)];
    push(core, inner);
    push(am, inner);
    push(bm, inner);
    for (const [p, c] of [
      [am, outer],
      [a, outer],
      [b, outer],
      [am, outer],
      [b, outer],
      [bm, outer],
    ] as const)
      push(p, c);
  }
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  made.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  made.computeVertexNormals();
  return made;
}

function butterfly(
  fore: [string, string],
  hind: [string, string],
  body: string,
  scale: number,
  flap: [number, number],
): Build {
  return {
    body: [
      blob(body, [0.012, 0.012, 0.05], [0, 0, 0]),
      blob(body, [0.013, 0.013, 0.013], [0, 0.003, 0.055]),
      ...both((s) =>
        blob(body, [0.0022, 0.0022, 0.026], [0.012 * s, 0.014, 0.08], [-0.4, 0.4 * s, 0], 6),
      ),
    ],
    wing: [
      wingShape(
        [
          [0.004, 0.012],
          [0.075, 0.085],
          [0.135, 0.07],
          [0.115, 0.015],
          [0.05, -0.008],
        ],
        ...fore,
      ),
      wingShape(
        [
          [0.004, -0.004],
          [0.07, 0.002],
          [0.095, -0.045],
          [0.062, -0.09],
          [0.028, -0.07],
        ],
        ...hind,
      ),
    ],
    wingAt: [0.006, 0.006, 0],
    flap,
    move: 'hover',
    scale,
  };
}

const clearWing = (length: number, width: number, z: number) =>
  tint(
    new THREE.CircleGeometry(1, 14),
    '#eaf6ff',
    [length, width, 1],
    [length, 0, z],
    [-Math.PI / 2, 0, 0],
  );

function bird(colors: {
  back: string;
  belly: string;
  chest: string;
  beak: string;
  ring?: string;
}): Build {
  return {
    body: [
      blob(colors.back, [0.066, 0.064, 0.085], [0, 0.085, -0.01], [-0.35, 0, 0], 16),
      blob(colors.belly, [0.057, 0.055, 0.068], [0, 0.073, 0.014], [-0.3, 0, 0], 14),
      blob(colors.chest, [0.052, 0.046, 0.044], [0, 0.112, 0.036], [0, 0, 0], 14),
      blob(colors.back, [0.05, 0.046, 0.05], [0, 0.158, 0.036], [0, 0, 0], 16),
      blob(colors.chest, [0.036, 0.03, 0.026], [0, 0.146, 0.062]),
      ...both((s) =>
        blob(colors.back, [0.016, 0.04, 0.066], [0.06 * s, 0.09, -0.018], [-0.45, 0, -0.12 * s]),
      ),
      blob(colors.back, [0.022, 0.008, 0.055], [0, 0.066, -0.108], [0.35, 0, 0]),
      cone(colors.beak, [0.009, 0.032, 0.009], [0, 0.154, 0.1], [Math.PI / 2, 0, 0]),
      ...(colors.ring
        ? both((s) =>
            blob(
              colors.ring!,
              [0.013, 0.013, 0.007],
              [0.028 * s, 0.168, 0.069],
              [0, 0.45 * s, 0],
              10,
            ),
          )
        : []),
      ...eyes(0.029, 0.168, 0.074, 0.0075),
      ...both((s) => cone('#a8744c', [0.0035, 0.035, 0.0035], [0.02 * s, 0.014, 0.012])),
    ],
    move: 'perch',
    scale: 1,
  };
}

const builds: Record<VisitorId, () => Build> = {
  bee: () => ({
    body: [
      blob('#f2b632', [0.026, 0.025, 0.03], [0, 0, 0.012]),
      blob('#4a2f1c', [0.0265, 0.0255, 0.009], [0, 0, -0.01]),
      blob('#f2b632', [0.025, 0.024, 0.012], [0, 0, -0.024]),
      blob('#4a2f1c', [0.021, 0.02, 0.01], [0, 0, -0.037]),
      blob('#3a261a', [0.018, 0.018, 0.016], [0, 0.002, 0.045]),
      ...eyes(0.012, 0.007, 0.055, 0.0055),
    ],
    wing: [clearWing(0.028, 0.014, 0.006), clearWing(0.02, 0.01, -0.014)],
    wingAt: [0.008, 0.022, 0],
    flap: [70, 0.7],
    clear: true,
    move: 'hover',
    scale: 1.15,
  }),
  'white-butterfly': () =>
    butterfly(['#fffdf6', '#f3efe2'], ['#fbf8e6', '#ece6cf'], '#6b6258', 0.85, [13, 1.05]),
  swallowtail: () =>
    butterfly(['#f6d565', '#26211d'], ['#f3c94c', '#2c4f8a'], '#2b2420', 1.15, [9, 0.95]),
  hawkmoth: () =>
    butterfly(['#8d7a68', '#5b4a43'], ['#e58f86', '#6a4a45'], '#7a6657', 0.95, [34, 0.75]),
  ladybug: () => ({
    body: [
      blob('#d3271f', [0.03, 0.024, 0.034], [0, 0.012, 0], [0, 0, 0], 16),
      blob('#1f1a1a', [0.019, 0.015, 0.014], [0, 0.011, 0.032]),
      blob('#1f1a1a', [0.0022, 0.0245, 0.0335], [0, 0.0125, 0]),
      ...(
        [
          [0.014, 0.012],
          [0.019, -0.01],
          [0.01, -0.022],
        ] as const
      ).flatMap(([x, z]) =>
        both((s) =>
          blob(
            '#1f1a1a',
            [0.006, 0.003, 0.006],
            [
              x * s,
              0.012 + 0.0235 * Math.sqrt(Math.max(0.05, 1 - (x / 0.03) ** 2 - (z / 0.034) ** 2)),
              z,
            ],
            [0, 0, -x * s * 28],
            8,
          ),
        ),
      ),
      ...both((s) => blob('#ffffff', [0.004, 0.004, 0.004], [0.01 * s, 0.018, 0.04], [0, 0, 0], 6)),
    ],
    move: 'crawl',
    scale: 1.3,
  }),
  'red-dragonfly': () => ({
    body: [
      blob('#c8351f', [0.008, 0.008, 0.075], [0, 0, -0.06]),
      blob('#a5301f', [0.015, 0.016, 0.022], [0, 0.002, 0.02]),
      ...both((s) => blob('#7a1d14', [0.011, 0.011, 0.011], [0.008 * s, 0.004, 0.048])),
    ],
    wing: [clearWing(0.07, 0.013, 0.03), clearWing(0.066, 0.015, 0.0)],
    wingAt: [0.006, 0.012, 0],
    flap: [60, 0.22],
    clear: true,
    move: 'hover',
    scale: 1.2,
  }),
  firefly: () => ({
    body: [
      blob('#3a2c26', [0.012, 0.01, 0.022], [0, 0, 0.004]),
      blob('#c5483a', [0.011, 0.008, 0.008], [0, 0.002, 0.024]),
      blob('#e8ff8a', [0.0115, 0.0105, 0.012], [0, -0.002, -0.02]),
    ],
    wing: [clearWing(0.02, 0.008, 0)],
    wingAt: [0.004, 0.008, 0],
    flap: [50, 0.6],
    clear: true,
    move: 'hover',
    scale: 1,
    glow: '#d8ff6a',
  }),
  frog: () => ({
    body: [
      blob('#6fbf3f', [0.05, 0.036, 0.058], [0, 0.036, 0], [-0.35, 0, 0], 16),
      blob('#eef3c8', [0.042, 0.026, 0.044], [0, 0.028, 0.018], [-0.3, 0, 0], 14),
      blob('#78c945', [0.044, 0.026, 0.036], [0, 0.062, 0.038], [0, 0, 0], 16),
      ...both((s) => blob('#78c945', [0.015, 0.016, 0.015], [0.026 * s, 0.086, 0.04])),
      ...both((s) => blob('#1d1a1c', [0.0085, 0.0095, 0.006], [0.028 * s, 0.088, 0.051])),
      ...both((s) =>
        blob('#63b038', [0.022, 0.017, 0.042], [0.05 * s, 0.02, -0.014], [0, 0.35 * s, 0]),
      ),
      ...both((s) =>
        blob('#6fbf3f', [0.009, 0.026, 0.01], [0.034 * s, 0.022, 0.044], [0.2, 0, 0.15 * s]),
      ),
      ...both((s) => blob('#6fbf3f', [0.014, 0.004, 0.016], [0.038 * s, 0.004, 0.054])),
    ],
    move: 'perch',
    scale: 1.2,
  }),
  snail: () => ({
    body: [
      blob('#d8bc93', [0.02, 0.013, 0.07], [0, 0.012, 0.01], [0, 0, 0], 14),
      blob('#d8bc93', [0.017, 0.026, 0.018], [0, 0.03, 0.066], [0.35, 0, 0]),
      ...both((s) =>
        blob('#d8bc93', [0.003, 0.02, 0.003], [0.009 * s, 0.064, 0.082], [0.4, 0, -0.35 * s], 6),
      ),
      ...both((s) =>
        blob('#2a2018', [0.0045, 0.0045, 0.0045], [0.016 * s, 0.083, 0.09], [0, 0, 0], 6),
      ),
      ...[0.044, 0.034, 0.024, 0.014].map((r, i) =>
        blob(
          i % 2 ? '#e3c088' : '#a5683a',
          [0.03 + i * 0.0035, r, r],
          [0, 0.05 + i * 0.002, -0.006],
          [0, 0, 0],
          16,
        ),
      ),
    ],
    move: 'crawl',
    scale: 1.25,
  }),
  'white-eye': () =>
    bird({ back: '#8fae3c', belly: '#e9e6cf', chest: '#d3d06a', beak: '#3a352f', ring: '#ffffff' }),
  robin: () => bird({ back: '#8a6f52', belly: '#efe8da', chest: '#e2622c', beak: '#4a3b30' }),
  hedgehog: () => ({
    body: [
      ...(() => {
        const random = seeded('spines');
        return Array.from({ length: 120 }, (_, i) => {
          const y = 1 - (i / 120) * 1.05;
          const a = i * 2.39996;
          const r = Math.sqrt(Math.max(0, 1 - y * y));
          const normal = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
          const e = new THREE.Euler().setFromQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              normal
                .clone()
                .add(new THREE.Vector3(0, 0, -0.6))
                .normalize(),
            ),
          );
          return tint(
            new THREE.ConeGeometry(1, 1, 4),
            random() < 0.5 ? '#7a5d46' : '#a98a68',
            [0.0085, 0.042, 0.0085],
            [normal.x * 0.07, 0.068 + normal.y * 0.062, normal.z * 0.09 - 0.018],
            [e.x, e.y, e.z],
          );
        });
      })(),
      blob('#5e4636', [0.07, 0.062, 0.088], [0, 0.066, -0.016], [0, 0, 0], 16),
      blob('#e2c7a2', [0.05, 0.043, 0.055], [0, 0.052, 0.062], [0, 0, 0], 14),
      cone('#e2c7a2', [0.022, 0.05, 0.022], [0, 0.048, 0.122], [Math.PI / 2, 0, 0]),
      blob('#1d1a1c', [0.01, 0.009, 0.009], [0, 0.051, 0.147]),
      ...both((s) => blob('#c9a67e', [0.014, 0.015, 0.007], [0.036 * s, 0.092, 0.062])),
      ...eyes(0.023, 0.069, 0.105, 0.0075),
      ...both((s) => blob('#c9a67e', [0.014, 0.012, 0.02], [0.034 * s, 0.01, 0.052])),
      ...both((s) => blob('#c9a67e', [0.014, 0.012, 0.02], [0.034 * s, 0.01, -0.04])),
    ],
    move: 'hop',
    scale: 1.3,
  }),
  rabbit: () => ({
    body: [
      blob('#b0937a', [0.075, 0.075, 0.105], [0, 0.078, -0.025], [-0.15, 0, 0], 18),
      blob('#f2e8dc', [0.05, 0.05, 0.05], [0, 0.066, 0.05], [0, 0, 0], 14),
      blob('#b0937a', [0.052, 0.05, 0.056], [0, 0.148, 0.07], [0, 0, 0], 18),
      blob('#efe2d3', [0.027, 0.02, 0.02], [0, 0.133, 0.115]),
      blob('#d58e8b', [0.0065, 0.005, 0.005], [0, 0.144, 0.134], [0, 0, 0], 8),
      ...both((s) =>
        blob('#b0937a', [0.017, 0.068, 0.011], [0.023 * s, 0.232, 0.05], [-0.25, 0, -0.14 * s], 14),
      ),
      ...both((s) =>
        blob(
          '#e8b9ab',
          [0.009, 0.05, 0.004],
          [0.0235 * s, 0.23, 0.0595],
          [-0.25, 0, -0.14 * s],
          12,
        ),
      ),
      ...eyes(0.041, 0.157, 0.098, 0.0095),
      blob('#fffaf2', [0.027, 0.027, 0.027], [0, 0.088, -0.13]),
      ...both((s) => blob('#a5876d', [0.026, 0.032, 0.05], [0.055 * s, 0.034, -0.035])),
      ...both((s) => blob('#e6d5c3', [0.015, 0.016, 0.026], [0.026 * s, 0.014, 0.068])),
    ],
    move: 'hop',
    scale: 1.4,
  }),
  owl: () => ({
    body: [
      blob('#8c6c4d', [0.076, 0.1, 0.068], [0, 0.1, 0], [0, 0, 0], 18),
      blob('#ecdcc0', [0.054, 0.072, 0.03], [0, 0.088, 0.045], [0, 0, 0], 14),
      ...[0, 1, 2].flatMap((row) =>
        [-1, 0, 1].map((x) =>
          blob(
            '#a98561',
            [0.007, 0.009, 0.004],
            [x * 0.021 + (row % 2) * 0.008, 0.062 + row * 0.022, 0.074 - Math.abs(x) * 0.006],
            [0, 0, 0],
            6,
          ),
        ),
      ),
      blob('#94734f', [0.07, 0.056, 0.06], [0, 0.198, 0.004], [0, 0, 0], 18),
      ...both((s) =>
        blob('#f4e8d2', [0.033, 0.034, 0.014], [0.028 * s, 0.2, 0.049], [0, 0.25 * s, 0], 16),
      ),
      ...both((s) =>
        blob('#f0a82e', [0.017, 0.017, 0.008], [0.028 * s, 0.203, 0.0605], [0, 0.2 * s, 0], 14),
      ),
      ...both((s) =>
        blob('#17120f', [0.0105, 0.0105, 0.006], [0.028 * s, 0.203, 0.0665], [0, 0.2 * s, 0], 12),
      ),
      ...both((s) =>
        blob('#ffffff', [0.003, 0.003, 0.002], [0.024 * s, 0.208, 0.0725], [0, 0, 0], 6),
      ),
      cone('#d99a3a', [0.009, 0.024, 0.009], [0, 0.183, 0.068], [2.6, 0, 0]),
      ...both((s) =>
        cone('#7a5c40', [0.014, 0.036, 0.01], [0.04 * s, 0.255, 0], [0, 0, -0.35 * s]),
      ),
      ...both((s) =>
        blob('#7a5c40', [0.02, 0.074, 0.05], [0.07 * s, 0.098, -0.008], [0, 0, 0.1 * s], 12),
      ),
      ...both((s) => blob('#d99a3a', [0.016, 0.009, 0.02], [0.026 * s, 0.006, 0.034])),
    ],
    move: 'perch',
    scale: 1.25,
  }),
};

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const all = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return all;
}

/** 図鑑の絵のために、止まった姿を作る。dispose で片付ける。 */
export function creatureFigure(id: VisitorId): { group: THREE.Group; dispose: () => void } {
  const build = builds[id]();
  const body = join(build.body);
  const wing = build.wing ? join(build.wing) : null;
  const skin = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const film = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: !!build.clear,
    opacity: build.clear ? 0.6 : 1,
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(body, skin));
  if (wing) {
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(wing, film);
      const [x, y, z] = build.wingAt!;
      mesh.position.set(x * side, y, z);
      mesh.rotation.z = 0.35 * side;
      mesh.scale.x = side;
      group.add(mesh);
    }
  }
  return {
    group,
    dispose: () => {
      body.dispose();
      wing?.dispose();
      skin.dispose();
      film.dispose();
    },
  };
}

function Creature({ id, x, z, tall }: { id: VisitorId; x: number; z: number; tall: number }) {
  const outer = useRef<THREE.Group>(null);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const made = useMemo(() => {
    const build = builds[id]();
    return {
      build,
      body: join(build.body),
      wing: build.wing ? join(build.wing) : null,
      skin: new THREE.MeshLambertMaterial({ vertexColors: true }),
      film: new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: !!build.clear,
        opacity: build.clear ? 0.55 : 1,
        depthWrite: !build.clear,
        emissive: '#ffffff',
        emissiveIntensity: 0.05,
      }),
      light: build.glow
        ? new THREE.MeshBasicMaterial({
            color: build.glow,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          })
        : null,
    };
  }, [id]);
  useEffect(
    () => () => {
      made.body.dispose();
      made.wing?.dispose();
      made.skin.dispose();
      made.film.dispose();
      made.light?.dispose();
    },
    [made],
  );
  const seed = useMemo(() => seeded(`${id}:${x}:${z}`)() * 50, [id, x, z]);
  const swarm = id === 'firefly' ? 5 : id === 'bee' ? 2 : 1;
  const extras = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    const { build } = made;
    const flap = build.flap ? Math.sin(t * build.flap[0]) * build.flap[1] + 0.25 : 0;
    if (right.current) right.current.rotation.z = flap;
    if (left.current) left.current.rotation.z = -flap;
    const fly = (group: THREE.Group, s: number) => {
      const wide = BED_W * 0.36;
      const at = (k: number) =>
        new THREE.Vector3(
          x + Math.sin(k * 0.52) * wide + Math.sin(k * 1.7) * 0.1,
          tall + 0.14 + Math.sin(k * 1.13) * 0.1 + Math.sin(k * 3.1) * 0.025,
          z + 0.15 + Math.cos(k * 0.71) * 0.33,
        );
      const here = at(s);
      const next = at(s + 0.05);
      group.position.copy(here);
      group.rotation.set(0, Math.atan2(next.x - here.x, next.z - here.z), 0);
    };
    const group = outer.current;
    if (!group) return;
    const edge = z + BED_D / 2 - 0.035;
    if (build.move === 'hover') {
      fly(group, t * (id === 'red-dragonfly' ? 0.7 : 1));
      extras.current.forEach((extra, i) => {
        if (extra) fly(extra, t * 0.8 + (i + 1) * 9.7);
      });
      if (made.light) made.light.opacity = 0.25 + 0.55 * Math.max(0, Math.sin(t * 1.6));
    } else if (build.move === 'crawl') {
      const s = Math.sin(t * 0.09);
      group.position.set(x + s * BED_W * 0.36, 0.283, edge);
      group.rotation.set(0, Math.cos(t * 0.09) > 0 ? 1.1 : -1.1, 0);
    } else if (build.move === 'perch') {
      // ときどき首をかしげて、ちょこんと跳ねる。
      const beat = t % 5;
      const jump = beat < 0.35 ? Math.sin((beat / 0.35) * Math.PI) * 0.05 : 0;
      group.position.set(x + (seed % 1 > 0.5 ? 0.55 : -0.5), 0.283 + jump, edge);
      group.rotation.set(
        0,
        Math.sin(Math.floor(t / 1.4) * 2.1) * 0.55,
        Math.sin(Math.floor(t / 2.3) * 1.7) * 0.07,
      );
    } else {
      const lap = (t * 0.11) % 2;
      const along = lap < 1 ? lap : 2 - lap;
      const hop =
        id === 'rabbit' ? Math.abs(Math.sin(t * 3.4)) * 0.07 : Math.abs(Math.sin(t * 9)) * 0.006;
      const rest = Math.sin(t * 0.8) > 0.35;
      group.position.set(x + (along - 0.5) * BED_W * 0.9, rest ? 0 : hop, z + BED_D / 2 + 0.3);
      group.rotation.set(0, lap < 1 ? 0.95 : -0.95, 0);
    }
  });
  const figure = (main: boolean) => (
    <>
      <mesh geometry={made.body} material={made.skin} />
      {made.wing && (
        <>
          <group
            ref={main ? right : undefined}
            position={made.build.wingAt as [number, number, number]}
          >
            <mesh geometry={made.wing} material={made.film} />
          </group>
          <group
            ref={main ? left : undefined}
            position={[-made.build.wingAt![0], made.build.wingAt![1], made.build.wingAt![2]]}
          >
            <mesh geometry={made.wing} material={made.film} scale={[-1, 1, 1]} />
          </group>
        </>
      )}
      {made.light && (
        <mesh material={made.light} position={[0, 0, -0.02]}>
          <sphereGeometry args={[0.055, 12, 8]} />
        </mesh>
      )}
    </>
  );
  return (
    <group>
      <group ref={outer} scale={made.build.scale * 1.25}>
        {figure(true)}
      </group>
      {Array.from({ length: swarm - 1 }, (_, i) => (
        <group
          // biome-ignore lint/suspicious/noArrayIndexKey: 並びは変わらない
          key={i}
          ref={(group) => {
            extras.current[i] = group;
          }}
          scale={made.build.scale}
        >
          {figure(false)}
        </group>
      ))}
    </group>
  );
}

export function GardenVisitors({
  visitors,
  placed,
  heightOf,
}: {
  visitors: readonly { id: VisitorId; personId: string }[];
  placed: readonly PlacedBed[];
  /** その花壇の花の高さ（虫が飛ぶ高さ）。 */
  heightOf: (entry: PlacedBed) => number;
}) {
  return (
    <group>
      {visitors.map(({ id, personId }) => {
        const entry = placed.find((candidate) => candidate.bed.personId === personId);
        return entry && specs[id] ? (
          <Creature key={id} id={id} x={entry.x} z={entry.z} tall={heightOf(entry)} />
        ) : null;
      })}
    </group>
  );
}
