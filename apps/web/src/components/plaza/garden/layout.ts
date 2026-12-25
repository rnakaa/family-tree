import type { GardenBed } from '@family-tree/plaza';

/**
 * 花壇の並び（#45）。花壇は1ページ分ずつ横に並べ、ページを変えるとカメラが横にすべる。
 * いまのページと、両どなりのページだけを描く。
 */

export interface GardenLayout {
  columns: number;
  rows: number;
}

/** 縦長の画面は2列×3段、横長は3列×2段。 */
export function gardenLayout(portrait: boolean): GardenLayout {
  return portrait ? { columns: 2, rows: 3 } : { columns: 3, rows: 2 };
}

/** 花壇の大きさ（m）。枠の外まで。 */
export const BED_W = 1.9;
export const BED_D = 1.15;
/** 土の高さ（花の根もと）。 */
export const SOIL_TOP = 0.24;

export const GAP_X = 0.85;
export const GAP_Z = 1.25;
export const PAGE_GAP = 3;

export function pageWidth(layout: GardenLayout): number {
  return layout.columns * BED_W + (layout.columns - 1) * GAP_X;
}

export function pageDepth(layout: GardenLayout): number {
  return layout.rows * BED_D + (layout.rows - 1) * GAP_Z;
}

/** ページの真ん中の x。 */
export function pageX(page: number, layout: GardenLayout): number {
  return page * (pageWidth(layout) + PAGE_GAP);
}

/** 奥の生け垣の z。 */
export function hedgeZ(layout: GardenLayout): number {
  return -pageDepth(layout) / 2 - 1.35;
}

/** 何番目の花壇が、庭のどこにあるか。 */
export function bedPosition(index: number, layout: GardenLayout): { x: number; z: number } {
  const size = layout.columns * layout.rows;
  const within = index % size;
  const column = within % layout.columns;
  const row = Math.floor(within / layout.columns);
  return {
    x:
      pageX(Math.floor(index / size), layout) +
      (column - (layout.columns - 1) / 2) * (BED_W + GAP_X),
    z: (row - (layout.rows - 1) / 2) * (BED_D + GAP_Z),
  };
}

export interface PlacedBed {
  bed: GardenBed;
  index: number;
  x: number;
  z: number;
}

/** いまのページと、両どなりのページの花壇（描くのはこれだけ）。 */
export function placeBeds(beds: GardenBed[], page: number, layout: GardenLayout): PlacedBed[] {
  const size = layout.columns * layout.rows;
  const from = Math.max(0, (page - 1) * size);
  const to = Math.min(beds.length, (page + 2) * size);
  return beds.slice(from, to).map((bed, offset) => {
    const index = from + offset;
    return { bed, index, ...bedPosition(index, layout) };
  });
}

/** 何番目の花壇が、どのページにあるか。 */
export function pageOf(index: number, layout: GardenLayout): number {
  return Math.floor(index / (layout.columns * layout.rows));
}

/** 名札（HTML）や生き物のボタンを、庭の中の位置へ動かす係の入れ物。 */
export class TagRegistry {
  readonly elements = new Map<string, HTMLElement>();
  set(id: string, element: HTMLElement | null): void {
    if (element) this.elements.set(id, element);
    else this.elements.delete(id);
  }
}

/** 水をやった・咲いた・起きたときの動き（花壇ごと）。 */
export interface BedEvent {
  personId: string;
  kind: 'water' | 'bloom' | 'wake' | 'grow' | 'cut';
  at: number;
}

/** 文字から決まる乱数（どの画面でも同じ並びになる）。 */
export function seeded(key: string): () => number {
  let hash = 2166136261;
  for (const char of key) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
