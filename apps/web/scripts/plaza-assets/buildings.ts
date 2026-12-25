import * as THREE from 'three';
import { bend, chamferBox, type Kit, noise3, type Surface, type Vec } from './kit';

/** 使い回す材質。色は、にごらせず、少しだけ日に焼けた感じにそろえる。 */
export const S = {
  plaster: { layer: 'plaster', color: '#f4e8d2', rough: 0.92, scale: 1.7, vary: 0.02 },
  whitewash: { layer: 'plaster', color: '#f6f0e4', rough: 0.88, scale: 1.5, vary: 0.02 },
  timber: { layer: 'timber', color: '#6d4c35', rough: 0.85, scale: 1.1, vary: 0.14 },
  oldTimber: { layer: 'timber', color: '#8c6a4c', rough: 0.9, scale: 1.1, vary: 0.16 },
  wood: { layer: 'wood', color: '#b98254', rough: 0.72, scale: 0.8, vary: 0.13 },
  paleWood: { layer: 'wood', color: '#d3a878', rough: 0.75, scale: 0.8, vary: 0.1 },
  darkWood: { layer: 'wood', color: '#7a4d31', rough: 0.62, scale: 0.8, vary: 0.12 },
  stone: { layer: 'stone', color: '#d9cbb2', rough: 0.9, scale: 1.1, vary: 0.13 },
  greyStone: { layer: 'stone', color: '#aaa196', rough: 0.92, scale: 1.1, vary: 0.15 },
  carved: { layer: 'stone', color: '#e6dcc8', rough: 0.8, scale: 1.4, vary: 0.05 },
  iron: { layer: 'metal', color: '#3b4245', rough: 0.52, metal: 0.65, scale: 0.6, vary: 0.05 },
  steel: { layer: 'metal', color: '#9aa1a6', rough: 0.34, metal: 0.9, scale: 0.6, vary: 0.05 },
  brass: { layer: 'metal', color: '#d9a64a', rough: 0.3, metal: 0.95, scale: 0.6, vary: 0.04 },
  clay: { layer: 'plaster', color: '#c06a48', rough: 0.85, scale: 0.8, vary: 0.14 },
  rope: { layer: 'cloth', color: '#c9a66b', rough: 0.95, scale: 0.15, vary: 0.08 },
  leaf: { layer: 'grass', color: '#6f9a4c', rough: 0.8, scale: 0.7, vary: 0.25 },
  soil: { layer: 'gravel', color: '#6a4a34', rough: 1, scale: 0.7, vary: 0.06 },
  dark: { layer: 'plaster', color: '#2a201b', rough: 1, vary: 0 },
  lamplight: { layer: 'plaster', color: '#ffd38a', rough: 0.4, glow: 1, scale: 3, vary: 0 },
  window: { layer: 'plaster', color: '#ffc877', rough: 0.25, glow: 0.62, scale: 2.4, vary: 0.05 },
} satisfies Record<string, Surface>;

const tinted = (surface: Surface, color: string, extra: Partial<Surface> = {}): Surface => ({
  ...surface,
  color,
  ...extra,
});

const FLOWERS = ['#f4a3bd', '#ffd46e', '#fff6ea', '#c9a8f2', '#f0836a'];

/* 小物 -------------------------------------------------------------------- */

/** 4面ガラスのランタン。上の輪で吊るか、置く。光も一緒に置く。 */
export function lantern(kit: Kit, at: Vec, size = 1, power = 1): void {
  kit.group({ at, scale: size }, () => {
    kit.box([0.2, 0.025, 0.2], S.iron, { at: [0, -0.13, 0] });
    kit.box([0.13, 0.22, 0.13], S.lamplight, {}, { ch: 0.02 });
    for (const x of [-0.08, 0.08])
      for (const z of [-0.08, 0.08]) kit.slab([0.018, 0.26, 0.018], S.iron, { at: [x, 0, z] });
    kit.lathe(
      [
        [0.15, 0.12],
        [0.13, 0.15],
        [0.05, 0.22],
        [0.02, 0.25],
        [0.001, 0.25],
      ],
      S.iron,
      {},
      4,
    );
    kit.torus(0.035, 0.008, S.iron, { at: [0, 0.28, 0] }, [4, 10]);
  });
  kit.light(at, power, 5.5);
}

function barrel(kit: Kit, at: Vec, scale = 1, lid = true): void {
  kit.group({ at, scale, rot: [0, kit.random() * 6, 0] }, () => {
    const staves = 14;
    for (let i = 0; i < staves; i++) {
      const angle = (i / staves) * Math.PI * 2;
      const tone = 0.86 + kit.random() * 0.28;
      const color = new THREE.Color(S.wood.color).multiplyScalar(tone);
      const geometry = new THREE.LatheGeometry(
        [
          [0.235, 0],
          [0.275, 0.17],
          [0.285, 0.31],
          [0.275, 0.45],
          [0.235, 0.62],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        1,
        angle,
        ((Math.PI * 2) / staves) * 0.96,
      );
      const uv = geometry.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.12, uv.getY(k) * 0.62);
      kit.add(geometry, { ...S.wood, color: `#${color.getHexString()}` });
    }
    for (const [y, r] of [
      [0.09, 0.262],
      [0.22, 0.286],
      [0.41, 0.286],
      [0.54, 0.262],
    ] as const)
      kit.lathe(
        [
          [r, y],
          [r + 0.008, y + 0.004],
          [r + 0.008, y + 0.036],
          [r, y + 0.04],
        ],
        S.iron,
        {},
        18,
      );
    if (lid) kit.cylinder(0.235, 0.235, 0.03, S.paleWood, { at: [0, 0.565, 0] }, 16);
  });
}

function crate(kit: Kit, at: Vec, size: Vec, turn = 0): void {
  const [w, h, d] = size;
  kit.group({ at, rot: [0, turn, 0] }, () => {
    kit.slab([w * 0.94, 0.03, d * 0.94], S.paleWood, { at: [0, 0.03, 0] });
    const rows = Math.max(2, Math.round(h / 0.11));
    for (let i = 0; i < rows; i++) {
      const y = (h / rows) * (i + 0.5);
      const t = (h / rows) * 0.84;
      for (const s of [-1, 1]) {
        kit.box(
          [w, t, 0.022],
          S.paleWood,
          { at: [0, y, (s * d) / 2], rot: [0, 0, kit.spread(0.01)] },
          { ch: 0.005 },
        );
        kit.box([0.022, t, d], S.paleWood, { at: [(s * w) / 2, y, 0] }, { ch: 0.005 });
      }
    }
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        kit.slab([0.045, h * 0.98, 0.045], S.wood, {
          at: [x * (w / 2 - 0.03), h / 2, z * (d / 2 - 0.03)],
        });
  });
}

function pot(kit: Kit, at: Vec, scale: number, flower: string): void {
  kit.group({ at, scale, rot: [0, kit.random() * 6, 0] }, () => {
    kit.lathe(
      [
        [0, 0],
        [0.12, 0],
        [0.17, 0.22],
        [0.195, 0.22],
        [0.195, 0.28],
        [0.165, 0.28],
        [0.155, 0.23],
        [0, 0.23],
      ],
      S.clay,
      {},
      16,
    );
    bouquet(kit, [0, 0.24, 0], 0.17, 9, flower);
  });
}

/** 葉のかたまりと、小さな花。 */
export function bouquet(kit: Kit, at: Vec, radius: number, count: number, color: string): void {
  kit.group({ at }, () => {
    for (let i = 0; i < count * 2; i++) {
      const angle = kit.random() * Math.PI * 2;
      const r = Math.sqrt(kit.random()) * radius;
      leafBlade(
        kit,
        [Math.cos(angle) * r, 0, Math.sin(angle) * r],
        0.1 + kit.random() * 0.1,
        angle,
      );
    }
    for (let i = 0; i < count; i++) {
      const angle = i * 2.4;
      const r = Math.sqrt((i + 0.4) / count) * radius;
      blossom(
        kit,
        [Math.cos(angle) * r, 0.12 + kit.random() * 0.09, Math.sin(angle) * r],
        0.04 + kit.random() * 0.018,
        color,
      );
    }
  });
}

function leafBlade(kit: Kit, at: Vec, length: number, yaw: number, lean = 0.5): void {
  const geometry = new THREE.BufferGeometry();
  const w = length * 0.26;
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0, 0, 0, w, length * 0.45, 0.01, 0, length, length * 0.12, -w, length * 0.45, 0.01],
      3,
    ),
  );
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 0.7, 0.7, 0.3, 0.8, 0.5, 0, 1, 0.2, -0.3, 0.8, 0.5], 3),
  );
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([0, 0, w, length * 0.5, 0, length, -w, length * 0.5], 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
  kit.add(geometry, S.leaf, { at, rot: [lean + kit.spread(0.35), yaw, 0] });
}

