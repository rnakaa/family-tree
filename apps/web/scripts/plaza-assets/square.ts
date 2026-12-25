import {
  benches,
  groundHeight,
  lamps,
  onPath,
  PLAZA_RADIUS,
  portals,
  buildings as shops,
  trees,
} from '@family-tree/plaza';
import * as THREE from 'three';
import { boulder, S } from './buildings';
import { bend, chamferBox, type Kit, type Surface, type Vec } from './kit';

/** 噴水。石を積んだ八角のふちと、2段の水盤。水は画面のほうで描く。 */
export function fountain(kit: Kit): void {
  // 池の底の灯り。夜、水と、縁の石を、下からほんのり照らす。
  kit.light([0, 0.3, 0], 0.85, 7);
  const sides = 24;
  const step = (Math.PI * 2) / sides;
  // 池の底と、内側
  kit.lathe(
    [
      [0, 0.04],
      [2.62, 0.04],
      [2.72, 0.1],
      [2.74, 0.5],
    ],
    { layer: 'stone', color: '#9fc4c4', rough: 0.6, scale: 1.4, vary: 0 },
    {},
    48,
  );
  for (let i = 0; i < sides; i++) {
    kit.add(bend(chamferBox([3.04 * step - 0.014, 0.16, 0.4], 0.03, [2, 1, 1]), 2.98), S.stone, {
      rot: [0, i * step, 0],
      at: [0, 0.08, 0],
    });
    kit.add(bend(chamferBox([2.96 * step - 0.012, 0.3, 0.26], 0.025, [2, 1, 1]), 2.92), S.carved, {
      rot: [0, (i + 0.5) * step, 0],
      at: [0, 0.31, 0],
    });
    kit.add(bend(chamferBox([2.96 * step - 0.012, 0.11, 0.44], 0.035, [3, 1, 1]), 2.93), S.carved, {
      rot: [0, i * step, 0],
      at: [0, 0.515, 0],
    });
    if (i % 2 === 0)
      kit.add(bend(chamferBox([0.3, 0.2, 0.05], 0.02), 3.05), S.stone, {
        rot: [0, (i + 0.5) * step, 0],
        at: [0, 0.31, 0],
      });
  }
  // 台座
  const stone: Surface = { ...S.carved, vary: 0 };
  kit.lathe(
    [
      [0.95, 0.04],
      [0.95, 0.3],
      [0.86, 0.36],
      [0.62, 0.44],
      [0.52, 0.6],
      [0.36, 0.72],
      [0.28, 0.95],
      [0.27, 1.12],
      [0.34, 1.22],
      [0.3, 1.28],
      [0.42, 1.42],
      [0.5, 1.46],
    ],
    stone,
    {},
    32,
  );
  for (let i = 0; i < 8; i++)
    kit.group({ rot: [0, (i / 8) * Math.PI * 2, 0] }, () => {
      kit.box([0.12, 0.5, 0.1], stone, { at: [0, 0.62, 0.5], rot: [0.42, 0, 0] }, { ch: 0.03 });
      kit.sphere(0.075, stone, { at: [0, 0.38, 0.72] }, [10, 8]);
    });
  // 大きな水盤：外がわに、みぞを彫る
  bowl(
    kit,
    [
      [0.42, 1.42],
      [0.72, 1.5],
      [1.08, 1.66],
      [1.26, 1.84],
      [1.3, 1.92],
      [1.34, 1.95],
      [1.34, 2.0],
      [1.28, 2.02],
      [1.2, 1.99],
      [1.14, 1.88],
      [0.9, 1.72],
      [0.24, 1.62],
    ],
    stone,
    20,
    0.022,
  );
  kit.lathe(
    [
      [0.22, 1.6],
      [0.2, 1.9],
      [0.15, 2.0],
      [0.13, 2.2],
      [0.17, 2.28],
      [0.13, 2.32],
      [0.2, 2.4],
    ],
    stone,
    {},
    24,
  );
  bowl(
    kit,
    [
      [0.16, 2.36],
      [0.34, 2.42],
      [0.5, 2.54],
      [0.55, 2.62],
      [0.55, 2.66],
      [0.5, 2.67],
      [0.42, 2.58],
      [0.12, 2.5],
    ],
    stone,
    12,
    0.012,
  );
  kit.lathe(
    [
      [0.09, 2.48],
      [0.07, 2.62],
      [0.1, 2.7],
      [0.13, 2.8],
      [0.1, 2.9],
      [0.04, 2.97],
      [0, 2.99],
    ],
    stone,
    {},
    20,
  );
}

