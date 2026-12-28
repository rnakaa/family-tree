/**
 * 立体の家系図の並び。描画とは分けた、純粋な計算。
 *
 * 1世代が1つの水平な輪で、下の世代ほど低い。輪には、となりとの間隔がどの段でも同じ席が並び、
 * 人は必ずどれかの席に座る。世代と、おおよその左右の順は tree-layout の結果を使い、ここでは決め直さない。
 * 席は、親と子の向きがなるべくそろうように選ぶ。同じ入力からは、必ず同じ並びになる。
 */
import type { TreePayload, TreeUnion } from '@family-tree/shared/pure';
import type { LayoutNode } from '@family-tree/tree-layout';

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface Seat extends Point {
  personId: string;
  generation: number;
  /** 輪の中の席の番号。となりの席は、番号が1つ違う（端と端も、となり）。 */
  seat: number;
}

export interface Ring {
  generation: number;
  y: number;
  radius: number;
  /** 席の数（空いている席も数える）と、0番の席の向き。 */
  seats: number;
  start: number;
}

export interface Arrangement {
  seats: Seat[];
  rings: Ring[];
  /** となりの席との距離。どの段でも同じ。 */
  spacing: number;
  /** 段と段の高さの差。 */
  rise: number;
  /** いちばん大きな輪の半径。 */
  radius: number;
}

export interface ArrangeOptions {
  spacing: number;
  /** 下の輪を、上の輪よりどれだけ広げるか（席の数）。上から見ても、輪が重ならないように。 */
  widen: number;
}

export const ARRANGE: ArrangeOptions = { spacing: 1.2, widen: 3 };

/** 席の数 n の輪の半径。となりの席との（まっすぐ測った）距離が spacing になる。 */
export const radiusFor = (n: number, spacing: number) =>
  n <= 1 ? 0 : spacing / (2 * Math.sin(Math.PI / n));

/** 必ず続けて座る人たち（夫婦と、再婚でつながる人）。 */
interface Chain {
  members: string[];
  /** 向き。1で1周。1周を超えた数にもなる。 */
  want: number;
  pull: number;
}

const SWEEPS = 16;

export function arrange(
  payload: TreePayload,
  layout: { nodes: readonly LayoutNode[] },
  options: Partial<ArrangeOptions> = {},
): Arrangement {
  const { spacing, widen } = { ...ARRANGE, ...options };
  // 同じ人が2か所に出る図でも、立体では本体だけを置く。
  const nodes = layout.nodes
    .filter((node) => !node.isGhost)
    .sort((a, b) => a.generation - b.generation || a.x - b.x || (a.id < b.id ? -1 : 1));
  if (nodes.length === 0) return { seats: [], rings: [], spacing, rise: spacing, radius: 0 };

  const rowOf = new Map(nodes.map((node) => [node.personId, node.generation]));
  const unions = [...payload.unions].sort((a, b) => (a.id < b.id ? -1 : 1));
  const generations = [...new Set(nodes.map((node) => node.generation))];
  const rows = generations.map((generation) =>
    chainsOf(
      nodes.filter((node) => node.generation === generation).map((node) => node.personId),
      unions,
    ),
  );

  const counts = rows.map((chains) => chains.reduce((sum, c) => sum + c.members.length, 0));
  const slots: number[] = [];
  counts.forEach((count, i) => {
    slots.push(i === 0 ? count : Math.max(count, slots[i - 1]! + widen));
  });

  // 向き（1で1周）。初めは、図の左から右へ、輪に等しく割りふる。
  const turn = new Map<string, number>();
  rows.forEach((chains, i) => {
    let k = 0;
    for (const chain of chains)
      for (const id of chain.members) turn.set(id, (k++ + 0.5) / counts[i]! - 0.5);
  });

  const kin = kinOf(unions, rowOf);
  let best = { cost: Number.POSITIVE_INFINITY, turn: new Map(turn), starts: slots.map(() => 0) };
  const starts = slots.map(() => 0);
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const order = rows.map((_, i) => (sweep % 2 === 0 ? i : rows.length - 1 - i));
    for (const i of order) starts[i] = seatRow(rows[i]!, slots[i]!, turn, kin);
    const cost = strain(kin, turn);
    if (cost < best.cost - 1e-9) best = { cost, turn: new Map(turn), starts: [...starts] };
  }

  const radii = slots.map((n) => radiusFor(n, spacing));
  const radius = Math.max(...radii);
  // 大人数で輪が広がったら、段の差も広げて、上の段が下の段に隠れないようにする。
  const rise = spacing * Math.max(1.28, 0.24 * (radius / spacing));
  const rings = generations.map((generation, i) => ({
    generation,
    y: i === 0 ? 0 : -(generation - generations[0]!) * rise,
    radius: radii[i]!,
    seats: slots[i]!,
    start: best.starts[i]! * Math.PI * 2,
  }));
  const seats = nodes.map((node) => {
    const i = generations.indexOf(node.generation);
    const ring = rings[i]!;
    const at = best.turn.get(node.personId)!;
    const angle = at * Math.PI * 2;
    const seat = Math.round((at - best.starts[i]!) * ring.seats);
    return {
      personId: node.personId,
      generation: node.generation,
      seat: ((seat % ring.seats) + ring.seats) % ring.seats,
      x: Math.sin(angle) * ring.radius,
      y: ring.y,
      z: Math.cos(angle) * ring.radius,
    };
  });
  return { seats, rings, spacing, rise, radius };
}