/** 5枚の花びらと、まんなか。 */
export function blossom(
  kit: Kit,
  at: Vec,
  radius: number,
  color: string,
  rot: Vec = [0, 0, 0],
): void {
  const position: number[] = [0, 0, 0];
  const normal: number[] = [0, 1, 0];
  const tint: number[] = [0.78, 0.74, 0.7];
  const index: number[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const r = radius * (i % 2 ? 1.12 : 0.62);
    position.push(Math.cos(angle) * r, i % 2 ? radius * 0.34 : radius * 0.12, Math.sin(angle) * r);
    normal.push(Math.cos(angle) * 0.3, 0.9, Math.sin(angle) * 0.3);
    tint.push(1, 1, 1);
    index.push(0, ((i + 1) % 10) + 1, i + 1, 0, i + 1, ((i + 1) % 10) + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  geometry.setIndex(index);
  const turn: Vec = [rot[0] + kit.spread(0.4), rot[1] + kit.random() * 6, rot[2] + kit.spread(0.4)];
  kit.add(geometry, { layer: 'cloth', color, rough: 0.8, vary: 0.08 }, { at, rot: turn });
  kit.add(
    new THREE.OctahedronGeometry(radius * 0.26),
    { layer: 'plaster', color: '#f2c14a', vary: 0.05 },
    { at: [at[0], at[1] + radius * 0.14, at[2]] },
  );
}

/** 上が丸い入口の、板張りの扉。左のちょうつがいで開く。 */
function plankDoor(kit: Kit, width: number, height: number, surface: Surface, planks = 6): void {
  const r = width / 2;
  const step = width / planks;
  for (let i = 0; i < planks; i++) {
    const x = -r + step * (i + 0.5);
    const edge = Math.min(Math.abs(x) + step * 0.35, r * 0.98);
    const top = height - r + Math.sqrt(r * r - edge * edge);
    kit.box([step * 0.95, top, 0.06], surface, { at: [r + x, top / 2, 0] }, { ch: 0.008 });
  }
  for (const y of [0.32, height - r + 0.05]) {
    kit.box([width * 0.78, 0.07, 0.02], S.iron, { at: [r * 0.86, y, 0.038] }, { ch: 0.006 });
    for (let i = 0; i < 4; i++)
      kit.sphere(0.016, S.iron, { at: [0.12 + i * width * 0.2, y, 0.05] }, [6, 4]);
  }
}

/** 入口のまわりに積んだ石（両わきの柱石と、上のくさび形の石）。 */
function stoneArch(
  kit: Kit,
  width: number,
  height: number,
  depth: number,
  surface: Surface,
  thick = 0.2,
): void {
  const r = width / 2;
  const spring = height - r;
  const rows = Math.round(spring / 0.27);
  for (const s of [-1, 1])
    for (let i = 0; i < rows; i++) {
      const w = thick + (i % 2 ? 0.05 : 0);
      kit.box(
        [w, spring / rows - 0.012, depth],
        surface,
        { at: [s * (r + w / 2), (spring / rows) * (i + 0.5), 0] },
        { ch: 0.022 },
      );
    }
  const stones = 9;
  for (let i = 0; i < stones; i++) {
    const angle = ((i + 0.5) / stones) * Math.PI;
    const key = i === (stones - 1) / 2;
    const length = thick + (key ? 0.08 : 0);
    kit.box(
      [((r + thick / 2) * Math.PI) / stones - 0.012, length, depth + (key ? 0.04 : 0)],
      surface,
      {
        at: [Math.cos(angle) * (r + length / 2), spring + Math.sin(angle) * (r + length / 2), 0],
        rot: [0, 0, angle - Math.PI / 2],
      },
      { ch: 0.022 },
    );
  }
}

/** 入口の中の、明かりのもれる部屋（奥ほど明るい）。 */
function lobby(
  kit: Kit,
  width: number,
  height: number,
  depth: number,
  glow: Surface,
  back = 0.6,
): void {
  const floor = (w: number, d: number) => new THREE.PlaneGeometry(w, d);
  kit.add(
    floor(width * 1.5, height * 1.1),
    { ...glow, glow: back },
    { at: [0, height * 0.52, -depth] },
  );
  for (const s of [-1, 1])
    kit.add(
      floor(depth, height * 1.1),
      { ...glow, glow: back * 0.45 },
      { at: [(s * width * 1.5) / 2, height * 0.52, -depth / 2], rot: [0, (-s * Math.PI) / 2, 0] },
    );
  kit.add(floor(width * 1.5, depth), tinted(S.wood, '#8a5a38', { glow: back * 0.4 }), {
    at: [0, 0.03, -depth / 2],
    rot: [-Math.PI / 2, 0, 0],
  });
  kit.add(floor(width * 1.5, depth), S.dark, {
    at: [0, height * 1.05, -depth / 2],
    rot: [Math.PI / 2, 0, 0],
  });
}

/** 看板の板（文字は、画面で上から貼る）。 */
function signBoard(
  kit: Kit,
  at: Vec,
  width: number,
  surface: Surface,
  options: { chains?: number; rot?: Vec } = {},
): void {
  const height = width * 0.3125;
  kit.group({ at, rot: options.rot }, () => {
    kit.box([width, height, 0.05], surface, { at: [0, 0, -0.03] }, { ch: 0.012 });
    kit.sign({ at: [0, 0, 0.0] }, width * 0.94);
    for (const s of [-1, 1]) {
      kit.box(
        [width + 0.05, 0.035, 0.07],
        S.timber,
        { at: [0, (s * height) / 2, -0.03] },
        { ch: 0.008 },
      );
      kit.box(
        [0.035, height + 0.03, 0.07],
        S.timber,
        { at: [(s * width) / 2, 0, -0.03] },
        { ch: 0.008 },
      );
      if (options.chains)
        kit.tube(
          [
            [(s * width) / 2.6, height / 2, -0.03],
            [(s * width) / 2.7, height / 2 + options.chains, -0.03],
          ],
          0.01,
          S.iron,
          { segments: 1, sides: 4 },
        );
    }
  });
}

/** 窓：木の枠と十字の桟、奥から明かり。 */
function windowFrame(
  kit: Kit,
  at: Vec,
  size: [number, number],
  rot: Vec = [0, 0, 0],
  shutters?: string,
): void {
  const [w, h] = size;
  kit.group({ at, rot }, () => {
    kit.slab([w, h, 0.02], S.window, { at: [0, 0, 0.005] });
    for (const s of [-1, 1]) {
      kit.box([0.06, h + 0.1, 0.08], S.timber, { at: [(s * w) / 2, 0, 0.03] }, { ch: 0.01 });
      kit.box([w + 0.12, 0.06, 0.1], S.timber, { at: [0, (s * h) / 2, 0.035] }, { ch: 0.01 });
    }
    kit.slab([0.025, h, 0.03], S.timber, { at: [0, 0, 0.03] });
    kit.slab([w, 0.025, 0.03], S.timber, { at: [0, h * 0.08, 0.03] });
    if (shutters)
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++)
          kit.box(
            [w * 0.155, h + 0.04, 0.03],
            tinted(S.wood, shutters, { vary: 0.08 }),
            { at: [s * (w / 2 + 0.07 + w * 0.165 * (i + 0.5)), 0, 0.03] },
            { ch: 0.006 },
          );
  });
}

/* チェッカーの家 ---------------------------------------------------------- */

export function checkersCottage(kit: Kit): void {
  const w = 2.7;
  const d = 2.1;
  const zc = -0.3;
  const front = zc + d / 2;
  const base = 0.34;
  const eave = 2.2;
  const pitch = 0.92;
  const rise = Math.tan(pitch) * (w / 2);

  // 石の土台
  kit.group({ at: [0, 0, zc] }, () => {
    for (const [length, turn, offset, gap] of [
      [w, 0, d / 2, true],
      [w, Math.PI, d / 2, false],
      [d, Math.PI / 2, w / 2, false],
      [d, -Math.PI / 2, w / 2, false],
    ] as const)
      kit.group({ rot: [0, turn, 0] }, () => {
        for (let row = 0; row < 2; row++) {
          let x = -length / 2 - 0.06;
          while (x < length / 2) {
            const stone = Math.min(0.26 + kit.random() * 0.2, length / 2 + 0.08 - x);
            if (!(gap && Math.abs(x + stone / 2) < 0.7))
              kit.box(
                [stone - 0.015, base / 2 - 0.012, 0.2],
                S.greyStone,
                {
                  at: [x + stone / 2, (base / 2) * (row + 0.5), offset - 0.03 + kit.spread(0.012)],
                },
                { ch: 0.03 },
              );
            x += stone;
          }
        }
      });
  });

  // 壁（しっくい）。正面は、入口をあけて3つに分ける。
  const wall = eave - base;
  const wallAt = (x: number, y: number, z: number, size: Vec, seg: Vec) =>
    kit.box(size, S.plaster, { at: [x, y, z] }, { ch: 0.01, seg });
  const opening = 1.36;
  const side = (w - opening) / 2;
  for (const s of [-1, 1]) {
    wallAt(
      s * (opening / 2 + side / 2),
      base + wall / 2,
      front - 0.08,
      [side, wall, 0.14],
      [4, 8, 1],
    );
    wallAt(s * (w / 2 - 0.07), base + wall / 2, zc, [0.14, wall, d - 0.1], [1, 8, 8]);
  }
  wallAt(0, eave - 0.05, front - 0.08, [opening, 0.12, 0.14], [6, 1, 1]);
  wallAt(0, base + wall / 2, zc - d / 2 + 0.08, [w, wall, 0.14], [8, 6, 1]);
  // 切妻（三角の壁）
  for (const z of [front - 0.15, zc - d / 2 + 0.01]) {
    const gable = new THREE.Shape([
      new THREE.Vector2(-w / 2, 0),
      new THREE.Vector2(w / 2, 0),
      new THREE.Vector2(0, rise),
    ]);
    kit.extrude(gable, 0.14, S.plaster, { at: [0, eave, z] }, { bevel: 0 });
  }
  // 木組み
  const beam = (a: [number, number], b: [number, number], z: number, thick = 0.13) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    kit.box(
      [thick, length, 0.09],
      S.timber,
      {
        at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z],
        rot: [0, 0, Math.atan2(a[0] - b[0], b[1] - a[1])],
      },
      { ch: 0.014 },
    );
  };
  for (const z of [front + 0.0, zc - d / 2]) {
    const h = w / 2 - 0.05;
    for (const s of [-1, 1]) {
      beam([s * h, base], [s * h, eave], z, 0.15);
      beam([s * h, eave], [0, eave + rise - 0.06], z, 0.12);
    }
    beam([-h - 0.05, eave], [h + 0.05, eave], z + 0.01, 0.15);
    beam([-0.62, eave + rise * 0.42], [0.62, eave + rise * 0.42], z, 0.1);
    for (const s of [-1, 1]) beam([s * 0.42, eave], [s * 0.42, eave + rise * 0.44], z, 0.09);
    beam([0, eave + rise * 0.72], [0, eave + rise - 0.1], z, 0.1);
  }
  for (const s of [-1, 1]) {
    beam([s * (opening / 2 + 0.14), base], [s * (w / 2 - 0.12), base + 0.95], front, 0.09);
    kit.group({ at: [(s * w) / 2, 0, zc], rot: [0, (s * Math.PI) / 2, 0] }, () => {
      beam([-d / 2, eave], [d / 2, eave], 0, 0.14);
      beam([-d / 2, base + 0.06], [d / 2, base + 0.06], 0, 0.12);
      for (const x of [-d / 2 + 0.05, d / 2 - 0.05]) beam([x, base], [x, eave], 0, 0.14);
      for (const x of [-1, 1]) beam([x * 0.5, base], [x * (d / 2 - 0.1), eave - 0.2], 0, 0.09);
      windowFrame(kit, [0, 1.42, 0.01], [0.62, 0.72]);
      // 窓の下の花の箱
      kit.box([0.86, 0.16, 0.18], S.wood, { at: [0, 0.92, 0.12] }, { ch: 0.012 });
      for (let i = 0; i < 4; i++)
        bouquet(
          kit,
          [-0.3 + i * 0.2, 0.98, 0.13],
          0.09,
          4,
          FLOWERS[(i + (s > 0 ? 2 : 0)) % FLOWERS.length]!,
        );
    });
  }
  // 丸い窓（切妻のまんなか）
  kit.group({ at: [0, eave + rise * 0.26, front - 0.0] }, () => {
    kit.cylinder(0.19, 0.19, 0.03, S.window, { rot: [Math.PI / 2, 0, 0], at: [0, 0, 0] }, 20);
    kit.torus(0.2, 0.035, S.timber, { at: [0, 0, 0.03] }, [6, 24]);
    kit.slab([0.4, 0.022, 0.025], S.timber, { at: [0, 0, 0.035] });
    kit.slab([0.022, 0.4, 0.025], S.timber, { at: [0, 0, 0.035] });
  });

  // 屋根：黒と生成りの瓦を、市松に1枚ずつふく。
  const over = 0.38;
  const slope = (w / 2 + 0.3) / Math.cos(pitch);
  const rows = 12;
  const columns = 12;
  const depth = d + over * 2;
  for (const s of [-1, 1])
    kit.group({ at: [0, eave + rise + 0.09, zc], rot: [0, 0, -s * pitch] }, () => {
      kit.slab([slope, 0.05, depth - 0.06], S.timber, { at: [(s * slope) / 2, -0.06, 0] });
      for (let row = 0; row < rows; row++)
        for (let column = 0; column < columns; column++) {
          const dark = (Math.floor(row / 2) + Math.floor(column / 2)) % 2 === 0;
          const along = (slope / rows) * (row + 0.5);
          kit.slab(
            [slope / rows + 0.05, 0.032, depth / columns - 0.008],
            tinted(S.clay, dark ? '#4a454d' : '#e4d5b9', { vary: 0.16, rough: 0.72 }),
            {
              at: [
                s * along,
                -0.012 + kit.spread(0.004),
                -depth / 2 + (depth / columns) * (column + 0.5),
              ],
              rot: [kit.spread(0.02), 0, s * 0.085],
            },
          );
        }
      // 破風板（はふいた）
      for (const z of [-1, 1])
        kit.box(
          [slope + 0.04, 0.16, 0.05],
          S.timber,
          { at: [(s * slope) / 2, -0.07, (z * depth) / 2] },
          { ch: 0.012 },
        );
    });
  for (let i = 0; i < 9; i++)
    kit.lathe(
      [
        [0.1, 0],
        [0.115, 0.02],
        [0.105, depth / 9 + 0.03],
      ],
      tinted(S.clay, '#5a5058', { vary: 0.12 }),
      { at: [0, eave + rise + 0.05, zc - depth / 2 + (depth / 9) * i], rot: [Math.PI / 2, 0, 0] },
      10,
    );

  // えんとつ
  kit.group({ at: [0.72, 0, zc - 0.45] }, () => {
    kit.box([0.46, 0.09, 0.46], S.carved, { at: [0, 3.98, 0] }, { ch: 0.02 });
    kit.cylinder(0.09, 0.11, 0.24, S.clay, { at: [0, 4.0, 0] }, 12);
  });
  for (let row = 0; row < 9; row++)
    for (const [dx, dz] of [
      [0.09, 0.09],
      [-0.09, 0.09],
      [0.09, -0.09],
      [-0.09, -0.09],
    ] as const)
      kit.box(
        [0.19, 0.135, 0.19],
        S.greyStone,
        { at: [0.72 + dx, 2.65 + row * 0.145, zc - 0.45 + dz] },
        { ch: 0.02 },
      );

  // 入口
  const doorW = 1.0;
  const doorH = 1.86;
  stoneArchAt(kit, front - 0.02, doorW, doorH, 0.24, S.carved);
  // 石の輪と、四角い穴のあいだを、しっくいでふさぐ
  const fill = new THREE.Shape();
  fill.moveTo(-opening / 2, 0.2);
  fill.lineTo(-opening / 2, eave - 0.08);
  fill.lineTo(opening / 2, eave - 0.08);
  fill.lineTo(opening / 2, 0.2);
  fill.lineTo(doorW / 2 + 0.06, 0.2);
  fill.lineTo(doorW / 2 + 0.06, doorH - doorW / 2 + 0.08);
  fill.absarc(0, doorH - doorW / 2 + 0.08, doorW / 2 + 0.06, 0, Math.PI, false);
  fill.lineTo(-doorW / 2 - 0.06, 0.2);
  kit.extrude(fill, 0.1, S.plaster, { at: [0, 0, front - 0.13] }, { bevel: 0, curve: 12 });
  kit.group({ at: [0, 0.08, front - 0.12] }, () =>
    lobby(kit, doorW, doorH, 1.1, tinted(S.window, '#ffb765'), 0.55),
  );
  kit.part('door-checkers', { at: [-doorW / 2, 0.09, front - 0.04] }, () => {
    plankDoor(kit, doorW, doorH - 0.02, tinted(S.darkWood, '#7d4a33'));
    // 扉にはめこんだ、小さな盤
    kit.group({ at: [doorW / 2, 1.02, 0.045] }, () => {
      kit.box([0.5, 0.5, 0.03], S.timber, {}, { ch: 0.008 });
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 4; y++)
          kit.box(
            [0.105, 0.105, 0.02],
            tinted(S.wood, (x + y) % 2 ? '#efdcb8' : '#33272a', { vary: 0.08, rough: 0.5 }),
            { at: [-0.165 + x * 0.11, -0.165 + y * 0.11, 0.014] },
            { ch: 0.006 },
          );
    });
    kit.sphere(0.04, S.brass, { at: [doorW - 0.11, 0.86, 0.075] }, [12, 8]);
    kit.cylinder(
      0.05,
      0.05,
      0.015,
      S.brass,
      { at: [doorW - 0.11, 0.86, 0.03], rot: [Math.PI / 2, 0, 0] },
      14,
    );
  });
  // 石段
  kit.box([1.6, 0.1, 0.62], S.carved, { at: [0, 0.05, front + 0.26] }, { ch: 0.03 });
  kit.box([1.25, 0.08, 0.34], S.carved, { at: [0, 0.13, front + 0.1] }, { ch: 0.025 });

  signBoard(kit, [0, 2.42, front + 0.17], 1.3, tinted(S.wood, '#f1dfbf', { vary: 0.03 }));
  for (const s of [-1, 1])
    kit.tube(
      [
        [s * 0.5, 2.62, front],
        [s * 0.5, 2.68, front + 0.12],
        [s * 0.5, 2.6, front + 0.15],
      ],
      0.012,
      S.iron,
      { sides: 5 },
    );
  lantern(kit, [0.98, 1.72, front + 0.2], 0.95, 1);
  kit.tube(
    [
      [0.98, 1.86, front + 0.02],
      [0.98, 2.02, front + 0.08],
      [0.98, 2.0, front + 0.2],
    ],
    0.014,
    S.iron,
    { sides: 5 },
  );

  // 庭先：樽の机で、だれかの遊びかけ。積んだ大きなコマと、薪。
  barrel(kit, [1.5, 0, front + 0.28], 0.95);
  kit.group({ at: [1.5, 0.585, front + 0.28], rot: [0, 0.4, 0] }, () => {
    kit.box([0.46, 0.035, 0.46], S.darkWood, { at: [0, 0.02, 0] }, { ch: 0.008 });
    for (let x = 0; x < 6; x++)
      for (let z = 0; z < 6; z++)
        kit.slab(
          [0.066, 0.006, 0.066],
          tinted(S.wood, (x + z) % 2 ? '#ecd9b6' : '#4a3230', { vary: 0.06 }),
          { at: [-0.17 + x * 0.068, 0.04, -0.17 + z * 0.068] },
        );
    for (const [x, z, dark] of [
      [0, 1, 0],
      [2, 1, 0],
      [4, 1, 0],
      [1, 4, 1],
      [3, 4, 1],
      [3, 2, 1],
    ] as const)
      kit.cylinder(
        0.025,
        0.027,
        0.016,
        tinted(S.wood, dark ? '#2f2a30' : '#f8ecd4'),
        { at: [-0.17 + x * 0.068, 0.043, -0.17 + z * 0.068] },
        10,
      );
  });
  for (let i = 0; i < 4; i++)
    bigDisc(
      kit,
      [-1.42 + kit.spread(0.03), 0.02 + i * 0.125, front + 0.32 + kit.spread(0.03)],
      [0, i, 0],
      i % 2 === 0,
    );
  bigDisc(kit, [-1.12, 0.29, front + 0.52], [1.2, 0.5, 0], false);
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 6 - row; i++)
      kit.cylinder(
        0.075,
        0.08,
        0.42,
        tinted(S.oldTimber, kit.random() > 0.5 ? '#9b7450' : '#7f5b3f'),
        {
          at: [w / 2 + 0.02, 0.08 + row * 0.14, zc - 0.95 + i * 0.16 + row * 0.08],
          rot: [0, 0, -Math.PI / 2],
        },
        7,
      );
}