function bowl(
  kit: Kit,
  points: [number, number][],
  surface: Surface,
  flutes: number,
  amount: number,
): void {
  const geometry = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    flutes * 3,
  );
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const angle = Math.atan2(x, z);
    const outer = uv.getY(i) < 0.42 ? 1 : 0;
    const k = 1 + (Math.abs(Math.cos((angle * flutes) / 2)) - 0.6) * amount * 2 * outer;
    position.setXYZ(i, x * k, y, z * k);
    uv.setXY(i, angle * 1.2, uv.getY(i) * 2);
  }
  geometry.computeVertexNormals();
  kit.add(geometry, surface);
}

/** ベンチ：鋳物の脚と、すこし反った座面の板。 */
export function bench(kit: Kit): void {
  const wood: Surface = { ...S.wood, color: '#b9794a', vary: 0.1 };
  for (let i = 0; i < 5; i++)
    kit.box(
      [1.72, 0.035, 0.088],
      wood,
      {
        at: [0, 0.445 + Math.abs(i - 1.6) * 0.006, -0.2 + i * 0.1],
        rot: [(i - 1.5) * 0.025, 0, 0],
      },
      { ch: 0.009, seg: [4, 1, 1] },
    );
  for (let i = 0; i < 4; i++)
    kit.box(
      [1.72, 0.085, 0.03],
      wood,
      { at: [0, 0.56 + i * 0.1, 0.235 + i * 0.026], rot: [-0.25, 0, 0] },
      { ch: 0.009, seg: [4, 1, 1] },
    );
  for (const s of [-1, 1])
    kit.group({ at: [s * 0.74, 0, 0] }, () => {
      kit.tube(
        [
          [0, 0.02, -0.27],
          [0, 0.2, -0.22],
          [0, 0.42, -0.22],
        ],
        0.024,
        S.iron,
        { sides: 6 },
      );
      kit.tube(
        [
          [0, 0.02, 0.3],
          [0, 0.2, 0.22],
          [0, 0.42, 0.22],
          [0, 0.7, 0.29],
          [0, 0.94, 0.35],
        ],
        0.024,
        S.iron,
        { sides: 6 },
      );
      kit.tube(
        [
          [0, 0.42, -0.24],
          [0, 0.41, 0],
          [0, 0.42, 0.24],
        ],
        0.02,
        S.iron,
        { sides: 6 },
      );
      kit.tube(
        [
          [0, 0.42, -0.22],
          [0, 0.6, -0.27],
          [0, 0.67, -0.2],
          [0, 0.665, 0.05],
          [0, 0.68, 0.28],
        ],
        0.022,
        S.iron,
        { sides: 6, segments: 12 },
      );
      kit.tube(
        [
          [0, 0.16, -0.21],
          [0, 0.29, -0.08],
          [0, 0.3, 0.08],
          [0, 0.16, 0.22],
        ],
        0.014,
        S.iron,
        { sides: 5 },
      );
      kit.torus(0.055, 0.012, S.iron, { at: [0, 0.55, -0.15], rot: [0, Math.PI / 2, 0] }, [5, 14]);
      for (const z of [-0.27, 0.3]) kit.cylinder(0.045, 0.055, 0.03, S.iron, { at: [0, 0, z] }, 10);
    });
}

/** 街灯：みぞのある柱と、六角のガラスの灯り。 */
export function lamp(kit: Kit): void {
  kit.lathe(
    [
      [0, 0],
      [0.21, 0],
      [0.21, 0.07],
      [0.17, 0.1],
      [0.16, 0.24],
      [0.11, 0.3],
      [0.085, 0.5],
      [0.095, 0.53],
      [0.095, 0.57],
      [0.062, 0.62],
      [0.045, 1.6],
      [0.07, 1.64],
      [0.07, 1.68],
      [0.045, 1.72],
      [0.038, 2.1],
      [0.06, 2.14],
      [0.1, 2.2],
      [0.12, 2.24],
    ],
    S.iron,
    {},
    14,
  );
  for (const s of [-1, 1]) {
    kit.tube(
      [
        [0, 1.72, 0],
        [s * 0.13, 1.8, 0],
        [s * 0.2, 1.93, 0],
        [s * 0.13, 1.99, 0],
        [s * 0.1, 1.92, 0],
      ],
      0.011,
      S.iron,
      { sides: 5, segments: 14 },
    );
  }
  const pane = (r0: number, r1: number, y0: number, y1: number) =>
    kit.lathe(
      [
        [r0, y0],
        [r1, y1],
      ],
      { ...S.lamplight, color: '#ffd896' },
      {},
      6,
    );
  pane(0.115, 0.19, 2.27, 2.68);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    kit.tube(
      [
        [Math.sin(a) * 0.122, 2.25, Math.cos(a) * 0.122],
        [Math.sin(a) * 0.2, 2.69, Math.cos(a) * 0.2],
      ],
      0.012,
      S.iron,
      { segments: 1, sides: 4 },
    );
  }
  kit.lathe(
    [
      [0.115, 2.23],
      [0.13, 2.25],
      [0.13, 2.27],
      [0.1, 2.28],
    ],
    S.iron,
    {},
    6,
  );
  kit.lathe(
    [
      [0.2, 2.67],
      [0.24, 2.69],
      [0.23, 2.72],
      [0.12, 2.84],
      [0.06, 2.88],
      [0.05, 2.93],
      [0.02, 2.95],
      [0.02, 3.02],
      [0, 3.04],
    ],
    S.iron,
    {},
    6,
  );
  kit.light([0, 2.48, 0], 1.35, 9);
}