/** 段の人を、夫婦が続くひと並びずつに分ける。並びどうしの順は、図の左からの順。 */
function chainsOf(row: string[], unions: TreeUnion[]): Chain[] {
  const place = new Map(row.map((id, i) => [id, i]));
  const beside = new Map<string, string[]>(row.map((id) => [id, []]));
  const group = new Map(row.map((id) => [id, id]));
  const root = (id: string): string => (group.get(id) === id ? id : root(group.get(id)!));
  const couples = unions
    .flatMap(({ partnerAId: a, partnerBId: b }) =>
      a && b && a !== b && place.has(a) && place.has(b) ? [[a, b] as const] : [],
    )
    // 図でも近くにいる夫婦から、先に結ぶ。
    .sort(([a, b], [c, d]) => gap(place, a, b) - gap(place, c, d));
  for (const [a, b] of couples) {
    // 両どなりがもう埋まっている人（3人目からの相手）と、ひと回りしてしまう組は、結べない。
    if (beside.get(a)!.length > 1 || beside.get(b)!.length > 1 || root(a) === root(b)) continue;
    beside.get(a)!.push(b);
    beside.get(b)!.push(a);
    group.set(root(a), root(b));
  }

  const chains: { members: string[]; at: number }[] = [];
  const done = new Set<string>();
  for (const id of row) {
    if (done.has(id) || beside.get(id)!.length > 1) continue;
    const members: string[] = [];
    for (let next: string | undefined = id; next; ) {
      members.push(next);
      done.add(next);
      next = beside.get(next)!.find((other) => !done.has(other));
    }
    const at = members.reduce((sum, m) => sum + place.get(m)!, 0) / members.length;
    chains.push({ members, at });
  }
  return chains.sort((a, b) => a.at - b.at).map(({ members }) => ({ members, want: 0, pull: 0 }));
}

const gap = (place: Map<string, number>, a: string, b: string) =>
  Math.abs(place.get(a)! - place.get(b)!);

interface Family {
  parents: string[];
  children: string[];
}
interface Kin {
  families: Family[];
  /** 子として・親として属する家族。 */
  above: Map<string, Family[]>;
  below: Map<string, Family[]>;
}

function kinOf(unions: TreeUnion[], known: Map<string, number>): Kin {
  const kin: Kin = { families: [], above: new Map(), below: new Map() };
  const push = (map: Map<string, Family[]>, id: string, family: Family) =>
    map.set(id, [...(map.get(id) ?? []), family]);
  for (const union of unions) {
    const parents = [union.partnerAId, union.partnerBId].filter(
      (id): id is string => !!id && known.has(id),
    );
    const children = union.children.map((c) => c.personId).filter((id) => known.has(id));
    if (parents.length === 0 || children.length === 0) continue;
    const family = { parents, children: children.sort() };
    kin.families.push(family);
    for (const id of parents) push(kin.below, id, family);
    for (const id of family.children) push(kin.above, id, family);
  }
  return kin;
}

const mean = (ids: string[], turn: Map<string, number>) =>
  ids.reduce((sum, id) => sum + turn.get(id)!, 0) / ids.length;

/** 親子の向きのずれの合計。 */
function strain(kin: Kin, turn: Map<string, number>): number {
  let sum = 0;
  for (const { parents, children } of kin.families) {
    const from = mean(parents, turn);
    for (const id of children) sum += (turn.get(id)! - from) ** 2;
  }
  return sum;
}

/**
 * 1つの段を、親と子の向きに合わせて座らせ、0番の席の向きを返す。
 * 並びの順は変えずに、どの席にするかを、ずれの合計がいちばん小さくなるように選ぶ。
 */