function stoneArchAt(
  kit: Kit,
  z: number,
  width: number,
  height: number,
  depth: number,
  surface: Surface,
  thick?: number,
): void {
  kit.group({ at: [0, 0.08, z] }, () => stoneArch(kit, width, height, depth, surface, thick));
}

function bigDisc(kit: Kit, at: Vec, rot: Vec, dark: boolean): void {
  kit.lathe(
    [
      [0, 0],
      [0.27, 0],
      [0.29, 0.02],
      [0.29, 0.1],
      [0.27, 0.12],
      [0.21, 0.12],
      [0.2, 0.105],
      [0.13, 0.105],
      [0.12, 0.12],
      [0, 0.12],
    ],
    tinted(S.wood, dark ? '#38313a' : '#f3e6cd', { rough: 0.5, vary: 0.04 }),
    { at, rot },
    24,
  );
}

/* チェスの塔 -------------------------------------------------------------- */

export function chessTower(kit: Kit): void {
  const zc = -0.3;
  const radius = (y: number) => 1.36 - Math.min(1, y / 3) * 0.13 + Math.max(0, 0.35 - y) * 0.35;
  const courses = 13;
  const h = 3.25 / courses;
  const doorW = 1.0;
  const doorH = 1.8;
  kit.group({ at: [0, 0, zc] }, () => {
    kit.lathe(
      [
        [1.25, 0],
        [1.18, 3.3],
      ],
      S.greyStone,
      {},
      32,
    );
    for (let row = 0; row < courses; row++) {
      const y = row * h;
      const r = radius(y + h / 2);
      const count = 15;
      for (let i = 0; i < count; i++) {
        const angle = ((i + (row % 2) * 0.5) / count) * Math.PI * 2;
        const across = Math.atan2(Math.sin(angle), Math.cos(angle)) * r;
        if (Math.abs(across) < doorW / 2 + 0.3 && y < doorH + 0.05) continue;
        const width = ((Math.PI * 2 * r) / count) * (0.965 + kit.spread(0.01));
        const block = bend(chamferBox([width, h - 0.014, 0.2], 0.028, [2, 1, 1]), r - 0.08);
        kit.add(block, kit.random() < 0.18 ? S.greyStone : S.stone, {
          rot: [0, angle, 0],
          scale: 1 + kit.spread(0.006),
        });
      }
      // 入口の両わきの半端な石
      if (y < doorH + 0.05)
        for (const s of [-1, 1]) {
          const angle = (s * (doorW / 2 + 0.34)) / r;
          kit.add(bend(chamferBox([0.42, h - 0.014, 0.18], 0.028, [2, 1, 1]), r - 0.09), S.stone, {
            rot: [0, angle, 0],
          });
        }
    }
    // 上のせり出しと、狭間（さま）
    for (let i = 0; i < 20; i++)
      kit.group({ rot: [0, (i / 20) * Math.PI * 2, 0] }, () => {
        kit.box([0.15, 0.24, 0.24], S.carved, { at: [0, 3.24, 1.28] }, { ch: 0.03 });
        kit.box([0.13, 0.12, 0.34], S.carved, { at: [0, 3.36, 1.3] }, { ch: 0.03 });
      });
    kit.lathe(
      [
        [1.1, 3.4],
        [1.5, 3.4],
        [1.54, 3.44],
        [1.54, 3.54],
        [1.5, 3.58],
        [1.1, 3.58],
      ],
      S.carved,
      {},
      40,
    );
    for (let i = 0; i < 10; i++) {
      kit.add(bend(chamferBox([0.52, 0.42, 0.24], 0.03, [2, 1, 1]), 1.38), S.stone, {
        rot: [0, (i / 10) * Math.PI * 2, 0],
        at: [0, 3.79, 0],
      });
      kit.add(bend(chamferBox([0.6, 0.07, 0.3], 0.02, [2, 1, 1]), 1.38), S.carved, {
        rot: [0, (i / 10) * Math.PI * 2, 0],
        at: [0, 4.03, 0],
      });
      kit.add(bend(chamferBox([0.36, 0.13, 0.2], 0.02, [2, 1, 1]), 1.38), S.stone, {
        rot: [0, ((i + 0.5) / 10) * Math.PI * 2, 0],
        at: [0, 3.64, 0],
      });
    }
    // 細い窓
    for (const [angle, y] of [
      [0.85, 2.05],
      [-0.85, 2.5],
      [2.3, 1.7],
      [-2.3, 2.1],
    ] as const)
      kit.group({ rot: [0, angle, 0] }, () => {
        kit.box([0.34, 0.74, 0.16], S.carved, { at: [0, y, 1.24] }, { ch: 0.03 });
        kit.slab([0.13, 0.54, 0.02], S.window, { at: [0, y, 1.325] });
        kit.slab([0.14, 0.02, 0.03], S.iron, { at: [0, y + 0.04, 1.33] });
      });
    // 旗ざおと旗
    kit.cylinder(0.025, 0.035, 1.5, S.timber, { at: [0, 3.55, 0] }, 8);
    kit.sphere(0.055, S.brass, { at: [0, 5.08, 0] }, [10, 8]);
  });

  const front = zc + 1.3;
  stoneArchAt(kit, front - 0.05, doorW, doorH, 0.34, S.carved, 0.22);
  kit.group({ at: [0, 0.08, front - 0.14] }, () =>
    lobby(kit, doorW, doorH, 0.9, tinted(S.window, '#ffbb70'), 0.5),
  );
  kit.part('door-chess', { at: [-doorW / 2, 0.09, front - 0.1] }, () => {
    plankDoor(kit, doorW, doorH - 0.02, tinted(S.darkWood, '#5c4034'));
    kit.torus(0.075, 0.013, S.brass, { at: [doorW - 0.17, 0.8, 0.075] }, [6, 18]);
    kit.sphere(0.028, S.brass, { at: [doorW - 0.17, 0.87, 0.06] }, [8, 6]);
    for (let i = 0; i < 5; i++)
      kit.sphere(0.02, S.iron, { at: [doorW * (0.16 + i * 0.17), 1.05, 0.04] }, [6, 4]);
  });

  // たれ幕（金の王冠）。上の辺をとめて、風でゆれる。
  for (const s of [-1, 1])
    kit.group({ at: [s * 0.98, 3.12, zc + 1.02], rot: [0, s * 0.74, 0] }, () => {
      kit.cylinder(
        0.018,
        0.018,
        0.56,
        S.brass,
        { at: [0.28, 0.02, 0.05], rot: [0, 0, Math.PI / 2] },
        8,
      );
      const cloth: Surface = {
        layer: 'cloth',
        color: s < 0 ? '#8e3040' : '#2f4a72',
        rough: 0.9,
        scale: 0.35,
        vary: 0.03,
        sway: 0.5,
      };
      kit.add(banner(0.46, 1.35), cloth, { at: [0, 0, 0.07] });
      kit.add(
        crown(0.2),
        { layer: 'cloth', color: '#e6bb57', rough: 0.6, scale: 0.3, sway: 0.22 },
        { at: [0, -0.62, 0.085] },
      );
    });
  // 旗（塔の上）
  kit.part('flag-chess', { at: [0, 4.86, zc] }, () => {
    const flag = new THREE.PlaneGeometry(0.95, 0.5, 12, 3).translate(0.5, -0.14, 0);
    kit.add(flag, { layer: 'cloth', color: '#b8404a', rough: 0.9, scale: 0.35, vary: 0 });
  });

  signBoard(kit, [0, 2.36, front + 0.12], 1.2, tinted(S.wood, '#f1dfbf', { vary: 0.03 }));
  for (const s of [-1, 1]) lantern(kit, [s * 0.86, 1.62, front + 0.12], 0.85, 0.7);

  // 市松の石畳
  for (let x = 0; x < 4; x++)
    for (let z = 0; z < 3; z++)
      kit.box(
        [0.52, 0.1, 0.52],
        tinted(S.carved, (x + z) % 2 ? '#ece0c8' : '#7d6353', { vary: 0.07 }),
        { at: [-0.8 + x * 0.535, 0.045 + kit.spread(0.006), front + 0.45 + z * 0.535] },
        { ch: 0.022 },
      );

  // 台座にのせた、ナイト（黒）とポーン（白）
  for (const [x, knight] of [
    [-1.62, true],
    [1.62, false],
  ] as const)
    kit.group({ at: [x, 0, front - 0.12], rot: [0, -x * 0.25, 0] }, () => {
      kit.box([0.66, 0.12, 0.66], S.carved, { at: [0, 0.06, 0] }, { ch: 0.03 });
      kit.box([0.52, 0.2, 0.52], S.stone, { at: [0, 0.21, 0] }, { ch: 0.03 });
      kit.group({ at: [0, 0.31, 0], scale: 1.12 }, () => statue(kit, knight));
    });
  // 塔を登る、つた
  for (let i = 0; i < 230; i++) {
    const t = kit.random() ** 1.5;
    const angle = 1.9 + Math.sin(t * 5) * 0.28 + kit.spread(0.55) * (1.1 - t);
    const y = 0.05 + t * 2.7;
    const r = radius(y) + 0.045;
    leafBlade(
      kit,
      [Math.sin(angle) * r, y, zc + Math.cos(angle) * r],
      0.13 + kit.random() * 0.07,
      angle + kit.spread(0.5),
      1.1,
    );
  }
}

