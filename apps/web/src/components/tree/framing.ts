import type { TreePayload } from '@family-tree/shared/pure';
import type { LayoutResult } from '@family-tree/tree-layout';

/** 図を見せてよい範囲（画面の px）。ナビや詳細パネルに隠れるところを除いたもの。 */
export interface Pane {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface View {
  x: number;
  y: number;
  zoom: number;
}

/**
 * その人のいちばん近い家族を、見せたい順に（本人・親・配偶者・子・きょうだい）。
 * 最初の画面に、ひとまとまりで見せる。
 */
export function closeFamily(payload: TreePayload, personId: string): Set<string> {
  const parents: string[] = [];
  const own: string[] = [];
  const siblings: string[] = [];
  for (const union of payload.unions) {
    const partners = [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
    const children = union.children.map((child) => child.personId);
    if (partners.includes(personId)) own.push(...partners, ...children);
    if (children.includes(personId)) {
      parents.push(...partners);
      siblings.push(...children);
    }
  }
  return new Set([personId, ...parents, ...own, ...siblings]);
}

/** 祖父母・曽祖父母を、近い世代から順に。最初の画面に、入るところまで見せる。 */
export function elders(payload: TreePayload, personId: string): string[][] {
  const parentsOf = (ids: string[]) => [
    ...new Set(
      payload.unions
        .filter((union) => union.children.some((child) => ids.includes(child.personId)))
        .flatMap((union) => [union.partnerAId, union.partnerBId])
        .filter((id): id is string => !!id),
    ),
  ];
  const grandparents = parentsOf(parentsOf([personId]));
  return [grandparents, parentsOf(grandparents)].filter((row) => row.length > 0);
}

const HALF_WIDTH = 60;
const ABOVE = 48;
const BELOW = 100;

/**
 * 近い家族と、できれば祖父母・曽祖父母（above）まで入り、しかも名前が読める大きさで、本人を中心に近いところへ置く。
 * 大家族で全部は入らないときは、字の大きさを優先して、遠い人から画面の外へ出す。
 */
export function frameFamily(
  layout: LayoutResult,
  personId: string,
  family: ReadonlySet<string>,
  pane: Pane,
  { min = 0.72, max = 1.05, above = [] as string[][] } = {},
): View | null {
  const self = layout.nodes.find((node) => node.id === layout.primaryNodeByPerson[personId]);
  if (!self) return null;
  const width = pane.right - pane.left;
  const height = pane.bottom - pane.top;
  const box = { left: self.x, right: self.x, top: self.y, bottom: self.y };
  const including = (ids: string[]) => {
    const next = { ...box };
    for (const id of ids) {
      const node = layout.nodes.find((item) => item.id === layout.primaryNodeByPerson[id]);
      if (!node) continue;
      next.left = Math.min(next.left, node.x);
      next.right = Math.max(next.right, node.x);
      next.top = Math.min(next.top, node.y);
      next.bottom = Math.max(next.bottom, node.y);
    }
    return next;
  };
  const wideEnough = (next: typeof box) => (next.right - next.left + HALF_WIDTH * 2) * min <= width;
  // 見せたい順に、読める大きさのまま入るところまで足していく。
  for (const id of family) {
    const next = including([id]);
    if (wideEnough(next)) Object.assign(box, next);
  }
  // 祖父母より上は、その世代がそろって縦にも横にも入るときだけ足す。
  for (const row of above) {
    const next = including(row);
    if (!wideEnough(next) || (next.bottom - next.top + ABOVE + BELOW) * min > height) break;
    Object.assign(box, next);
  }
  const fit = Math.min(
    width / (box.right - box.left + HALF_WIDTH * 2),
    height / (box.bottom - box.top + ABOVE + BELOW),
  );
  const zoom = Math.min(max, Math.max(min, fit));

  // 家族の真ん中を画面の真ん中へ。ただし本人は、必ず画面の中に入れる。
  const place = (
    low: number,
    high: number,
    me: number,
    size: number,
    before: number,
    after: number,
  ) => {
    const room = size / zoom;
    const middle = (low - before + high + after) / 2;
    const start = middle - room / 2;
    return Math.min(me - before, Math.max(me + after - room, start));
  };
  const left = place(box.left, box.right, self.x, width, HALF_WIDTH, HALF_WIDTH);
  const top = place(box.top, box.bottom, self.y, height, ABOVE, BELOW);
  return { x: pane.left - left * zoom, y: pane.top - top * zoom, zoom };
}

/**
 * 押した人が、開いた詳細パネルやナビの下に隠れるときだけ、見えるところまで図を寄せる。
 * 見えているなら動かさない（押すたびに図が動くと、どこを見ていたか分からなくなる）。
 */
export function reveal(view: View, point: { x: number; y: number }, pane: Pane): View | null {
  const x = point.x * view.zoom + view.x;
  const y = point.y * view.zoom + view.y;
  const margin = Math.min(76, (pane.right - pane.left) / 3);
  const toX = Math.min(pane.right - margin, Math.max(pane.left + margin, x));
  const toY = Math.min(pane.bottom - margin, Math.max(pane.top + margin * 0.7, y));
  if (Math.abs(toX - x) < 1 && Math.abs(toY - y) < 1) return null;
  return { x: view.x + toX - x, y: view.y + toY - y, zoom: view.zoom };
}

/**
 * 人（丸と名前）がカードの下に隠れるとき、上か右へずらして外へ出す場所。隠れなければ null。
 * 上へ大きく動かすと、つなぐ先になる親の代が画面から出てしまうので、右へのほうを倍まで選ぶ。
 * 右へ出すと画面からはみ出す（スマホのように、カードが横いっぱいの）ときは、上へ出す。
 */
export function clearOf(
  view: View,
  point: { x: number; y: number },
  card: Pane,
  width = window.innerWidth,
): View | null {
  const x = point.x * view.zoom + view.x;
  const y = point.y * view.zoom + view.y;
  const half = 48 * view.zoom + 12;
  const below = 84 * view.zoom + 12;
  const hidden =
    x + half > card.left && x - half < card.right && y + below > card.top && y - half < card.bottom;
  if (!hidden) return null;
  const up = y + below - card.top;
  const right = card.right - (x - half);
  return right < up * 2 && x + right + half < width
    ? { ...view, x: view.x + right }
    : { ...view, y: view.y - up };
}