/** 広場のふちの石と、入口までの飛び石。 */
export function paving(kit: Kit): void {
  const count = 118;
  const r = PLAZA_RADIUS + 0.4;
  for (let i = 0; i < count; i++) {
    const width = (Math.PI * 2 * r) / count;
    kit.add(
      bend(
        chamferBox([width * (0.965 + kit.spread(0.01)), 0.17, 0.34 + kit.spread(0.015)], 0.035),
        r,
      ),
      kit.random() < 0.2 ? S.greyStone : S.stone,
      {
        rot: [0, (i / count) * Math.PI * 2, kit.spread(0.012)],
        at: [0, 0.035 + kit.spread(0.012), 0],
      },
    );
  }
  for (const spec of [
    ...portals,
    ...shops.filter((shop) => Math.hypot(shop.x, shop.z) > PLAZA_RADIUS),
  ]) {
    const length = Math.hypot(spec.x, spec.z);
    const [ux, uz] = [spec.x / length, spec.z / length];
    const end = length - spec.body.r - (spec.id === 'trolley' ? 1.9 : 0.5);
    for (let d = PLAZA_RADIUS + 1; d < end; d += 0.78)
      for (const side of [-0.78, 0, 0.78]) {
        const across = side + kit.spread(0.09) + (Math.round(d * 2) % 2 ? 0.14 : -0.14);
        const along = d + kit.spread(0.12) + (side === 0 ? 0.32 : 0);
        if (Math.abs(side) > 0.5 && kit.random() < 0.16) continue;
        flagstone(
          kit,
          [ux * along - uz * across, 0.035, uz * along + ux * across],
          0.33 + kit.random() * 0.08,
        );
      }
  }
}

