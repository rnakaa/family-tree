import type { TreePayload, TreePerson } from '@family-tree/shared/pure';

export interface Spot {
  person: TreePerson;
  /** 枠の中の位置（0〜100）。 */
  x: number;
  y: number;
  self: boolean;
}

/** まっすぐな線。left/top から、横（w）か縦（h）に伸びる（0〜100）。 */
export interface Line {
  x: number;
  y: number;
  w: number;
  h: number;
}

const across = (from: number, to: number, y: number): Line => ({ x: from, y, w: to - from, h: 0 });
const down = (x: number, from: number, to: number): Line => ({ x, y: from, w: 0, h: to - from });

/**
 * 選ぶ画面に描く、その人のまわりの小さな家系図（親・きょうだい・本人と相手・子）。
 * 線は、家系図の画面と同じ「夫婦を結ぶ線と、その中点から子へ下りる線」。
 */
export function kinArt(
  tree: TreePayload,
  centerId: string,
  /** 狭いところに描く。きょうだいを減らし、間を広く取る。 */
  narrow = false,
): { spots: Spot[]; lines: Line[] } {
  const people = new Map(tree.persons.map((person) => [person.id, person]));
  const center = people.get(centerId);
  if (!center) return { spots: [], lines: [] };
  const known = (id: string | null | undefined) => (id ? people.get(id) : undefined);
  const isPerson = (person: TreePerson | undefined): person is TreePerson => !!person;

  const above = tree.unions.find((union) =>
    union.children.some((child) => child.personId === centerId),
  );
  const parents = above ? [known(above.partnerAId), known(above.partnerBId)].filter(isPerson) : [];
  const own = tree.unions.find(
    (union) => union.partnerAId === centerId || union.partnerBId === centerId,
  );
  const spouse = own
    ? known(own.partnerAId === centerId ? own.partnerBId : own.partnerAId)
    : undefined;
  const siblings = (above?.children ?? [])
    .map((child) => known(child.personId))
    .filter(isPerson)
    .filter((person) => person.id !== centerId)
    .slice(0, narrow ? (spouse ? 0 : 1) : 2);
  const children = (own?.children ?? [])
    .map((child) => known(child.personId))
    .filter(isPerson)
    .slice(0, narrow ? 2 : 3);

  const rows = [parents.length > 0, true, children.length > 0];
  const count = rows.filter(Boolean).length;
  const levels = count === 1 ? [50] : count === 2 ? [27, 73] : [14, 50, 86];
  let next = 0;
  const [top, middle, bottom] = rows.map((used) => (used ? levels[next++]! : 0)) as [
    number,
    number,
    number,
  ];

  const spots: Spot[] = [];
  const lines: Line[] = [];
  const put = (person: TreePerson, x: number, y: number) =>
    spots.push({ person, x, y, self: person.id === centerId });

  // 本人の段：きょうだい・本人・相手を、真ん中にそろえて並べる。
  const row = [...siblings, center, ...(spouse ? [spouse] : [])];
  const gap = Math.min(narrow ? 46 : 27, 84 / Math.max(1, row.length));
  const at = (index: number) => 50 + (index - (row.length - 1) / 2) * gap;
  row.forEach((person, index) => {
    put(person, at(index), middle);
  });
  const mine = at(siblings.length);

  if (parents.length > 0) {
    const from = at(0);
    const mid = (from + mine) / 2;
    const bus = (top + middle) / 2;
    const reach = narrow ? 22 : 14;
    if (parents.length === 2) {
      put(parents[0]!, mid - reach, top);
      put(parents[1]!, mid + reach, top);
      lines.push(across(mid - reach, mid + reach, top));
    } else put(parents[0]!, mid, top);
    lines.push(down(mid, top, bus));
    if (siblings.length > 0) lines.push(across(from, mine, bus));
    for (let index = 0; index <= siblings.length; index++) lines.push(down(at(index), bus, middle));
  }
  if (spouse) lines.push(across(mine, mine + gap, middle));
  if (children.length > 0) {
    const mid = spouse ? mine + gap / 2 : mine;
    const bus = (middle + bottom) / 2;
    const width = Math.min(narrow ? 44 : 26, 90 / children.length);
    // 端の子が枠からはみ出さないよう、段ごと内側へ寄せる。
    const half = ((children.length - 1) / 2) * width;
    const shift = Math.min(Math.max(mid, 9 + half), 91 - half);
    lines.push(down(mid, middle, bus));
    const xs = children.map((_, index) => shift - half + index * width);
    lines.push(across(Math.min(mid, ...xs), Math.max(mid, ...xs), bus));
    children.forEach((child, index) => {
      put(child, xs[index]!, bottom);
      lines.push(down(xs[index]!, bus, bottom));
    });
  }
  return { spots, lines };
}