function banner(width: number, height: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, 4, 8).translate(0, -height / 2, 0);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    // すそは三角、横に少しひだ。
    if (y < -height + 0.01) position.setY(i, -height + (Math.abs(x) / width) * 0.32);
    position.setZ(i, Math.sin(x * 14) * 0.012);
    (geometry.attributes.uv as THREE.BufferAttribute).setXY(i, x, y);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function crown(size: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(
    (
      [
        [-1, -0.7],
        [1, -0.7],
        [1.15, 0.7],
        [0.5, 0],
        [0, 1],
        [-0.5, 0],
        [-1.15, 0.7],
      ] as const
    ).map(([x, y]) => new THREE.Vector2(x * size * 0.6, y * size * 0.6)),
  );
  return new THREE.ShapeGeometry(shape);
}

function statue(kit: Kit, knight: boolean): void {
  const surface: Surface = knight
    ? { layer: 'stone', color: '#4b434c', rough: 0.42, scale: 1.6, vary: 0 }
    : { layer: 'stone', color: '#f5eddd', rough: 0.45, scale: 1.6, vary: 0 };
  kit.lathe(
    [
      [0, 0],
      [0.25, 0],
      [0.26, 0.03],
      [0.26, 0.08],
      [0.22, 0.11],
      [0.225, 0.14],
      [0.17, 0.19],
    ],
    surface,
    {},
    28,
  );
  if (!knight) {
    kit.lathe(
      [
        [0.17, 0.19],
        [0.12, 0.3],
        [0.095, 0.45],
        [0.1, 0.53],
        [0.165, 0.555],
        [0.165, 0.585],
        [0.1, 0.61],
        [0.08, 0.63],
      ],
      surface,
      {},
      28,
    );
    kit.sphere(0.155, surface, { at: [0, 0.75, 0] }, [22, 16]);
    return;
  }
  kit.lathe(
    [
      [0.17, 0.19],
      [0.15, 0.25],
      [0.001, 0.27],
    ],
    surface,
    {},
    28,
  );
  // 馬の横顔を、厚みをつけて抜く
  const outline = (
    [
      [-0.15, 0],
      [0.15, 0],
      [0.14, 0.12],
      [0.08, 0.22],
      [0.09, 0.3],
      [0.17, 0.27],
      [0.25, 0.27],
      [0.27, 0.33],
      [0.2, 0.42],
      [0.13, 0.52],
      [0.09, 0.59],
      [0.07, 0.67],
      [0.03, 0.6],
      [-0.06, 0.57],
      [-0.13, 0.48],
      [-0.17, 0.34],
      [-0.18, 0.16],
    ] as const
  ).map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  shape.moveTo(outline[0]!.x, outline[0]!.y);
  shape.lineTo(outline[1]!.x, outline[1]!.y);
  shape.splineThru(outline.slice(2, 12));
  shape.splineThru(outline.slice(12));
  shape.closePath();
  const head = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.045,
    bevelOffset: -0.03,
    bevelSegments: 3,
    curveSegments: 5,
  }).translate(0, 0, -0.04);
  kit.add(head, surface, { at: [0, 0.22, 0], rot: [0, -Math.PI / 2, 0] });
  for (let i = 0; i < 6; i++)
    kit.box(
      [0.05, 0.1, 0.06],
      surface,
      { at: [0, 0.4 + i * 0.075, -0.17 + Math.max(0, i - 2) * 0.03], rot: [-0.4 + i * 0.12, 0, 0] },
      { ch: 0.015 },
    );
  for (const s of [-1, 1]) kit.sphere(0.018, S.brass, { at: [s * 0.095, 0.65, 0.1] }, [8, 6]);
}

/* トロッコの坑道 ---------------------------------------------------------- */

export function mine(kit: Kit): void {
  // 岩山。前だけ切り立たせ、上には苔。
  const geometry = new THREE.IcosahedronGeometry(1, 15);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const deform = (v: THREE.Vector3): THREE.Vector3 => {
    const n = v.clone().normalize();
    const ridge = 1 - Math.abs(noise3(n.x * 2.1 + 4, n.y * 2.4, n.z * 2.1));
    const ledge = Math.floor((n.y + noise3(n.x * 3, 1, n.z * 3) * 0.16) * 5) / 5;
    const r =
      0.86 +
      ridge * 0.2 +
      noise3(n.x * 5, n.y * 5, n.z * 5 + 9) * 0.07 +
      noise3(n.x * 11, n.y * 11, n.z * 11) * 0.028;
    const out = new THREE.Vector3(
      n.x * 3.55 * r,
      (n.y * 0.75 + ledge * 0.25) * 3.35 * r,
      -1.15 + n.z * 2.95 * r,
    );
    if (out.z > 1.35) out.z = 1.35 + (out.z - 1.35) * 0.22;
    return out;
  };
  const kept: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const tri = [0, 1, 2].map((k) => deform(p.fromBufferAttribute(position, i + k)));
    if (tri.every((v) => v.y < -0.15)) continue;
    if (tri.some((v) => Math.abs(v.x) < 1.28 && v.y < 2.32 && v.z > 0)) continue;
    for (const v of tri) kept.push(v.x, v.y, v.z);
  }
  const rock = new THREE.BufferGeometry();
  rock.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  const smooth = mergeSmooth(rock);
  const at = smooth.attributes.position as THREE.BufferAttribute;
  const nn = smooth.attributes.normal as THREE.BufferAttribute;
  const tint = new Float32Array(at.count * 3);
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const moss =
      THREE.MathUtils.smoothstep(nn.getY(i) + noise3(x * 1.4, y * 1.4, z * 1.4) * 0.45, 0.5, 0.85) *
      THREE.MathUtils.smoothstep(y, 0.5, 1.6);
    const crack = 0.82 + noise3(x * 2.6, y * 4, z * 2.6) * 0.22;
    tint.set(
      [crack * (1 - moss * 0.5), crack * (1 - moss * 0.06), crack * (1 - moss * 0.62)],
      i * 3,
    );
    uv.set([x + z * 0.8, y + z * 0.3], i * 2);
  }
  smooth.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  smooth.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  kit.add(smooth, { layer: 'rock', color: '#c2ab8c', rough: 0.95, scale: 1.9, vary: 0 });

  // 坑道：でこぼこの岩のトンネルと、奥の明かり
  const tunnel = new THREE.CylinderGeometry(1.12, 1.18, 3.1, 18, 7, true, 0, Math.PI)
    .rotateZ(Math.PI / 2)
    .rotateY(Math.PI / 2);
  const tp = tunnel.attributes.position as THREE.BufferAttribute;
  const tn = tunnel.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const v = p.fromBufferAttribute(tp, i);
    const r = 1 + noise3(v.x * 2, v.y * 2, v.z * 2) * 0.1;
    tp.setXYZ(i, v.x * r, Math.max(0, Math.abs(v.y)) * r * 1.85, v.z);
    tn.setXYZ(i, -tn.getX(i), -Math.abs(tn.getY(i)), 0);
  }
  const ti = tunnel.index!;
  for (let i = 0; i < ti.count; i += 3) {
    const b = ti.getX(i + 1);
    ti.setX(i + 1, ti.getX(i + 2));
    ti.setX(i + 2, b);
  }
  kit.add(
    tunnel,
    { layer: 'rock', color: '#8f7663', rough: 1, scale: 1.4, vary: 0 },
    { at: [0, 0, 0.1] },
  );
  kit.add(
    new THREE.CircleGeometry(1.6, 20),
    { layer: 'rock', color: '#ff8a3c', rough: 1, glow: 0.85, scale: 1.6 },
    { at: [0, 0.75, -1.42] },
  );
  kit.add(new THREE.PlaneGeometry(2.4, 3.2), tinted(S.soil, '#6b4b38', { glow: 0.14 }), {
    at: [0, 0.02, 0.1],
    rot: [-Math.PI / 2, 0, 0],
  });
  for (const [z, size] of [
    [1.66, 1],
    [0.55, 0.92],
    [-0.55, 0.88],
  ] as const)
    kit.group({ at: [0, 0, z], scale: [size, size, 1] }, () => {
      for (const s of [-1, 1]) {
        kit.box(
          [0.26, 2.2, 0.28],
          S.timber,
          { at: [s * 1.17, 1.1, 0], rot: [0, 0, s * 0.045] },
          { ch: 0.025, seg: [1, 4, 1] },
        );
        kit.box(
          [0.14, 0.75, 0.16],
          S.timber,
          { at: [s * 0.88, 1.98, 0], rot: [0, 0, s * 0.8] },
          { ch: 0.02 },
        );
        kit.box([0.34, 0.12, 0.36], S.greyStone, { at: [s * 1.21, 0.06, 0] }, { ch: 0.03 });
        kit.box(
          [0.29, 0.06, 0.31],
          S.iron,
          { at: [s * 1.13, 1.98, 0], rot: [0, 0, s * 0.045] },
          { ch: 0.006 },
        );
      }
      kit.box(
        [2.95, 0.3, 0.34],
        S.timber,
        { at: [0, 2.32, 0], rot: [0, 0, 0.012] },
        { ch: 0.03, seg: [6, 1, 1] },
      );
      for (const x of [-1.1, 1.1])
        for (const y of [2.25, 2.39]) kit.sphere(0.03, S.iron, { at: [x, y, 0.175] }, [7, 5]);
    });
  // 入口のまわりの、くずれた岩
  for (let i = 0; i < 30; i++) {
    const s = i % 2 ? 1 : -1;
    const size = 0.12 + kit.random() ** 2 * 0.36;
    boulder(kit, [s * (1.5 + kit.random() * 1.0), size * 0.35, 1.45 + kit.random() * 0.8], size);
  }
  signBoard(kit, [0, 2.95, 1.9], 1.6, tinted(S.darkWood, '#4a3022', { vary: 0.04 }), {
    rot: [0.06, 0, -0.02],
  });
  for (const s of [-1, 1])
    kit.box([0.08, 0.7, 0.07], S.timber, { at: [s * 0.62, 2.75, 1.8] }, { ch: 0.01 });

  // 線路
  const track = [-1.4, 6];
  for (let z = track[0]! + 0.2; z < track[1]!; z += 0.46)
    kit.box(
      [1.28 + kit.spread(0.06), 0.09, 0.2],
      S.oldTimber,
      { at: [kit.spread(0.02), 0.045, z], rot: [0, kit.spread(0.04), 0] },
      { ch: 0.015 },
    );
  for (const s of [-1, 1]) {
    const length = track[1]! - track[0]!;
    const mid = (track[0]! + track[1]!) / 2;
    kit.box(
      [0.11, 0.02, length],
      S.iron,
      { at: [s * 0.45, 0.1, mid] },
      { ch: 0.004, seg: [1, 1, 12] },
    );
    kit.box(
      [0.025, 0.07, length],
      S.iron,
      { at: [s * 0.45, 0.135, mid] },
      { ch: 0.004, seg: [1, 1, 12] },
    );
    kit.box(
      [0.06, 0.028, length],
      S.steel,
      { at: [s * 0.45, 0.175, mid] },
      { ch: 0.008, seg: [1, 1, 12] },
    );
    kit.box([0.16, 0.16, 0.16], S.timber, { at: [s * 0.45, 0.2, track[1]! + 0.02] }, { ch: 0.02 });
  }
  kit.box([1.3, 0.16, 0.16], S.timber, { at: [0, 0.34, track[1]! + 0.02] }, { ch: 0.02 });
  for (let i = 0; i < 150; i++) {
    const size = 0.035 + kit.random() * 0.05;
    boulder(kit, [kit.spread(0.95), size * 0.3, 1.5 + kit.random() * 4.4], size, 0);
  }

  cart(kit, [0, 0.19, 2.75]);

  // ランタンの柱、樽、つるはし
  for (const s of [-1, 1])
    kit.group({ at: [s * 1.78, 0, 2.3] }, () => {
      kit.box(
        [0.13, 1.75, 0.13],
        S.oldTimber,
        { at: [0, 0.87, 0], rot: [0, s * 0.3, 0] },
        { ch: 0.02 },
      );
      kit.box([0.46, 0.08, 0.08], S.oldTimber, { at: [-s * 0.14, 1.62, 0] }, { ch: 0.014 });
      lantern(kit, [-s * 0.3, 1.32, 0], 1.05, 1.1);
    });
  kit.light([0, 0.8, 1.2], 2.6, 6.5, true);
  barrel(kit, [-1.95, 0, 1.75], 1);
  barrel(kit, [-2.35, 0, 2.15], 0.85);
  crate(kit, [2.1, 0, 1.75], [0.62, 0.42, 0.46], 0.3);
  for (let i = 0; i < 9; i++)
    crystal(kit, [2.1 + kit.spread(0.2), 0.36, 1.75 + kit.spread(0.12)], 0.14 + kit.random() * 0.1);
  kit.group({ at: [-1.62, 0, 2.02], rot: [-0.22, 0.4, 0.12] }, () => {
    kit.cylinder(0.02, 0.026, 0.95, S.paleWood, {}, 8);
    kit.tube(
      [
        [-0.3, 0.8, 0],
        [-0.12, 0.9, 0],
        [0.12, 0.9, 0],
        [0.3, 0.8, 0],
      ],
      0.026,
      S.steel,
      { sides: 6 },
    );
  });
  // 岩から顔を出した、水晶
  for (const [x, y, z] of [
    [-2.35, 0.55, 1.3],
    [2.6, 0.75, 0.95],
    [-2.0, 1.35, 1.15],
  ] as const)
    for (let i = 0; i < 5; i++)
      crystal(
        kit,
        [x + kit.spread(0.16), y + kit.spread(0.06), z + kit.spread(0.1)],
        0.18 + kit.random() * 0.2,
      );
}

