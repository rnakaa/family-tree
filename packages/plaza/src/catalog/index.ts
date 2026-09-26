import { type ItemRarity, wearPrice } from '../economy.js';
import { type WearItem, wearItems } from '../wardrobe.js';

/**
 * 品物の表（rnakaa/family-tree#24）。服・釣り道具・エサ・特別な品・ペットなど、ひろばの品物を
 * すべてここにまとめる（サーバーと画面の両方で使う）。値段と当たり方の数字は economy.ts。
 * id は保存済みの持ち物やアバターが指しているので、一度決めたら変えない。
 */

export const itemKinds = [
  'wear',
  'rod',
  'reel',
  'line',
  'sinker',
  'bait',
  'special',
  'pet',
  'emote',
  'title',
  'aquarium-slot',
] as const;
export type ItemKind = (typeof itemKinds)[number];

export interface ItemText {
  ja: string;
  en: string;
  ru: string;
}

/** 売る期間（日本時間の日付 'YYYY-MM-DD'。両端を含む）。 */
export interface LimitedWindow {
  from: string;
  to: string;
}

interface ItemBase {
  id: string;
  kind: ItemKind;
  rarity: ItemRarity;
  name: ItemText;
  description?: ItemText;
  /** お店で売るときの値段（売らない物は null）。 */
  price: number | null;
  /** 景品・実績・トーナメントでしか手に入らない（お店に並べない）。 */
  prizeOnly: boolean;
  /** 家族へのプレゼントにできる。 */
  giftable: boolean;
  /** エサのように、数を持てる。 */
  stackable: boolean;
  /** 期間限定で売る品（その間だけお店に並ぶ）。 */
  limited?: LimitedWindow;
}

/** 服。見本（形と色）は wardrobe.ts の WearItem。 */
export interface WearCatalogItem extends ItemBase {
  kind: 'wear';
  wear: WearItem;
}

/** エサ（#36）。深さと、魚の寄りやすさ。お店では何個かまとめて売る。 */
export interface BaitCatalogItem extends ItemBase {
  kind: 'bait';
  bait: {
    /** 届く深さ（深いほど、めずらしい魚が来る）。 */
    depth: 'shallow' | 'middle' | 'deep';
    /** 魚の寄りやすさ（1がふつう）。 */
    lure: number;
    /** お店の1袋に入っている数。 */
    pack: number;
    /** 見本の色。 */
    color: string;
  };
}

export type CatalogItem = WearCatalogItem | BaitCatalogItem;

const wearCatalog: WearCatalogItem[] = wearItems.map((wear) => {
  // 最初からみんなが持っている服は売らない。レア以上は、景品などでしか手に入らない。
  const common = wear.rarity === 'common' || wear.rarity === 'uncommon';
  return {
    id: wear.id,
    kind: 'wear',
    rarity: wear.rarity,
    name: wear.name,
    price: common && !wear.starter ? wearPrice(wear.rarity, wear.id) : null,
    prizeOnly: !common,
    giftable: common,
    stackable: false,
    wear,
  };
});

function bait(
  id: string,
  rarity: ItemRarity,
  price: number,
  bait: BaitCatalogItem['bait'],
  name: ItemText,
  description: ItemText,
): BaitCatalogItem {
  return {
    id,
    kind: 'bait',
    rarity,
    name,
    description,
    price,
    prizeOnly: false,
    giftable: true,
    stackable: true,
    bait,
  };
}

/** エサ。値段は10個入りの1袋（economy.ts の prices.bait の範囲）。 */
const baitCatalog: BaitCatalogItem[] = [
  bait(
    'bait-worm',
    'common',
    20,
    { depth: 'shallow', lure: 1, pack: 10, color: '#c9776b' },
    { ja: 'ミミズ', en: 'Worms', ru: 'Черви' },
    {
      ja: '浅いところの魚がよく寄ってくる、いちばんふつうのエサ。',
      en: 'The everyday bait. Fish near the surface love it.',
      ru: 'Самая обычная наживка. Её любит рыба у поверхности.',
    },
  ),
  bait(
    'bait-shrimp',
    'uncommon',
    60,
    { depth: 'middle', lure: 1.3, pack: 10, color: '#f2a07b' },
    { ja: 'エビ', en: 'Shrimp', ru: 'Креветки' },
    {
      ja: '少し深いところまで届く。めずらしい魚が来やすい。',
      en: 'Reaches a little deeper, where uncommon fish swim.',
      ru: 'Опускается глубже, туда, где водится редкая рыба.',
    },
  ),
  bait(
    'bait-squid',
    'rare',
    150,
    { depth: 'deep', lure: 1.6, pack: 10, color: '#e8e1f5' },
    { ja: 'イカの切り身', en: 'Squid strips', ru: 'Кусочки кальмара' },
    {
      ja: '深い海まで届く特別なエサ。大物やレアな魚をねらえる。',
      en: 'A special bait for the deep sea. Big and rare fish bite on it.',
      ru: 'Особая наживка для глубины. На неё клюёт крупная и редкая рыба.',
    },
  ),
];

/** すべての品物。 */
export const catalog: CatalogItem[] = [...wearCatalog, ...baitCatalog];

const byId = new Map(catalog.map((item) => [item.id, item]));

export function catalogItem(id: string): CatalogItem | undefined {
  return byId.get(id);
}

/** その日（日本時間 'YYYY-MM-DD'）にお店に並ぶか。期間限定の品は、その間だけ。 */
export function onSale(item: CatalogItem, day: string): boolean {
  if (item.price === null || item.prizeOnly) return false;
  if (!item.limited) return true;
  return item.limited.from <= day && day <= item.limited.to;
}

/** 身につける物・使う物の組み合わせの場所（#36 の釣り道具、ペットなど）。 */
export const loadoutSlots = ['rod', 'reel', 'line', 'sinker', 'bait', 'pet'] as const;
export type LoadoutSlot = (typeof loadoutSlots)[number];

/** その場所に置ける品物か。 */
export function fitsLoadout(slot: LoadoutSlot, item: CatalogItem): boolean {
  return item.kind === slot;
}
