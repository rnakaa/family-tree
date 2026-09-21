import type { Locale, TreePayload } from '@family-tree/shared';

/**
 * 「あなたから見て、この人は大叔父です」の続柄を出す（要件 6章・12章）。
 * 共通の祖先までの世代差から、日本語と英語の呼び方を組み立てる。
 */
export interface Kinship {
  /** 自分から共通祖先までの世代数。 */
  up: number;
  /** 共通祖先から相手までの世代数。 */
  down: number;
  /** 配偶者を1回はさんでいる（義理）。 */
  inLaw: boolean;
  label: string;
}

interface Edges {
  parents: Map<string, string[]>;
  spouses: Map<string, string[]>;
}

function buildEdges(payload: TreePayload): Edges {
  const parents = new Map<string, string[]>();
  const spouses = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const union of payload.unions) {
    for (const child of union.children) {
      if (union.partnerAId) push(parents, child.personId, union.partnerAId);
      if (union.partnerBId) push(parents, child.personId, union.partnerBId);
    }
    if (union.partnerAId && union.partnerBId) {
      push(spouses, union.partnerAId, union.partnerBId);
      push(spouses, union.partnerBId, union.partnerAId);
    }
  }
  return { parents, spouses };
}

/** 自分の祖先を、世代差つきで集める。 */
function ancestorDistances(edges: Edges, start: string, maxDepth = 24): Map<string, number> {
  const distances = new Map<string, number>([[start, 0]]);
  const queue: [string, number][] = [[start, 0]];
  for (let head = 0; head < queue.length; head++) {
    const [personId, depth] = queue[head]!;
    if (depth >= maxDepth) continue;
    for (const parent of edges.parents.get(personId) ?? []) {
      if (distances.has(parent)) continue;
      distances.set(parent, depth + 1);
      queue.push([parent, depth + 1]);
    }
  }
  return distances;
}

export function kinship(
  payload: TreePayload,
  fromId: string,
  toId: string,
  locale: Locale = 'ja',
): Kinship | null {
  if (fromId === toId)
    return { up: 0, down: 0, inLaw: false, label: locale === 'ja' ? '本人' : 'self' };
  const edges = buildEdges(payload);
  const mine = ancestorDistances(edges, fromId);

  const direct = closest(edges, mine, toId);
  if (direct)
    return { ...direct, inLaw: false, label: label(direct.up, direct.down, false, locale) };

  // 血縁でなければ、相手の配偶者をたどって「義理の〜」を探す。
  for (const spouse of edges.spouses.get(toId) ?? []) {
    const viaSpouse = closest(edges, mine, spouse);
    if (viaSpouse)
      return {
        ...viaSpouse,
        inLaw: true,
        label: label(viaSpouse.up, viaSpouse.down, true, locale),
      };
  }
  return null;
}

function closest(
  edges: Edges,
  mine: Map<string, number>,
  toId: string,
): { up: number; down: number } | null {
  const theirs = ancestorDistances(edges, toId);
  let best: { up: number; down: number } | null = null;
  for (const [ancestor, down] of theirs) {
    const up = mine.get(ancestor);
    if (up === undefined) continue;
    const candidate = { up, down };
    if (!best || up + down < best.up + best.down) best = candidate;
  }
  return best;
}

const jaAncestor = ['本人', '親', '祖父母', '曽祖父母', '高祖父母'];
const jaDescendant = ['本人', '子', '孫', 'ひ孫', '玄孫', '来孫'];

function ordinal(n: number, locale: Locale): string {
  if (locale === 'ja') return `${n}`;
  const suffix =
    n % 10 === 1 && n % 100 !== 11
      ? 'st'
      : n % 10 === 2 && n % 100 !== 12
        ? 'nd'
        : n % 10 === 3 && n % 100 !== 13
          ? 'rd'
          : 'th';
  return `${n}${suffix}`;
}

function label(up: number, down: number, inLaw: boolean, locale: Locale): string {
  const ja = locale === 'ja';
  const suffix = inLaw ? (ja ? 'の配偶者' : "'s spouse") : '';
  if (down === 0) {
    const name = ja
      ? (jaAncestor[up] ?? `${up}代前の先祖`)
      : up === 1
        ? 'parent'
        : `${ordinal(up - 1, locale)} great-grandparent`;
    return name + suffix;
  }
  if (up === 0) {
    const name = ja
      ? (jaDescendant[down] ?? `${down}代下の子孫`)
      : down === 1
        ? 'child'
        : `${ordinal(down - 1, locale)} great-grandchild`;
    return name + suffix;
  }
  if (up === 1 && down === 1) return (ja ? 'きょうだい' : 'sibling') + suffix;
  if (up === 1) {
    const name = ja
      ? down === 2
        ? '甥・姪'
        : `${down - 1}親等下の甥・姪`
      : down === 2
        ? 'niece/nephew'
        : `${ordinal(down - 2, locale)} great-niece/nephew`;
    return name + suffix;
  }
  if (down === 1) {
    const name = ja
      ? up === 2
        ? 'おじ・おば'
        : '大おじ・大おば'
      : up === 2
        ? 'aunt/uncle'
        : `${ordinal(up - 2, locale)} great-aunt/uncle`;
    return name + suffix;
  }
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  if (ja) {
    const base = degree === 1 ? 'いとこ' : degree === 2 ? 'はとこ' : `${degree}いとこ`;
    return (removed === 0 ? base : `${base}違い（${removed}世代差）`) + suffix;
  }
  const base = `${ordinal(degree, locale)} cousin`;
  return (removed === 0 ? base : `${base} ${removed} times removed`) + suffix;
}
