/**
 * 立体の家系図の並べ方くらべ（試作）。架空の家族を、いくつかの形に並べて、
 * 線の交わり・親子の向きのずれ・線の長さ・同じ間隔で隣り合う割合を数え、線画の SVG を書き出す。
 *
 *   tsx scripts/tree3d-compare.ts <出力先のフォルダー>
 */
import { writeFileSync } from 'node:fs';
import { layoutTree } from '@family-tree/tree-layout';
import { type Arrangement, arrange } from '../src/components/tree3d/arrange.ts';
import { demoFamily } from '../src/components/tree3d/demo/family.ts';

type Place = Map<string, { x: number; y: number; z: number; row: number }>;
const out = process.argv[2];

const fromRings = (made: Arrangement): Place =>
  new Map(made.seats.map((s) => [s.personId, { x: s.x, y: s.y, z: s.z, row: s.generation }]));

/** 輪の並びの順のまま、段の中の置き方だけを変える。 */
function replace(made: Arrangement, put: (i: number, count: number) => [number, number]): Place {
  const place: Place = new Map();
  for (const ring of made.rings) {
    const row = made.seats
      .filter((s) => s.generation === ring.generation)
      .sort((a, b) => a.seat - b.seat);
    row.forEach((s, i) => {
      const [x, z] = put(i, row.length);
      place.set(s.personId, { x, y: s.y, z, row: s.generation });
    });
  }
  return place;
}

const spacing = 1.2;
/** 段の中を、内から外へ等しい間隔で巻くうずまき。 */
const spiral = (i: number): [number, number] => {
  let angle = 0;
  for (let k = 0; k < i; k++)
    angle += spacing / Math.max(spacing / 2, (spacing * angle) / (2 * Math.PI));
  const r = Math.max(i === 0 ? 0 : spacing / 2, (spacing * angle) / (2 * Math.PI));
  return [Math.sin(angle) * r, Math.cos(angle) * r];
};
/** 段の中を、折り返しながら埋める格子。 */
const grid = (i: number, count: number): [number, number] => {
  const across = Math.ceil(Math.sqrt(count * 1.6));
  const down = Math.ceil(count / across);
  const z = Math.floor(i / across);
  const x = z % 2 === 0 ? i % across : across - 1 - (i % across);
  return [(x - (across - 1) / 2) * spacing, (z - (down - 1) / 2) * spacing];
};

const view = (p: { x: number; y: number; z: number }, yaw: number, pitch: number) => {
  const x = p.x * Math.cos(yaw) - p.z * Math.sin(yaw);
  const depth = p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
  return { x, y: -p.y * Math.cos(pitch) + depth * Math.sin(pitch), depth };
};

type Flat = { x: number; y: number };
const side = (a: Flat, b: Flat, c: Flat) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const crosses = (a: Flat, b: Flat, c: Flat, d: Flat) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

const panels: string[] = [];
for (const count of [70, 200, 500]) {
  const payload = demoFamily(count);
  const layout = layoutTree(payload, { startPersonId: payload.rootPersonId });
  const full = arrange(payload, layout, { spacing, widen: Number.NEGATIVE_INFINITY });
  const nested = arrange(payload, layout, { spacing });
  const shapes: [string, Place][] = [
    ['輪（席をあけずに詰める）', fromRings(full)],
    ['輪（下ほど広く、席は等間隔）', fromRings(nested)],
    ['うずまき', replace(nested, spiral)],
    ['格子', replace(nested, grid)],
  ];
  shapes.forEach(([name, place], column) => {
    const lines = payload.unions.flatMap((u) => {
      const parents = [u.partnerAId, u.partnerBId].flatMap((id) => (id ? [place.get(id)!] : []));
      const mid = (k: 'x' | 'y' | 'z') => parents.reduce((n, p) => n + p[k], 0) / parents.length;
      const from = { x: mid('x'), y: mid('y'), z: mid('z') };
      return u.children.map((c) => ({ from, to: place.get(c.personId)!, union: u.id }));
    });
    let crossings = 0;
    const yaws = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4 + 0.2);
    for (const yaw of yaws) {
      const flat = lines.map(
        (l) => [view(l.from, yaw, 0.4), view(l.to, yaw, 0.4), l.union] as const,
      );
      for (let i = 0; i < flat.length; i++)
        for (let k = 0; k < i; k++)
          if (
            flat[i]![2] !== flat[k]![2] &&
            crosses(flat[i]![0], flat[i]![1], flat[k]![0], flat[k]![1])
          )
            crossings++;
    }
    const shift = lines.map((l) => Math.hypot(l.from.x - l.to.x, l.from.z - l.to.z));
    let couples = 0;
    let beside = 0;
    for (const u of payload.unions) {
      const [a, b] = [place.get(u.partnerAId ?? ''), place.get(u.partnerBId ?? '')];
      if (!a || !b) continue;
      couples++;
      if (Math.hypot(a.x - b.x, a.z - b.z) < spacing * 1.05) beside++;
    }
    console.log(
      `${count}人 ${name}: 線の交わり ${(crossings / yaws.length).toFixed(1)}（8方向の平均）、` +
        `親子の横のずれ 平均 ${(shift.reduce((a, b) => a + b, 0) / shift.length / spacing).toFixed(2)} 席・` +
        `最大 ${(Math.max(...shift) / spacing).toFixed(1)} 席、隣どうしの夫婦 ${beside}/${couples}`,
    );
    const all = [...place.values()].map((p) => view(p, 0.2, 0.4));
    const [x0, x1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))];
    const [y0, y1] = [Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))];
    const scale = Math.min(420 / (x1 - x0), 420 / (y1 - y0));
    const at = (p: { x: number; y: number; z: number }) => {
      const q = view(p, 0.2, 0.4);
      return `${((q.x - (x0 + x1) / 2) * scale).toFixed(1)},${((q.y - (y0 + y1) / 2) * scale).toFixed(1)}`;
    };
    const row = [70, 200, 500].indexOf(count);
    panels.push(
      `<g transform="translate(${column * 480 + 240},${row * 500 + 270})"><text y="-240" fill="#ffd" font-size="18" text-anchor="middle">${count} ${name}</text>` +
        lines
          .map(
            (l) =>
              `<path d="M${at(l.from)}L${at(l.to)}" stroke="#c84" stroke-width="1" opacity=".7"/>`,
          )
          .join('') +
        [...place.values()]
          .map(
            (p) =>
              `<circle transform="translate(${at(p)})" r="${count > 100 ? 3 : 5}" fill="hsl(${p.row * 50} 80% 70%)"/>`,
          )
          .join('') +
        '</g>',
    );
  });
}
if (out)
  writeFileSync(
    `${out}/arrangements.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1530"><rect width="1920" height="1530" fill="#080607"/>${panels.join('')}</svg>`,
  );
