/**
 * 配置の寸法。すべてCSSピクセル。既定値は要件 9章（アイコン直径。名前を大きく読めるよう、少し大きめの72px）と
 * 8章 ルール7（アイコン同士はアイコン幅の0.5倍以上あける）に合わせてある。
 */
export interface LayoutOptions {
  /** アイコン1つ分の横の占有幅（名前ラベルを含む）。 */
  nodeWidth: number;
  /** アイコン＋名前ラベルの高さ。 */
  nodeHeight: number;
  /** 丸写真の直径。 */
  iconDiameter: number;
  /** きょうだい・部分木どうしの最小すき間。 */
  minGap: number;
  /** 夫婦の間のすき間（婚姻線の長さになる）。 */
  spouseGap: number;
  /** 同じブロック内で、別の婚姻の子グループどうしを離す量。 */
  groupGap: number;
  /** 世代の行と行の間の高さ。 */
  rowGap: number;
  /** きょうだい横線のレーンの間隔。 */
  laneStep: number;
  /** 横線の一番上のレーンを、親の行の下からどれだけ下げるか。 */
  laneOffset: number;
  /** 名前の下端から、片親の線の始まりまでのすき間。 */
  labelGap: number;
}

export const defaultLayoutOptions: LayoutOptions = {
  nodeWidth: 108,
  nodeHeight: 128,
  iconDiameter: 72,
  minGap: 28,
  spouseGap: 36,
  groupGap: 44,
  rowGap: 84,
  laneStep: 14,
  laneOffset: 26,
  labelGap: 7,
};

export interface LayoutInput {
  /** 起点。省略時は既定の起点 → 最も古い世代の順に選ぶ。起点は並べ方だけを決め、誰も隠さない。 */
  startPersonId?: string | null;
  /** 見る人が親側を畳んだ人物。書いていない人の親は、いつも見せる。 */
  collapsedParents?: readonly string[];
  /** 子孫を畳んだ人物。 */
  collapsedDescendants?: readonly string[];
  /** 人物ごとの、アイコンの上端から名前・生没年の下端までの高さ。省略した人は nodeHeight とみなす。 */
  labelBottoms?: Readonly<Record<string, number>>;
  options?: Partial<LayoutOptions>;
}

export function resolveOptions(partial?: Partial<LayoutOptions>): LayoutOptions {
  return { ...defaultLayoutOptions, ...partial };
}

/** 行の上端。 */
export function rowTop(generation: number, o: LayoutOptions): number {
  return generation * (o.nodeHeight + o.rowGap);
}

/** アイコン中心の y。 */
export function rowIconCenter(generation: number, o: LayoutOptions): number {
  return rowTop(generation, o) + o.iconDiameter / 2;
}

/** アイコン下端の y。 */
export function rowIconBottom(generation: number, o: LayoutOptions): number {
  return rowTop(generation, o) + o.iconDiameter;
}