function mergeSmooth(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  const points: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 1000))
      .join();
    let at = seen.get(key);
    if (at === undefined) {
      at = points.length / 3;
      seen.set(key, at);
      points.push(position.getX(i), position.getY(i), position.getZ(i));
    }
    index.push(at);
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  merged.setIndex(index);
  merged.computeVertexNormals();
  return merged;
}

/** ごろんとした石。 */
export function boulder(
  kit: Kit,
  at: Vec,
  size: number,
  detail = 1,
  surface: Surface = { layer: 'rock', color: '#b8a48a', rough: 0.95, scale: 1.1, vary: 0.18 },
): void {
  const geometry = mergeSmooth(new THREE.IcosahedronGeometry(1, detail));
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const seed = kit.random() * 50;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(position, i);
    const r = 0.86 + noise3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3) * 0.34;
    position.setXYZ(i, v.x * r * 1.15, v.y * r * 0.78, v.z * r);
    uv.set([(v.x + v.z) * size, (v.y + v.z * 0.5) * size], i * 2);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  kit.add(geometry, surface, { at, scale: size, rot: [0, kit.random() * 6, kit.spread(0.2)] });
}

function crystal(kit: Kit, at: Vec, length: number): void {
  const colors = ['#8fd8e8', '#b79cf0', '#f3b6d8'];
  const geometry = new THREE.CylinderGeometry(
    length * 0.12,
    length * 0.2,
    length,
    6,
  ).toNonIndexed();
  const tip = new THREE.ConeGeometry(length * 0.12, length * 0.3, 6)
    .translate(0, length * 0.65, 0)
    .toNonIndexed();
  for (const part of [geometry, tip]) {
    part.computeVertexNormals();
    kit.add(
      part,
      {
        layer: 'plaster',
        color: colors[Math.floor(kit.random() * 3)]!,
        rough: 0.12,
        glow: 0.16,
        scale: 0.7,
        vary: 0.1,
      },
      { at, rot: [kit.spread(0.7), kit.random() * 6, kit.spread(0.7)] },
    );
  }
}

/** 板と鉄の帯でできたトロッコ。中には、光る石。 */
function cart(kit: Kit, at: Vec): void {
  kit.group({ at }, () => {
    const [w, l] = [0.98, 1.36];
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y = 0.26 + i * 0.15;
        const flare = i * 0.022;
        kit.box(
          [0.05, 0.142, l + flare * 2],
          tinted(S.wood, '#a5543a', { vary: 0.16, rough: 0.7 }),
          { at: [s * (w / 2 + flare), y, 0], rot: [0, 0, -s * 0.12] },
          { ch: 0.012 },
        );
        kit.box(
          [w + flare * 2, 0.142, 0.05],
          tinted(S.wood, '#a5543a', { vary: 0.16, rough: 0.7 }),
          { at: [0, y, s * (l / 2 + flare)], rot: [s * 0.12, 0, 0] },
          { ch: 0.012 },
        );
      }
      for (const z of [-0.42, 0.42]) {
        kit.box(
          [0.02, 0.62, 0.07],
          S.iron,
          { at: [s * (w / 2 + 0.07), 0.5, z], rot: [0, 0, -s * 0.13] },
          { ch: 0.005 },
        );
        for (const y of [0.3, 0.5, 0.7])
          kit.sphere(0.018, S.iron, { at: [s * (w / 2 + 0.06 + (y - 0.3) * 0.12), y, z] }, [6, 4]);
      }
      for (const x of [-0.3, 0.3])
        kit.box(
          [0.07, 0.62, 0.02],
          S.iron,
          { at: [x, 0.5, s * (l / 2 + 0.07)], rot: [s * 0.13, 0, 0] },
          { ch: 0.005 },
        );
      kit.box(
        [0.08, 0.05, l + 0.22],
        S.iron,
        { at: [s * (w / 2 + 0.085), 0.82, 0] },
        { ch: 0.012 },
      );
      kit.box(
        [w + 0.25, 0.05, 0.08],
        S.iron,
        { at: [0, 0.82, s * (l / 2 + 0.085)] },
        { ch: 0.012 },
      );
      kit.box([0.09, 0.1, l], S.timber, { at: [s * 0.32, 0.14, 0] }, { ch: 0.015 });
      // 車輪
      for (const z of [-0.42, 0.42])
        kit.group({ at: [s * 0.45, 0.155, z], rot: [0, 0, Math.PI / 2] }, () => {
          kit.lathe(
            [
              [0.12, -0.03],
              [0.17, -0.03],
              [0.17, 0.02],
              [0.195, 0.025],
              [0.195, 0.045],
              [0.12, 0.045],
            ],
            S.iron,
            {},
            20,
          );
          kit.cylinder(0.04, 0.05, 0.1, S.steel, { at: [0, -0.05, 0] }, 10);
          for (let i = 0; i < 5; i++)
            kit.slab([0.028, 0.026, 0.3], S.iron, { rot: [0, (i / 5) * Math.PI, 0] });
        });
    }
    kit.slab([w, 0.05, l], S.timber, { at: [0, 0.2, 0] });
    for (let i = 0; i < 26; i++) {
      const size = 0.1 + kit.random() * 0.09;
      boulder(kit, [kit.spread(0.36), 0.68 + kit.random() * 0.14, kit.spread(0.54)], size, 1);
    }
    for (let i = 0; i < 9; i++)
      crystal(kit, [kit.spread(0.32), 0.82, kit.spread(0.5)], 0.14 + kit.random() * 0.13);
    for (const s of [-1, 1])
      kit.torus(0.05, 0.014, S.steel, { at: [0, 0.3, s * (l / 2 + 0.13)] }, [5, 12]);
  });
}

/* 花壇のアーチ ------------------------------------------------------------ */