/** 角のまるい、平たい敷石。 */
function flagstone(kit: Kit, at: Vec, size: number): void {
  const sides = 5 + Math.floor(kit.random() * 2);
  const sharp: number[][] = [];
  for (let i = 0; i < sides; i++) {
    const angle = ((i + kit.spread(0.22)) / sides) * Math.PI * 2;
    const r = size * (1 + kit.spread(0.14));
    sharp.push([Math.cos(angle) * r * 1.12, Math.sin(angle) * r]);
  }
  // 角を落として、すり減った石の丸みにする。
  const top = sharp.flatMap(([x, z], i) =>
    [sharp.at(i - 1)!, sharp[(i + 1) % sides]!].map(([nx, nz]) => [
      x! + (nx! - x!) * 0.24,
      z! + (nz! - z!) * 0.24,
    ]),
  );
  const corners = top.length;
  const position: number[] = [0, 0.045, 0];
  const normal: number[] = [0, 1, 0];
  const uv: number[] = [0, 0];
  const index: number[] = [];
  const rings: [number, number, Vec][] = [
    [0.9, 0.045, [0.1, 1, 0]],
    [1, 0.02, [0.75, 0.65, 0]],
    [1.02, -0.05, [1, 0.1, 0]],
  ];
  for (const [scale, y, [out, up]] of rings)
    for (const [x, z] of top) {
      position.push(x! * scale, y, z! * scale);
      const l = Math.hypot(x!, z!);
      const n = new THREE.Vector3((x! / l) * out, up, (z! / l) * out).normalize();
      normal.push(n.x, n.y, n.z);
      // 横の面は、下へ行くほど外へ広げて貼る（まっすぐ貼ると、模様が縦に伸びる）。
      const reach = scale + (0.045 - y) / l;
      uv.push(x! * reach, z! * reach);
    }
  for (let i = 0; i < corners; i++) {
    const j = (i + 1) % corners;
    index.push(0, 1 + j, 1 + i);
    for (let ring = 0; ring < 2; ring++) {
      const [a, b] = [1 + ring * corners, 1 + (ring + 1) * corners];
      index.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  kit.add(geometry, kit.random() < 0.25 ? S.greyStone : S.stone, {
    at,
    rot: [kit.spread(0.02), kit.random() * 6, kit.spread(0.02)],
  });
}

/** 木の幹：根元が広がり、枝が分かれる（葉は画面のほうで、季節に合わせて茂らせる）。 */
export function trunks(kit: Kit): void {
  const bark: Surface = { layer: 'bark', color: '#8d6f57', rough: 0.95, scale: 1.1, vary: 0.08 };
  for (const tree of trees)
    kit.group(
      {
        at: [tree.x, groundHeight(tree.x, tree.z) - 0.08, tree.z],
        scale: tree.scale,
        rot: [0, tree.x * 3, 0],
      },
      () => {
        const near = Math.hypot(tree.x, tree.z) < 50;
        const height = tree.kind === 1 ? 4.2 : 2.6;
        const sides = near ? 10 : 6;
        const rings = near ? 7 : 4;
        const position: number[] = [];
        const uv: number[] = [];
        const index: number[] = [];
        for (let k = 0; k <= rings; k++) {
          const t = k / rings;
          const lean = Math.sin(t * 2.2 + tree.z) * 0.12 * t;
          for (let i = 0; i <= sides; i++) {
            const angle = (i / sides) * Math.PI * 2;
            const flare = 1 + Math.exp(-t * 9) * (1.1 + Math.sin(angle * 5 + tree.x) * 0.5);
            const r =
              (tree.kind === 1 ? 0.17 : 0.19) * (1 - t * (tree.kind === 1 ? 0.85 : 0.42)) * flare;
            position.push(Math.cos(angle) * r + lean, t * height, Math.sin(angle) * r);
            uv.push((i / sides) * 1.2, t * height);
            if (k < rings && i < sides) {
              const a = k * (sides + 1) + i;
              index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
            }
          }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        kit.add(geometry, bark);
        if (tree.kind !== 1)
          for (let i = 0; i < (near ? 5 : 3); i++) {
            const a = i * 2.4 + tree.x;
            const y = 1.35 + i * 0.24;
            kit.tube(
              [
                [Math.sin(y) * 0.08, y, 0],
                [Math.cos(a) * 0.45, y + 0.5, Math.sin(a) * 0.45],
                [Math.cos(a) * 0.95, y + 0.95, Math.sin(a) * 0.95],
              ],
              0.062 - i * 0.006,
              bark,
              { segments: 4, sides: near ? 6 : 4 },
            );
          }
      },
    );
}

/** 野原のところどころの、石と切り株（ぶつからない大きさ）。 */
export function scatter(kit: Kit): void {
  const grey: Surface = { layer: 'rock', color: '#b3a994', rough: 0.95, scale: 1.2, vary: 0.14 };
  let placed = 0;
  while (placed < 46) {
    const angle = kit.random() * Math.PI * 2;
    const r = 15 + kit.random() ** 0.7 * 42;
    const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
    if (onPath(x, z, 2.6)) continue;
    if ([...portals, ...shops].some((spec) => Math.hypot(spec.x - x, spec.z - z) < 4.6)) continue;
    placed++;
    const size = r > 39 ? 0.3 + kit.random() * 0.75 : 0.1 + kit.random() * 0.13;
    const y = groundHeight(x, z);
    boulder(kit, [x, y + size * 0.12, z], size, r > 39 && r < 50 ? 2 : 1, grey);
    for (let i = 0; i < 2; i++)
      boulder(
        kit,
        [x + kit.spread(size * 1.8), y, z + kit.spread(size * 1.8)],
        size * (0.25 + kit.random() * 0.2),
        r > 39 ? 1 : 0,
        grey,
      );
  }
}

export function placeSquare(kit: Kit, count: (name: string) => void): void {
  fountain(kit);
  count('fountain');
  paving(kit);
  count('paving');
  for (const spec of benches)
    kit.group({ at: [spec.x, 0, spec.z], rot: [0, spec.rotation + Math.PI, 0] }, () => bench(kit));
  count('benches');
  // 街灯は別の部品：カメラのすぐ前に来たときだけ、透かして描く。
  kit.part('lamps', {}, () => {
    lamps.forEach((spec, index) => {
      kit.group({ at: [spec.x, 0, spec.z], rot: [0, index * 0.7, 0] }, () => lamp(kit));
    });
  });
  count('lamps');
  trunks(kit);
  count('trunks');
  scatter(kit);
  count('scatter');
}
