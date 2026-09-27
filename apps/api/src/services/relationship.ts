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
  if (fromId === toId) return { up: 0, down: 0, inLaw: false, label: label(0, 0, false, locale) };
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

/**
 * 続柄の呼び名（rnakaa/family-tree#16）。
 * up は共通の祖先までさかのぼる世代の数、down はそこから相手まで下る世代の数。
 */
function label(up: number, down: number, inLaw: boolean, locale: Locale): string {
  if (locale === 'en') return enLabel(up, down, inLaw);
  if (locale === 'ru') return ruLabel(up, down, inLaw);
  return jaLabel(up, down, inLaw);
}

const jaAncestor = ['本人', '親', '祖父母', '曽祖父母', '高祖父母'];
const jaDescendant = ['本人', '子', '孫', 'ひ孫', '玄孫', '来孫'];

function jaLabel(up: number, down: number, inLaw: boolean): string {
  const suffix = inLaw ? 'の配偶者' : '';
  if (down === 0) return (jaAncestor[up] ?? `${up}代前の先祖`) + suffix;
  if (up === 0) return (jaDescendant[down] ?? `${down}代下の子孫`) + suffix;
  if (up === 1 && down === 1) return `きょうだい${suffix}`;
  if (up === 1) return (down === 2 ? '甥・姪' : `${down - 1}親等下の甥・姪`) + suffix;
  if (down === 1) return (up === 2 ? 'おじ・おば' : '大おじ・大おば') + suffix;
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const base = degree === 1 ? 'いとこ' : degree === 2 ? 'はとこ' : `${degree}いとこ`;
  return (removed === 0 ? base : `${base}違い（${removed}世代差）`) + suffix;
}

function ordinal(n: number): string {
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

/**
 * 英語の呼び名。祖父母は grandparent、曽祖父母は great-grandparent、
 * その上は 2nd great-grandparent と数える（系図でよく使う言い方）。
 */
function enLabel(up: number, down: number, inLaw: boolean): string {
  const suffix = inLaw ? "'s spouse" : '';
  const greats = (n: number, word: string) =>
    n === 1 ? `great-${word}` : `${ordinal(n)} great-${word}`;
  if (up === 0 && down === 0) return 'self';
  if (down === 0) {
    const name = up === 1 ? 'parent' : up === 2 ? 'grandparent' : greats(up - 2, 'grandparent');
    return name + suffix;
  }
  if (up === 0) {
    const name = down === 1 ? 'child' : down === 2 ? 'grandchild' : greats(down - 2, 'grandchild');
    return name + suffix;
  }
  if (up === 1 && down === 1) return `sibling${suffix}`;
  if (up === 1) return (down === 2 ? 'niece/nephew' : greats(down - 2, 'niece/nephew')) + suffix;
  if (down === 1) return (up === 2 ? 'aunt/uncle' : greats(up - 2, 'aunt/uncle')) + suffix;
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const base = `${ordinal(degree)} cousin`;
  if (removed === 0) return base + suffix;
  const times = removed === 1 ? 'once' : removed === 2 ? 'twice' : `${removed} times`;
  return `${base} ${times} removed${suffix}`;
}

/** ロシア語の「世代」の形（1 поколение、2 поколения、5 поколений）。 */
function ruGenerations(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'поколение';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'поколения';
  return 'поколений';
}

const ruAncestor = [
  'это вы',
  'родитель',
  'дедушка/бабушка',
  'прадедушка/прабабушка',
  'прапрадедушка/прапрабабушка',
];
const ruDescendant = [
  'это вы',
  'ребёнок',
  'внук/внучка',
  'правнук/правнучка',
  'праправнук/праправнучка',
];
const ruCousins = [
  '',
  'двоюродный брат/сестра',
  'троюродный брат/сестра',
  'четвероюродный брат/сестра',
];

/**
 * ロシア語の呼び名。性別で形が変わる言葉なので、日本語の「おじ・おば」と同じく両方を並べる。
 * 配偶者の側は、格の変化を避けて「（по браку）」を添える。
 */
function ruLabel(up: number, down: number, inLaw: boolean): string {
  const suffix = inLaw ? ' (по браку)' : '';
  if (up === 0 && down === 0) return 'это вы';
  if (down === 0) return (ruAncestor[up] ?? `предок в ${up}-м поколении`) + suffix;
  if (up === 0) return (ruDescendant[down] ?? `потомок в ${down}-м поколении`) + suffix;
  if (up === 1 && down === 1) return `брат/сестра${suffix}`;
  if (up === 1) {
    const name =
      down === 2
        ? 'племянник/племянница'
        : down === 3
          ? 'внучатый племянник/внучатая племянница'
          : `племянник/племянница в ${down - 1}-м колене`;
    return name + suffix;
  }
  if (down === 1) {
    const name =
      up === 2
        ? 'дядя/тётя'
        : up === 3
          ? 'двоюродный дедушка/двоюродная бабушка'
          : up === 4
            ? 'двоюродный прадедушка/двоюродная прабабушка'
            : `брат/сестра предка в ${up - 1}-м поколении`;
    return name + suffix;
  }
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const base = ruCousins[degree] ?? `${degree + 1}-юродный брат/сестра`;
  const gap = removed === 0 ? '' : ` (разница в ${removed} ${ruGenerations(removed)})`;
  return base + gap + suffix;
}