export function gardenArch(kit: Kit): void {
  const r = 1.08;
  const spring = 1.5;
  for (const z of [-0.3, 0.3])
    for (const s of [-1, 1]) {
      kit.box([0.12, spring, 0.12], S.whitewash, { at: [s * r, spring / 2, z] }, { ch: 0.016 });
      kit.box([0.2, 0.12, 0.2], S.stone, { at: [s * r, 0.06, z] }, { ch: 0.025 });
    }
  const steps = 13;
  for (const z of [-0.3, 0.3])
    for (let i = 0; i < steps; i++) {
      const a = ((i + 0.5) / steps) * Math.PI;
      kit.box(
        [0.1, (Math.PI * r) / steps + 0.015, 0.09],
        S.whitewash,
        { at: [Math.cos(a) * r, spring + Math.sin(a) * r, z], rot: [0, 0, a] },
        { ch: 0.012 },
      );
    }
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    kit.box(
      [0.05, 0.05, 0.72],
      S.whitewash,
      { at: [Math.cos(a) * (r + 0.05), spring + Math.sin(a) * (r + 0.05), 0], rot: [0, 0, a] },
      { ch: 0.01 },
    );
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++)
      kit.box([0.04, 0.04, 0.64], S.whitewash, { at: [s * r, 0.3 + i * 0.27, 0] }, { ch: 0.008 });
    for (const [a, b] of [
      [0.25, 1],
      [0.75, 0.6],
      [1.1, 0.5],
    ] as const)
      kit.box(
        [0.03, 0.75, 0.03],
        S.whitewash,
        { at: [s * r, a + 0.3, 0], rot: [b * 0.9, 0, 0] },
        { ch: 0.006 },
      );
  }
  // つるばら：葉の茂みと、花
  const along = (t: number): [number, number, number] => {
    const side = spring / (spring * 2 + Math.PI * r);
    if (t < side) return [r, (t / side) * spring, 0];
    if (t > 1 - side) return [-r, ((1 - t) / side) * spring, 0];
    const a = ((t - side) / (1 - side * 2)) * Math.PI;
    return [Math.cos(a) * r, spring + Math.sin(a) * r, a];
  };
  for (let i = 0; i < 640; i++) {
    const t = kit.random();
    const [x, y] = along(t);
    const bulge = 0.2 + noise3(t * 14, 2, 3) * 0.1;
    const angle = kit.random() * Math.PI * 2;
    leafBlade(
      kit,
      [
        x + Math.cos(angle) * bulge * 0.9,
        y + kit.spread(bulge),
        Math.sin(angle) * (0.32 + bulge * 0.6),
      ],
      0.13 + kit.random() * 0.08,
      Math.PI / 2 - angle,
      0.9,
    );
  }
  const roses = ['#f2a0b4', '#f7c6cf', '#fff1e6', '#e8798f', '#ffd9a8'];
  for (let i = 0; i < 74; i++) {
    const t = (i + kit.random()) / 74;
    const [x, y] = along(t);
    const front = i % 3 !== 0;
    const angle = front ? kit.spread(1.1) : Math.PI + kit.spread(1.1);
    rose(
      kit,
      [x + Math.sin(angle) * 0.2, y + kit.spread(0.16), Math.cos(angle) * 0.47],
      0.075 + kit.random() * 0.035,
      roses[i % roses.length]!,
      angle,
    );
  }
  // 両わきの花壇
  for (const s of [-1, 1])
    kit.group({ at: [s * 1.78, 0, 0.75] }, () => {
      for (const z of [-0.3, 0.3])
        kit.box([0.9, 0.26, 0.06], S.oldTimber, { at: [0, 0.13, z] }, { ch: 0.012 });
      for (const x of [-0.45, 0.45])
        kit.box([0.06, 0.28, 0.66], S.oldTimber, { at: [x, 0.14, 0] }, { ch: 0.012 });
      kit.slab([0.84, 0.04, 0.54], S.soil, { at: [0, 0.2, 0] });
      for (let i = 0; i < 5; i++)
        bouquet(
          kit,
          [-0.3 + i * 0.15, 0.22, kit.spread(0.1)],
          0.13,
          5,
          FLOWERS[(i + (s > 0 ? 1 : 3)) % FLOWERS.length]!,
        );
    });
  pot(kit, [-1.42, 0, 1.35], 1.1, '#f0836a');
  pot(kit, [-1.82, 0, 1.45], 0.85, '#ffd46e');
  pot(kit, [1.34, 0, 1.32], 0.95, '#c9a8f2');
  // じょうろ
  kit.group({ at: [-1.42, 0, 1.78], rot: [0, 0.9, 0] }, () => {
    const tin = tinted(S.steel, '#8fb0a8', { rough: 0.45, metal: 0.6 });
    kit.lathe(
      [
        [0, 0],
        [0.12, 0],
        [0.12, 0.2],
        [0.1, 0.22],
        [0.09, 0.22],
        [0.09, 0.16],
        [0, 0.16],
      ],
      tin,
      {},
      18,
    );
    kit.tube(
      [
        [0.1, 0.06, 0],
        [0.22, 0.14, 0],
        [0.32, 0.26, 0],
      ],
      0.02,
      tin,
      { sides: 6 },
    );
    kit.lathe(
      [
        [0.02, 0],
        [0.045, 0.05],
        [0, 0.055],
      ],
      tin,
      { at: [0.31, 0.24, 0], rot: [0, 0, -0.7] },
      10,
    );
    kit.tube(
      [
        [-0.1, 0.04, 0],
        [-0.2, 0.12, 0],
        [-0.17, 0.25, 0],
        [-0.05, 0.27, 0],
      ],
      0.012,
      tin,
      { sides: 5 },
    );
  });
  kit.box([0.1, 1.2, 0.1], S.oldTimber, { at: [1.8, 0.6, 1.6], rot: [0, 0, 0.02] }, { ch: 0.016 });
  signBoard(kit, [1.8, 1.05, 1.72], 1.3, tinted(S.wood, '#f3e3c4', { vary: 0.03 }), {
    rot: [-0.05, 0, 0.02],
  });
  lantern(kit, [0, spring + r - 0.42, 0.0], 0.9, 1);
  kit.tube(
    [
      [0, spring + r - 0.05, 0],
      [0, spring + r - 0.18, 0],
    ],
    0.008,
    S.iron,
    { segments: 1, sides: 4 },
  );
}

/** 花びらを重ねた、ばら。 */
function rose(kit: Kit, at: Vec, radius: number, color: string, yaw: number): void {
  kit.group({ at, rot: [0, yaw, 0] }, () => {
    kit.group({ rot: [Math.PI / 2 - 0.35, 0, 0] }, () => {
      for (const [scale, lift, tone] of [
        [1, 0, 1],
        [0.68, 0.25, 0.93],
        [0.36, 0.42, 0.84],
      ] as const) {
        const shade = new THREE.Color(color).multiplyScalar(tone);
        kit.lathe(
          [
            [0.001, lift * radius],
            [radius * scale * 0.75, (lift + 0.12) * radius],
            [radius * scale, (lift + 0.5) * radius],
          ],
          { layer: 'cloth', color: `#${shade.getHexString()}`, rough: 0.75, vary: 0.04 },
          { rot: [0, kit.random() * 6, 0] },
          7,
        );
      }
    });
  });
}

/* 灯台 -------------------------------------------------------------------- */

export function lighthouse(kit: Kit): void {
  const zc = -0.3;
  const red = tinted(S.whitewash, '#c8483c', { vary: 0.03 });
  kit.group({ at: [0, 0, zc] }, () => {
    // 岩の足もとと、石の土台
    for (let i = 0; i < 26; i++) {
      const angle = (i / 26) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) < 0.55) continue;
      const size = 0.2 + kit.random() * 0.2;
      boulder(kit, [Math.sin(angle) * 1.2, size * 0.3, Math.cos(angle) * 1.2], size, 1);
    }
    kit.lathe(
      [
        [1.06, 0],
        [1.06, 0.32],
        [1.0, 0.4],
        [0.94, 0.42],
      ],
      S.stone,
      {},
      36,
    );
    const profile = (y: number) => 0.93 - 0.3 * ((y - 0.42) / 3.1) ** 0.85;
    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const [y0, y1] = [0.42 + (3.1 / bands) * i, 0.42 + (3.1 / bands) * (i + 1)];
      const steps = 5;
      kit.lathe(
        Array.from({ length: steps + 1 }, (_, k) => {
          const y = y0 + ((y1 - y0) * k) / steps;
          return [profile(y), y] as [number, number];
        }),
        i % 2 ? red : S.whitewash,
        {},
        40,
      );
    }
    // 窓
    for (const [angle, y] of [
      [0, 2.1],
      [2.2, 1.6],
      [-1.9, 2.6],
      [0.4, 2.95],
    ] as const)
      kit.group({ rot: [0, angle, 0], at: [0, 0, 0] }, () => {
        const r = profile(y);
        kit.box(
          [0.3, 0.42, 0.12],
          S.carved,
          { at: [0, y, r - 0.02], rot: [-0.09, 0, 0] },
          { ch: 0.03 },
        );
        kit.slab([0.17, 0.28, 0.02], S.window, { at: [0, y, r + 0.045], rot: [-0.09, 0, 0] });
        kit.slab([0.02, 0.28, 0.02], S.timber, { at: [0, y, r + 0.055], rot: [-0.09, 0, 0] });
      });
    // 回廊
    kit.lathe(
      [
        [0.63, 3.4],
        [0.72, 3.46],
        [0.92, 3.56],
        [0.96, 3.58],
        [0.96, 3.66],
        [0.5, 3.66],
      ],
      S.carved,
      {},
      36,
    );
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      kit.cylinder(
        0.013,
        0.013,
        0.36,
        S.iron,
        { at: [Math.sin(angle) * 0.9, 3.66, Math.cos(angle) * 0.9] },
        6,
      );
    }
    for (const y of [3.85, 4.03])
      kit.torus(
        0.9,
        y > 4 ? 0.02 : 0.011,
        S.iron,
        { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] },
        [5, 40],
      );
    // 灯室
    kit.lathe(
      [
        [0.5, 3.66],
        [0.5, 3.8],
        [0.46, 3.82],
      ],
      red,
      {},
      24,
    );
    kit.lathe(
      [
        [0.3, 3.85],
        [0.33, 4.1],
        [0.3, 4.36],
      ],
      { ...S.lamplight, color: '#ffe2a6' },
      {},
      20,
    );
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      kit.box(
        [0.035, 0.6, 0.035],
        S.iron,
        { at: [Math.sin(angle) * 0.46, 4.1, Math.cos(angle) * 0.46], rot: [0, angle, 0] },
        { ch: 0.006 },
      );
    }
    kit.torus(0.46, 0.016, S.iron, { at: [0, 4.1, 0], rot: [Math.PI / 2, 0, 0] }, [4, 30]);
    kit.lathe(
      [
        [0.56, 4.38],
        [0.6, 4.4],
        [0.58, 4.45],
        [0.46, 4.62],
        [0.28, 4.78],
        [0.1, 4.86],
        [0.05, 4.9],
        [0.05, 4.96],
        [0, 4.98],
      ],
      red,
      {},
      32,
    );
    kit.cylinder(0.012, 0.014, 0.42, S.iron, { at: [0, 4.95, 0] }, 6);
    kit.sphere(0.05, S.brass, { at: [0, 5.02, 0] }, [10, 8]);
    kit.box([0.42, 0.018, 0.018], S.brass, { at: [0, 5.26, 0], rot: [0, 0.6, 0] }, { ch: 0.004 });
    kit.light([0, 3.2, 0], 0.8, 7);
  });
  // 扉（夜釣りへ）
  const front = zc + 0.94;
  stoneArchAt(kit, front + 0.03, 0.68, 1.3, 0.2, S.carved, 0.13);
  kit.group({ at: [0, 0.08, front - 0.02] }, () =>
    lobby(kit, 0.62, 1.25, 0.5, tinted(S.window, '#ffc27a'), 0.5),
  );
  kit.part('door-deep-line', { at: [-0.34, 0.1, front + 0.07] }, () => {
    plankDoor(kit, 0.68, 1.27, tinted(S.wood, '#3f6f78', { vary: 0.09 }), 5);
    kit.cylinder(
      0.09,
      0.09,
      0.02,
      S.brass,
      { at: [0.34, 0.92, 0.03], rot: [Math.PI / 2, 0, 0] },
      16,
    );
    kit.cylinder(
      0.065,
      0.065,
      0.026,
      S.window,
      { at: [0.34, 0.92, 0.03], rot: [Math.PI / 2, 0, 0] },
      16,
    );
    kit.sphere(0.028, S.brass, { at: [0.58, 0.6, 0.06] }, [8, 6]);
  });
  kit.box([1.1, 0.1, 0.5], S.carved, { at: [0, 0.05, front + 0.3] }, { ch: 0.03 });
  lantern(kit, [0.62, 1.42, front + 0.08], 0.8, 0.8);

  // 港の道具：木箱、浮き、巻いた綱、いかり
  crate(kit, [-1.2, 0, 0.95], [0.6, 0.36, 0.44], 0.25);
  crate(kit, [-1.24, 0.37, 0.93], [0.46, 0.28, 0.36], -0.2);
  fishNet(kit, [-1.24, 0.6, 0.93]);
  kit.group({ at: [-1.72, 0.2, 0.55], rot: [0.5, 0.3, 0.9] }, () => {
    kit.lathe(
      [
        [0, -0.2],
        [0.15, -0.14],
        [0.2, 0],
        [0.15, 0.14],
        [0.03, 0.2],
        [0.03, 0.34],
        [0, 0.34],
      ],
      red,
      {},
      16,
    );
    kit.lathe(
      [
        [0.194, -0.03],
        [0.207, -0.02],
        [0.207, 0.05],
        [0.19, 0.06],
      ],
      S.whitewash,
      {},
      16,
    );
  });
  for (let i = 0; i < 5; i++)
    kit.torus(
      0.2 - i * 0.014,
      0.03,
      S.rope,
      { at: [0.98 + kit.spread(0.01), 0.03 + i * 0.05, 1.12], rot: [Math.PI / 2, 0, 0] },
      [5, 18],
    );
  kit.group({ at: [1.24, 0, 0.42], rot: [-0.2, -0.5, 0.1] }, () => {
    kit.box([0.05, 0.86, 0.05], S.iron, { at: [0, 0.48, 0] }, { ch: 0.012 });
    kit.box([0.4, 0.045, 0.045], S.iron, { at: [0, 0.78, 0] }, { ch: 0.01 });
    kit.torus(0.06, 0.014, S.iron, { at: [0, 0.96, 0] }, [5, 12]);
    kit.torus(0.27, 0.028, S.iron, { at: [0, 0.33, 0], rot: [0, 0, Math.PI] }, [6, 14], Math.PI);
  });
  kit.box([0.1, 1.2, 0.1], S.oldTimber, { at: [1.5, 0.6, 1.12] }, { ch: 0.016 });
  signBoard(kit, [1.5, 1.05, 1.24], 1.3, tinted(S.wood, '#e9e4d2', { vary: 0.03 }), {
    rot: [-0.05, 0, -0.02],
  });
}