function seatRow(chains: Chain[], slots: number, turn: Map<string, number>, kin: Kin): number {
  for (const chain of chains) {
    const wishes = chain.members.map((id) => {
      let sum = 0;
      let pull = 0;
      for (const family of kin.above.get(id) ?? []) {
        sum += mean(family.parents, turn);
        pull += 1;
      }
      for (const family of kin.below.get(id) ?? []) {
        // 夫婦の両方が数えるので、1人ぶんは半分。
        const weight = 0.5 * Math.sqrt(family.children.length);
        sum += mean(family.children, turn) * weight;
        pull += weight;
      }
      return { at: pull > 0 ? sum / pull : 0, pull };
    });
    const middle = (chain.members.length - 1) / 2;
    const pull = wishes.reduce((sum, w) => sum + w.pull, 0);
    if (pull === 0) {
      // 親も子もいない人は、いまの所に、ごく弱くとどまる。
      chain.want = mean(chain.members, turn);
      chain.pull = 0.05;
      continue;
    }
    // 夫婦の左右は、それぞれの実家や子に近いほうへ。
    const lean = wishes.reduce((sum, w, i) => sum + w.pull * w.at * (i - middle), 0);
    const centre = wishes.reduce((sum, w) => sum + w.pull * w.at, 0) / pull;
    const tilt = wishes.reduce((sum, w, i) => sum + w.pull * (i - middle), 0) * centre;
    if (lean - tilt < -1e-9) {
      chain.members.reverse();
      wishes.reverse();
    }
    chain.want =
      wishes.reduce((sum, w, i) => sum + w.pull * (w.at - (i - middle) / slots), 0) / pull;
    chain.pull = pull;
  }

  // いまの順と、向きの順に並べ替えたものの、ずれの小さいほう。
  const sorted = [...chains].sort((a, b) => a.want - b.want);
  const [kept, moved] = [seatInOrder(chains, slots), seatInOrder(sorted, slots)];
  const best = moved.cost < kept.cost * 0.98 ? moved : kept;
  if (best === moved) chains.splice(0, chains.length, ...sorted);
  chains.forEach((chain, i) => {
    chain.members.forEach((id, j) => {
      turn.set(id, best.start + (best.picks[i]! + j) / slots);
    });
  });
  return best.start;
}

/** 並びの順を守って、いちばんよい席と、0番の席の向きを選ぶ。 */
function seatInOrder(chains: Chain[], slots: number) {
  const total = chains.reduce((sum, chain) => sum + chain.members.length, 0);
  const weight = chains.reduce((sum, chain) => sum + chain.pull, 0);
  const centre = chains.reduce((sum, chain) => sum + chain.want * chain.pull, 0) / weight;
  let best = { cost: Number.POSITIVE_INFINITY, start: 0, picks: [] as number[] };
  // 輪の切れ目をどこに置くか。空いた席があるときだけ、いくつか試す。
  const tries = total === slots ? 1 : 9;
  for (let k = 0; k < tries; k++) {
    const start = centre - 0.5 + 0.5 / slots + (tries === 1 ? 0 : (k / (tries - 1) - 0.5) * 0.5);
    const { cost, picks } = choose(chains, slots, slots - total, start);
    if (cost < best.cost - 1e-12) best = { cost, start, picks };
  }

  // 席の並びごと少し回して、残ったずれを消す。
  let drift = 0;
  chains.forEach((chain, i) => {
    const middle = best.picks[i]! + (chain.members.length - 1) / 2;
    drift += (chain.want - best.start - middle / slots) * chain.pull;
  });
  return { ...best, start: best.start + drift / weight };
}

/** 順を守って席を選ぶ。spare は空いた席の数。それぞれの並びの、先頭の席の番号を返す。 */
function choose(chains: Chain[], slots: number, spare: number, start: number) {
  // cost[s] は、ここまでに空けた席が s のときの、いちばん小さなずれ。
  let cost = new Float64Array(spare + 1);
  const from: Int32Array[] = [];
  let taken = 0;
  for (const { members, want, pull } of chains) {
    const next = new Float64Array(spare + 1);
    const back = new Int32Array(spare + 1);
    let least = 0;
    for (let s = 0; s <= spare; s++) {
      if (cost[s]! < cost[least]!) least = s;
      const middle = taken + s + (members.length - 1) / 2;
      next[s] = cost[least]! + pull * (start + middle / slots - want) ** 2;
      back[s] = least;
    }
    from.push(back);
    cost = next;
    taken += members.length;
  }
  let s = 0;
  for (let i = 1; i <= spare; i++) if (cost[i]! < cost[s]!) s = i;
  const total = cost[s]!;
  const picks: number[] = [];
  for (let i = chains.length - 1; i >= 0; i--) {
    taken -= chains[i]!.members.length;
    picks[i] = taken + s;
    s = from[i]![s]!;
  }
  return { cost: total, picks };
}
