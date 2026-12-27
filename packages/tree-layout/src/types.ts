import type { ChildRelation, UnionEndReason, UnionType } from '@family-tree/shared';

/** 家系図に置かれたアイコン1つ。同じ人物が2箇所に出る場合は分身（ghost）になる。 */
export interface LayoutNode {
  /** 描画上のID。本体は personId と同じ、分身は `personId#2` のように連番が付く。 */
  id: string;
  personId: string;
  /** アイコン中心の座標。 */
  x: number;
  y: number;
  generation: number;
  blockId: string;
  /** ブロック内での並び（0が左端）。 */
  slot: number;
  /** 分身（破線の枠）。タップで本体へ移動する。 */
  isGhost: boolean;
  /** 分身のときの本体ノードID。 */
  primaryNodeId?: string;
  /** 親が隠れていて「＋両親を表示」が出せる。 */
  hasHiddenParents: boolean;
  /** 子孫を畳んでいる。 */
  hasHiddenChildren: boolean;
  /** 親側を畳める。 */
  canHideParents: boolean;
}

/** 夫婦を結ぶ水平線。 */
export interface MarriageEdge {
  id: string;
  unionId: string;
  aNodeId: string;
  bNodeId: string;
  x1: number;
  x2: number;
  y: number;
  type: UnionType;
  endReason?: UnionEndReason | null;
  /** 同じ人物の2つ目以降の婚姻で、隣り合わない相手を結ぶときの下方向のずらし量。 */
  drop: number;
  /** すでに別の場所で描いた婚姻の複製（子はそちらにぶら下がる）。 */
  duplicate: boolean;
  /** 間に別の家族が入るとき、その人たちの上を通すために持ち上げる区間。 */
  over: { left: number; right: number; y: number } | null;
  /** 上から下りてくる線をまたぐ x（小さな半円で描く）。 */
  hops: number[];
}

/** 2か所に出ている同じ人（分身と本体）を結ぶ線。 */
export interface SamePersonLink {
  id: string;
  personId: string;
  ghostNodeId: string;
  primaryNodeId: string;
  /** 分身の丸の縁。 */
  x1: number;
  y1: number;
  /** 本体の丸の縁。 */
  x2: number;
  y2: number;
  /** 横に渡すところの高さ（人の丸の上）。 */
  y: number;
}

export interface ChildLink {
  childNodeId: string;
  childPersonId: string;
  relation: ChildRelation;
  /** 子アイコン中心の x。 */
  x: number;
  /** 子アイコンの上端 y。段をそろえるために下げた子は、きょうだいより下になる。 */
  topY: number;
}

/** 婚姻線の中間から子へ下ろす線の一式。 */
export interface FamilyEdge {
  id: string;
  unionId: string;
  /** 幹の x（婚姻線の中間点。片親なら本人の中心）。 */
  originX: number;
  /** 幹の開始 y（婚姻線の高さ。片親なら名前の下。名前の文字に線を重ねない）。 */
  originY: number;
  /** 幹がつながる丸の下端 y（夫婦の線からなら originY と同じ）。名前を出さない遠目では、ここから描く。 */
  attachY: number;
  /** 片親の家族なら、その親。 */
  soloParentId: string | null;
  /** きょうだい横線の y。 */
  stemY: number;
  /** 子アイコンの上端 y（いちばん下の子）。 */
  childTopY: number;
  /** 横線の左端・右端。子が1人なら同じ値。 */
  left: number;
  right: number;
  lane: number;
  links: ChildLink[];
  /** 横線の上で他の線をまたぐ x（小さな半円で描く）。 */
  hops: number[];
}

/** 構造上の親子関係とは別に張る、点線の親子リンク（養子縁組など）。 */
export interface ExtraParentLink {
  id: string;
  unionId: string;
  childNodeId: string;
  relation: ChildRelation;
  fromX: number;
  fromY: number;
  /** FamilyEdge の attachY・soloParentId と同じ。 */
  attachY: number;
  soloParentId: string | null;
  toX: number;
  toY: number;
}

export interface LayoutBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  marriages: MarriageEdge[];
  families: FamilyEdge[];
  extraParentLinks: ExtraParentLink[];
  samePersonLinks: SamePersonLink[];
  bounds: LayoutBounds;
  /** 人物ID → 本体ノードID。検索や「自分へ移動」で使う。 */
  primaryNodeByPerson: Record<string, string>;
  /** 世代番号 → その行のアイコン中心 y。 */
  generationY: Record<number, number>;
  /** 計算にかかった時間（ミリ秒）。 */
  elapsedMs: number;
}