function fishNet(kit: Kit, at: Vec): void {
  kit.group({ at }, () => {
    for (let i = 0; i < 9; i++) {
      const a = kit.random() * 6;
      kit.tube(
        [
          [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.18],
          [kit.spread(0.08), 0.1, kit.spread(0.08)],
          [-Math.cos(a) * 0.24, 0.02, -Math.sin(a) * 0.18],
          [-Math.cos(a) * 0.28, -0.18, -Math.sin(a) * 0.22],
        ],
        0.012,
        tinted(S.rope, '#7fa3a0'),
        { sides: 4, segments: 8 },
      );
    }
    for (let i = 0; i < 5; i++)
      kit.sphere(
        0.035,
        tinted(S.whitewash, '#e8a04a'),
        { at: [kit.spread(0.2), 0.09, kit.spread(0.14)] },
        [8, 6],
      );
  });
}

/* 潜水艇のドック ---------------------------------------------------------- */

export function subDock(kit: Kit): void {
  const zc = -0.3;
  // 池のふちの石
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const size = 0.17 + kit.random() * 0.12;
    boulder(kit, [Math.sin(angle) * 1.55, size * 0.25, zc + Math.cos(angle) * 1.55], size, 1);
  }
  kit.lathe(
    [
      [0, 0.02],
      [1.45, 0.02],
    ],
    tinted(S.soil, '#40575a'),
    { at: [0, 0, zc] },
    24,
  );
  // 桟橋
  for (let i = 0; i < 11; i++)
    kit.box(
      [0.72, 0.05, 0.21],
      S.oldTimber,
      {
        at: [1.32 + kit.spread(0.015), 0.33, zc - 1.2 + i * 0.235],
        rot: [0, kit.spread(0.02), kit.spread(0.012)],
      },
      { ch: 0.01 },
    );
  for (const x of [1.06, 1.6]) {
    kit.box([0.08, 0.1, 2.6], S.timber, { at: [x, 0.26, zc] }, { ch: 0.012 });
    for (const z of [-1.2, 0, 1.2]) {
      kit.cylinder(
        0.065,
        0.075,
        x > 1.3 ? 0.78 : 0.6,
        S.oldTimber,
        { at: [x, 0, zc + z], rot: [0, 0, kit.spread(0.03)] },
        9,
      );
      if (x < 1.3)
        kit.torus(
          0.075,
          0.018,
          S.rope,
          { at: [x, 0.52, zc + z], rot: [Math.PI / 2, 0, 0] },
          [5, 12],
        );
    }
  }
  kit.tube(
    [
      [1.6, 0.7, zc - 1.2],
      [1.6, 0.55, zc - 0.6],
      [1.6, 0.7, zc],
      [1.6, 0.55, zc + 0.6],
      [1.6, 0.7, zc + 1.2],
    ],
    0.018,
    S.rope,
    { segments: 20, sides: 5 },
  );
  kit.tube(
    [
      [1.06, 0.52, zc],
      [0.8, 0.45, zc],
      [0.44, 0.72, zc + 0.05],
    ],
    0.014,
    S.rope,
    { segments: 10, sides: 5 },
  );

  // 潜水艇（横向き。鼻先が +x の向き）
  kit.part('sub', { at: [0, 0.62, zc], rot: [0, Math.PI / 2, 0] }, () => {
    const hull: Surface = {
      layer: 'metal',
      color: '#f0b93a',
      rough: 0.38,
      metal: 0.12,
      scale: 1.1,
      vary: 0.02,
    };
    const points: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      points.push([
        0.46 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06 * t)) ** 0.62 + (t === 1 ? 0 : 0.0),
        t * 1.9,
      ]);
    }
    points[0] = [0.001, 0];
    points[14] = [0.001, 1.9];
    kit.group({ at: [-0.95, 0, 0], rot: [0, 0, -Math.PI / 2] }, () =>
      kit.lathe(points, hull, {}, 28),
    );
    for (const x of [-0.42, 0.05, 0.5]) {
      kit.torus(0.458, 0.016, S.brass, { at: [x, 0, 0], rot: [0, Math.PI / 2, 0] }, [6, 36]);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        kit.sphere(
          0.013,
          S.brass,
          { at: [x + 0.04, Math.cos(a) * 0.458, Math.sin(a) * 0.458] },
          [5, 4],
        );
      }
    }
    for (const s of [-1, 1])
      for (const x of [-0.2, 0.28]) {
        kit.torus(
          0.125,
          0.028,
          S.brass,
          { at: [x, 0.08, s * 0.445], rot: [-s * 0.17, 0, 0] },
          [7, 22],
        );
        kit.cylinder(
          0.115,
          0.115,
          0.02,
          { ...S.window, color: '#bff0ff', glow: 0.7 },
          { at: [x, 0.08, s * 0.435 - 0.01], rot: [Math.PI / 2 - s * 0.17, 0, 0] },
          18,
        );
      }
    kit.sphere(
      0.27,
      { ...S.window, color: '#c8f3ff', glow: 0.45, rough: 0.08 },
      { at: [0.72, 0.06, 0] },
      [18, 12],
    );
    kit.torus(0.27, 0.03, S.brass, { at: [0.71, 0.06, 0], rot: [0, Math.PI / 2, 0] }, [7, 26]);
    // 司令塔、はしご、潜望鏡
    kit.lathe(
      [
        [0.25, 0.36],
        [0.22, 0.62],
        [0.25, 0.64],
        [0.25, 0.68],
        [0.2, 0.7],
        [0, 0.72],
      ],
      hull,
      { at: [0.0, 0, 0] },
      22,
    );
    kit.torus(0.09, 0.013, S.brass, { at: [0, 0.75, 0], rot: [Math.PI / 2, 0, 0] }, [5, 14]);
    kit.tube(
      [
        [-0.12, 0.66, 0],
        [-0.12, 1.02, 0],
        [-0.09, 1.08, 0],
        [0.02, 1.08, 0],
      ],
      0.026,
      S.steel,
      { segments: 12, sides: 7 },
    );
    kit.cylinder(
      0.03,
      0.03,
      0.012,
      S.window,
      { at: [0.02, 1.08, 0], rot: [0, 0, -Math.PI / 2] },
      10,
    );
    // ひれと、スクリュー
    for (let i = 0; i < 4; i++)
      kit.group({ rot: [(i * Math.PI) / 2 + Math.PI / 4, 0, 0] }, () =>
        kit.box(
          [0.28, 0.3, 0.03],
          tinted(hull, '#d8563c'),
          { at: [-0.72, 0.34, 0], rot: [0, 0, 0.45] },
          { ch: 0.01 },
        ),
      );
    kit.lathe(
      [
        [0.05, 0],
        [0.06, 0.05],
        [0.03, 0.14],
        [0, 0.15],
      ],
      S.brass,
      { at: [-0.94, 0, 0], rot: [0, 0, Math.PI / 2] },
      10,
    );
    for (let i = 0; i < 3; i++)
      kit.group({ rot: [(i / 3) * Math.PI * 2, 0, 0] }, () =>
        kit.box(
          [0.02, 0.2, 0.09],
          S.brass,
          { at: [-1.02, 0.12, 0], rot: [0, 0.6, 0] },
          { ch: 0.006 },
        ),
      );
  });
  kit.box([0.1, 1.2, 0.1], S.oldTimber, { at: [1.5, 0.6, 1.12] }, { ch: 0.016 });
  signBoard(kit, [1.5, 1.05, 1.24], 1.3, tinted(S.wood, '#e9e4d2', { vary: 0.03 }), {
    rot: [-0.05, 0, 0.02],
  });
  kit.box([0.1, 1.5, 0.1], S.oldTimber, { at: [-1.5, 0.75, 0.75] }, { ch: 0.016 });
  kit.box([0.4, 0.06, 0.06], S.oldTimber, { at: [-1.36, 1.42, 0.75] }, { ch: 0.012 });
  lantern(kit, [-1.22, 1.14, 0.75], 0.95, 1);
  // 酸素の筒と、うきわ
  for (const [x, color] of [
    [-1.42, '#5f9fa8'],
    [-1.62, '#d9774f'],
  ] as const) {
    kit.lathe(
      [
        [0, 0],
        [0.085, 0],
        [0.09, 0.02],
        [0.09, 0.42],
        [0.06, 0.5],
        [0.025, 0.52],
        [0.025, 0.57],
        [0, 0.57],
      ],
      { layer: 'metal', color, rough: 0.4, metal: 0.4, vary: 0 },
      { at: [x, 0, 1.0] },
      14,
    );
    kit.torus(0.04, 0.008, S.brass, { at: [x, 0.58, 1.0], rot: [Math.PI / 2, 0, 0] }, [4, 10]);
  }
  for (let i = 0; i < 8; i++)
    kit.torus(
      0.2,
      0.06,
      tinted(S.whitewash, i % 2 ? '#d5533f' : '#f6f0e4', { vary: 0 }),
      { at: [1.72, 0.62, zc + 0.6], rot: [0, Math.PI / 2, (i / 8) * Math.PI * 2] },
      [8, 4],
      Math.PI / 4,
    );
}

/* お店 -------------------------------------------------------------------- */

