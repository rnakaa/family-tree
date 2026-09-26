import { type EconomyConfig, type ItemRarity, prices, scaledPrice, wearPrice } from '../economy.js';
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

/**
 * 売る期間（日本時間。両端を含む）。'MM-DD' なら毎年その期間（年をまたいでもよい）、
 * 'YYYY-MM-DD' ならその1回だけ。
 */
export interface LimitedWindow {
  from: string;
  to: string;
  /**
   * 1人が買える回数の上限（数を持てる品のとき。服はもともと1着まで）。
   * 上限のある品は、1回に1袋ずつ買う。
   */
  perUser?: number;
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
  /**
   * お店で買って、家族へ贈れる（#26）。無料の1日1回のプレゼントに入るかどうかは、
   * wardrobe.ts の giftableItems が決める（期間限定やレアは入らない）。
   */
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

/** 特別な品（#28）。使うと、ひろば全体に効き目がかかる（花火はその場だけ）。 */
export interface SpecialCatalogItem extends ItemBase {
  kind: 'special';
  special: {
    effect: 'scenery' | 'weather' | 'fireworks';
    /** 効き目の続く時間（花火は0。その場で打ち上げる）。 */
    hours: number;
  };
}

export type CatalogItem = WearCatalogItem | BaitCatalogItem | SpecialCatalogItem;

/**
 * 期間限定の服（#25）。毎年その季節だけお店に並ぶ。値段は economy.ts の prices.limited の範囲。
 */
const limitedWear: Record<string, { window: LimitedWindow; price: number }> = {
  'flower-crown-sakura': { window: { from: '03-20', to: '04-30' }, price: 700 },
  'straw-hat-summer': { window: { from: '07-01', to: '08-31' }, price: 600 },
  'beanie-maple': { window: { from: '09-15', to: '11-30' }, price: 800 },
  'scarf-maple': { window: { from: '09-15', to: '11-30' }, price: 600 },
  'beanie-santa': { window: { from: '12-01', to: '12-25' }, price: 1500 },
  'sweater-snow': { window: { from: '12-01', to: '12-25' }, price: 900 },
};

const wearCatalog: WearCatalogItem[] = wearItems.map((wear) => {
  const limited = limitedWear[wear.id];
  if (limited) {
    // 期間限定の服は、その期間だけお店で買える（買って贈るのはよい。無料のプレゼントや景品にはならない）。
    return {
      id: wear.id,
      kind: 'wear',
      rarity: wear.rarity,
      name: wear.name,
      price: limited.price,
      prizeOnly: false,
      giftable: true,
      stackable: false,
      limited: limited.window,
      wear,
    };
  }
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
  limited?: LimitedWindow,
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
    ...(limited ? { limited } : {}),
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
    'bait-sakura-shrimp',
    'uncommon',
    80,
    { depth: 'middle', lure: 1.4, pack: 10, color: '#f7a8b8' },
    { ja: '桜えび', en: 'Sakura shrimp', ru: 'Креветки сакура' },
    {
      ja: '春だけのエサ。桜の季節の魚がよく寄ってくる。1人3袋まで。',
      en: 'A spring-only bait that springtime fish adore. Up to 3 packs each.',
      ru: 'Весенняя наживка, которую обожает весенняя рыба. Не больше 3 пачек.',
    },
    { from: '03-20', to: '04-30', perUser: 3 },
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

/** 特別な品（#28）。値段は economy.ts の prices。宝箱からも出る。 */
const specialCatalog: SpecialCatalogItem[] = [
  {
    id: 'scenery-ticket',
    kind: 'special',
    rarity: 'rare',
    name: { ja: '景色チケット', en: 'Scenery ticket', ru: 'Билет «Пейзаж»' },
    description: {
      ja: '7日のあいだ、ひろば全体の景色を変える（夜桜・雪国・南の島・紅葉の山・星降る夜・ランタン祭り）。',
      en: 'Changes the whole plaza’s scenery for 7 days: night sakura, snow country, tropical island, autumn hills, starry night or lantern festival.',
      ru: 'На 7 дней меняет пейзаж всей площади: ночная сакура, снежный край, тропический остров, осенние горы, звёздная ночь или праздник фонарей.',
    },
    price: prices.sceneryTicket,
    prizeOnly: false,
    giftable: true,
    stackable: true,
    special: { effect: 'scenery', hours: 24 * 7 },
  },
  {
    id: 'weather-orb',
    kind: 'special',
    rarity: 'uncommon',
    name: { ja: 'お天気玉', en: 'Weather orb', ru: 'Шар погоды' },
    description: {
      ja: '1時間、ひろばのお天気を変える（雨・雪・虹）。',
      en: 'Changes the plaza’s weather for an hour: rain, snow or a rainbow.',
      ru: 'На час меняет погоду на площади: дождь, снег или радуга.',
    },
    price: prices.weatherOrb,
    prizeOnly: false,
    giftable: true,
    stackable: true,
    special: { effect: 'weather', hours: 1 },
  },
  {
    id: 'fireworks-set',
    kind: 'special',
    rarity: 'uncommon',
    name: { ja: '花火セット', en: 'Fireworks set', ru: 'Набор фейерверков' },
    description: {
      ja: 'その場で花火を打ち上げる。そのときひろばにいる家族みんなに見える。',
      en: 'Launches fireworks right away for everyone in the plaza.',
      ru: 'Сразу запускает фейерверк для всех, кто сейчас на площади.',
    },
    price: prices.fireworks,
    prizeOnly: false,
    giftable: true,
    stackable: true,
    special: { effect: 'fireworks', hours: 0 },
  },
];

/** すべての品物。 */
export const catalog: CatalogItem[] = [...wearCatalog, ...baitCatalog, ...specialCatalog];

const byId = new Map(catalog.map((item) => [item.id, item]));

/** その品の、いまの値段（オーナーが決めた倍率をかける、#30）。売らない品は null。 */
export function priceOf(item: CatalogItem, config: EconomyConfig): number | null {
  if (item.price === null) return null;
  const scale =
    item.kind === 'wear'
      ? config.priceScale.wear
      : item.kind === 'bait'
        ? config.priceScale.bait
        : config.priceScale.special;
  return scaledPrice(item.price, scale);
}

export function catalogItem(id: string): CatalogItem | undefined {
  return byId.get(id);
}

/** その日（日本時間 'YYYY-MM-DD'）が、売る期間の中か。 */
export function inWindow(window: LimitedWindow, day: string): boolean {
  if (window.from.length === 10) return window.from <= day && day <= window.to;
  const monthDay = day.slice(5);
  // 毎年の期間。12-20〜01-05 のように年をまたぐこともある。
  return window.from <= window.to
    ? window.from <= monthDay && monthDay <= window.to
    : monthDay >= window.from || monthDay <= window.to;
}

/** その日（期間の中）から見た、売る期間の最後の日（'YYYY-MM-DD'）。 */
export function windowLastDay(window: LimitedWindow, day: string): string {
  if (window.to.length === 10) return window.to;
  const year = Number(day.slice(0, 4));
  const monthDay = day.slice(5);
  // 年をまたぐ期間で、今が年の前半（終わりの側）なら、今年の日。後半なら来年の日。
  const wraps = window.from > window.to;
  const endYear = wraps && monthDay >= window.from ? year + 1 : year;
  return `${endYear}-${window.to}`;
}

/** その日（日本時間 'YYYY-MM-DD'）にお店に並ぶか。期間限定の品は、その間だけ。 */
export function onSale(item: CatalogItem, day: string): boolean {
  if (item.price === null || item.prizeOnly) return false;
  if (!item.limited) return true;
  return inWindow(item.limited, day);
}

/** 身につける物・使う物の組み合わせの場所（#36 の釣り道具、ペットなど）。 */
export const loadoutSlots = ['rod', 'reel', 'line', 'sinker', 'bait', 'pet'] as const;
export type LoadoutSlot = (typeof loadoutSlots)[number];

/** その場所に置ける品物か。 */
export function fitsLoadout(slot: LoadoutSlot, item: CatalogItem): boolean {
  return item.kind === slot;
}