export function storeStall(kit: Kit): void {
  // 床板
  for (let i = 0; i < 9; i++)
    kit.box([0.35, 0.07, 1.9], S.oldTimber, { at: [-1.44 + i * 0.36, 0.035, 0.05] }, { ch: 0.012 });
  // 台：縦板を張り、上に厚い天板
  for (let i = 0; i < 15; i++)
    kit.box(
      [0.18, 0.82, 0.035],
      tinted(S.wood, i % 2 ? '#a96f45' : '#b87c4e'),
      { at: [-1.3 + i * 0.186, 0.49, 0.72] },
      { ch: 0.008 },
    );
  for (const x of [-1.38, 1.38])
    for (let i = 0; i < 4; i++)
      kit.box([0.035, 0.82, 0.19], S.wood, { at: [x, 0.49, 0.04 + i * 0.2] }, { ch: 0.008 });
  kit.box([2.8, 0.1, 0.05], S.darkWood, { at: [0, 0.16, 0.75] }, { ch: 0.012 });
  kit.box([2.98, 0.075, 1.0], S.paleWood, { at: [0, 0.94, 0.32] }, { ch: 0.018, seg: [8, 1, 3] });
  // 柱と桁
  for (const x of [-1.4, 1.4])
    for (const z of [-0.6, 0.72]) {
      kit.box([0.11, 2.5, 0.11], S.timber, { at: [x, 1.25, z] }, { ch: 0.018, seg: [1, 6, 1] });
      kit.box(
        [0.08, 0.5, 0.08],
        S.timber,
        { at: [x - Math.sign(x) * 0.17, 2.14, z], rot: [0, 0, Math.sign(x) * -0.75] },
        { ch: 0.012 },
      );
    }
  for (const z of [-0.6, 0.72])
    kit.box(
      [3.1, 0.11, 0.1],
      S.timber,
      { at: [0, z < 0 ? 2.52 : 2.3, z] },
      { ch: 0.016, seg: [6, 1, 1] },
    );
  // 奥の棚と、壁
  for (let i = 0; i < 12; i++)
    kit.box(
      [0.235, 1.95, 0.03],
      tinted(S.oldTimber, '#93714f'),
      { at: [-1.3 + i * 0.237, 1.05, -0.62] },
      { ch: 0.006 },
    );
  for (const y of [1.25, 1.7])
    kit.box([2.6, 0.045, 0.28], S.paleWood, { at: [0, y, -0.46] }, { ch: 0.01 });
  const jars = ['#e2694f', '#f2b84b', '#8cba6a', '#c58ad0', '#79b7d6', '#f0a0b8'];
  for (const y of [1.273, 1.723])
    for (let i = 0; i < 11; i++) {
      const x = -1.15 + i * 0.23;
      const kind = Math.floor(kit.random() * 3);
      const color = jars[(i + (y > 1.5 ? 3 : 0)) % jars.length]!;
      if (kind === 0) {
        kit.lathe(
          [
            [0, 0],
            [0.065, 0],
            [0.07, 0.02],
            [0.07, 0.13],
            [0.05, 0.16],
            [0.05, 0.18],
          ],
          { layer: 'plaster', color, rough: 0.15, vary: 0.05 },
          { at: [x, y, -0.44] },
          12,
        );
        kit.cylinder(0.058, 0.058, 0.035, S.paleWood, { at: [x, y + 0.17, -0.44] }, 10);
      } else if (kind === 1)
        kit.box(
          [0.14, 0.19, 0.12],
          { layer: 'cloth', color, rough: 0.85, vary: 0.05 },
          { at: [x, y + 0.095, -0.44], rot: [0, kit.spread(0.3), 0] },
          { ch: 0.012 },
        );
      else
        kit.lathe(
          [
            [0, 0],
            [0.045, 0],
            [0.055, 0.03],
            [0.055, 0.14],
            [0.02, 0.2],
            [0.02, 0.26],
            [0, 0.26],
          ],
          { layer: 'plaster', color, rough: 0.12, vary: 0.05 },
          { at: [x, y, -0.44] },
          12,
        );
    }
  // 日よけ：布がゆるくたるみ、手前にひらひら
  const awning = (x0: number, x1: number, color: string) => {
    const [nx, ny] = [2, 9];
    const surface: Surface = { layer: 'cloth', color, rough: 0.92, scale: 0.5, vary: 0.02 };
    const geometry = new THREE.PlaneGeometry(1, 1, nx, ny);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    const uv = geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i) + 0.5;
      const v = 0.5 - position.getY(i);
      const x = x0 + (x1 - x0) * u;
      const z = -0.78 + v * 2.05;
      position.setXYZ(
        i,
        x,
        2.66 -
          v * 0.52 -
          Math.sin(v * Math.PI) * 0.09 -
          Math.sin(((x + 1.62) / 3.24) * Math.PI) * 0.05 * Math.sin(v * Math.PI),
        z,
      );
      uv.setXY(i, x, z);
    }
    geometry.computeVertexNormals();
    const under = geometry.clone();
    const index = under.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
    under.computeVertexNormals();
    under.translate(0, -0.014, 0);
    kit.add(geometry, surface);
    kit.add(under, {
      ...surface,
      color: `#${new THREE.Color(color).multiplyScalar(0.72).getHexString()}`,
    });
    // ふちの、半円のひらひら（風でゆれる）
    const frill = new THREE.Shape();
    frill.moveTo(x0, 0);
    frill.lineTo(x1, 0);
    frill.lineTo(x1, -0.09);
    frill.absarc((x0 + x1) / 2, -0.09, (x1 - x0) / 2, 0, -Math.PI, true);
    frill.lineTo(x0, 0);
    const edge = new THREE.ShapeGeometry(frill, 8);
    for (const flip of [1, -1])
      kit.add(
        edge,
        { ...surface, sway: 0.16 },
        { at: [flip < 0 ? x0 + x1 : 0, 2.142, 1.272], rot: [0, flip < 0 ? Math.PI : 0, 0] },
      );
  };
  const stripes = 9;
  for (let i = 0; i < stripes; i++)
    awning(
      -1.62 + (3.24 / stripes) * i,
      -1.62 + (3.24 / stripes) * (i + 1),
      i % 2 ? '#f8edd8' : '#c9493f',
    );
  kit.cylinder(0.022, 0.022, 3.3, S.brass, { at: [1.65, 2.14, 1.26], rot: [0, 0, Math.PI / 2] }, 8);

  // 台の上の品物
  crate(kit, [-1.08, 0.975, 0.4], [0.52, 0.16, 0.42]);
  for (let i = 0; i < 14; i++)
    fruit(
      kit,
      [
        -1.27 + (i % 4) * 0.125 + kit.spread(0.01),
        1.1 + (i > 11 ? 0.07 : 0),
        0.27 + Math.floor((i % 12) / 4) * 0.12,
      ],
      '#d8483a',
    );
  crate(kit, [-0.5, 0.975, 0.4], [0.52, 0.16, 0.42]);
  for (let i = 0; i < 14; i++)
    fruit(
      kit,
      [
        -0.69 + (i % 4) * 0.125 + kit.spread(0.01),
        1.1 + (i > 11 ? 0.07 : 0),
        0.27 + Math.floor((i % 12) / 4) * 0.12,
      ],
      '#f0a23c',
    );
  for (const [x, z, s, box, ribbon] of [
    [0.12, 0.42, 0.27, '#7fb6d6', '#fff4de'],
    [0.36, 0.28, 0.2, '#f2b0c4', '#c9493f'],
    [0.33, 0.55, 0.17, '#f6df9b', '#6a9a6a'],
  ] as const)
    kit.group({ at: [x, 0.98, z], rot: [0, kit.spread(0.5), 0] }, () => {
      const cloth = (color: string): Surface => ({
        layer: 'cloth',
        color,
        rough: 0.7,
        scale: 0.4,
        vary: 0.02,
      });
      kit.box([s, s * 0.85, s], cloth(box), { at: [0, s * 0.425, 0] }, { ch: 0.01 });
      kit.slab([s * 1.02, s * 0.87, s * 0.16], cloth(ribbon), { at: [0, s * 0.43, 0] });
      kit.slab([s * 0.16, s * 0.87, s * 1.02], cloth(ribbon), { at: [0, s * 0.43, 0] });
      for (const t of [-1, 1])
        kit.torus(
          s * 0.15,
          s * 0.035,
          cloth(ribbon),
          { at: [t * s * 0.15, s * 0.95, 0], rot: [0.3, 0, t * 0.5] },
          [5, 12],
        );
    });
  // かごのパン
  kit.group({ at: [0.98, 0.98, 0.42] }, () => {
    kit.lathe(
      [
        [0, 0],
        [0.2, 0],
        [0.26, 0.14],
        [0.27, 0.15],
        [0.25, 0.15],
        [0.19, 0.03],
        [0, 0.03],
      ],
      tinted(S.rope, '#b98a52', { scale: 0.12 }),
      {},
      20,
    );
    for (let i = 0; i < 6; i++)
      kit.sphere(
        0.085,
        { layer: 'plaster', color: '#d79a55', rough: 0.8, vary: 0.14 },
        {
          at: [Math.cos(i * 1.05) * 0.12, 0.13 + (i === 5 ? 0.06 : 0), Math.sin(i * 1.05) * 0.12],
          scale: [1.5, 0.75, 0.9],
          rot: [0, i * 1.3, 0],
        },
        [10, 7],
      );
  });
  signBoard(kit, [0, 2.92, 0.95], 1.5, tinted(S.wood, '#f3dfb9', { vary: 0.03 }), {
    rot: [-0.06, 0, 0],
  });
  for (const s of [-1, 1])
    kit.box(
      [0.05, 0.62, 0.05],
      S.timber,
      { at: [s * 0.55, 2.72, 0.86], rot: [-0.1, 0, 0] },
      { ch: 0.01 },
    );
  for (const x of [-1.05, 1.05]) {
    lantern(kit, [x, 1.86, 0.62], 0.95, 0.9);
    kit.tube(
      [
        [x, 2.0, 0.62],
        [x, 2.28, 0.66],
      ],
      0.007,
      S.iron,
      { segments: 1, sides: 4 },
    );
  }
  barrel(kit, [1.62, 0, 0.95], 0.85, false);
  for (let i = 0; i < 9; i++)
    fruit(
      kit,
      [
        1.62 + Math.cos(i * 0.8) * 0.11 * (i % 3 ? 1 : 0.3),
        0.51 + (i % 3 ? 0 : 0.05),
        0.95 + Math.sin(i * 0.8) * 0.11,
      ],
      '#8fb84e',
    );
  // 花の桶
  kit.lathe(
    [
      [0, 0],
      [0.13, 0],
      [0.17, 0.26],
      [0.18, 0.27],
      [0.155, 0.27],
      [0.12, 0.05],
      [0, 0.05],
    ],
    tinted(S.steel, '#a9b4b2', { rough: 0.5 }),
    { at: [-1.62, 0, 1.05] },
    18,
  );
  bouquet(kit, [-1.62, 0.22, 1.05], 0.17, 13, '#f4a3bd');
}

function fruit(kit: Kit, at: Vec, color: string): void {
  kit.sphere(
    0.062,
    { layer: 'plaster', color, rough: 0.38, scale: 0.5, vary: 0.16 },
    { at, rot: [kit.spread(0.4), 0, kit.spread(0.4)], scale: [1, 0.92, 1] },
    [10, 7],
  );
  kit.slab([0.008, 0.03, 0.008], S.timber, { at: [at[0], at[1] + 0.062, at[2]] });
}

/* 掲示板 ------------------------------------------------------------------ */

export function bulletinBoard(kit: Kit): void {
  for (const x of [-0.78, 0.78]) {
    kit.box([0.12, 2.0, 0.12], S.timber, { at: [x, 1, 0] }, { ch: 0.02, seg: [1, 5, 1] });
    kit.box([0.24, 0.14, 0.24], S.greyStone, { at: [x, 0.07, 0] }, { ch: 0.03 });
  }
  for (let i = 0; i < 5; i++)
    kit.box([1.5, 0.19, 0.045], S.wood, { at: [0, 0.98 + i * 0.196, -0.02] }, { ch: 0.008 });
  kit.box(
    [1.38, 0.84, 0.02],
    { layer: 'gravel', color: '#cfa36c', rough: 1, scale: 0.5, vary: 0 },
    { at: [0, 1.35, 0.025] },
    { ch: 0.004, seg: [6, 4, 1] },
  );
  for (const y of [0.9, 1.8])
    kit.box([1.52, 0.07, 0.09], S.timber, { at: [0, y, 0.015] }, { ch: 0.012 });
  for (const x of [-0.71, 0.71])
    kit.box([0.06, 0.86, 0.08], S.timber, { at: [x, 1.35, 0.015] }, { ch: 0.012 });
  // 板ぶきの小さな屋根
  for (const s of [-1, 1])
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 9; i++)
        kit.box(
          [0.215, 0.022, 0.17],
          tinted(S.oldTimber, '#9c7a59', { vary: 0.22 }),
          {
            at: [-0.88 + i * 0.22, 2.2 - row * 0.075, s * (0.06 + row * 0.12)],
            rot: [s * 0.62, 0, 0],
          },
          { ch: 0.005 },
        );
  kit.box([2.0, 0.05, 0.07], S.timber, { at: [0, 2.24, 0] }, { ch: 0.012 });
  signBoard(kit, [0, 2.2, 0.34], 0.95, tinted(S.wood, '#f3dfb9', { vary: 0.03 }), {
    rot: [-0.05, 0, 0],
  });
  lantern(kit, [0.98, 1.62, 0.02], 0.8, 0.8);
  kit.tube(
    [
      [0.82, 1.9, 0],
      [0.92, 1.96, 0],
      [0.98, 1.88, 0],
    ],
    0.01,
    S.iron,
    { sides: 5 },
  );
}
