import type { ItemRarity } from './economy.js';

/**
 * きせかえ（rnakaa/family-tree#8）。帽子・上着・ズボン（スカート）・メガネ・飾りの5か所に、
 * 持っている服を1つずつ着られる。お店の値段などは catalog/（#24）が持つ。
 *
 * - common（ふつう）：最初から持っているものと、プレゼントで贈れるもの
 * - uncommon（めずらしい）：プレゼントで贈れる
 * - rare（レア）・epic（エピック）：ゲームの景品などでしか手に入らない
 */

export const slots = ['hat', 'top', 'bottom', 'glasses', 'accessory'] as const;
export type Slot = (typeof slots)[number];

export type Rarity = ItemRarity;

export interface ItemName {
  ja: string;
  en: string;
  ru: string;
}

export interface WearItem {
  id: string;
  slot: Slot;
  rarity: Rarity;
  /** 形（画面がこれを見て作り分ける）。 */
  style: string;
  color: string;
  /** 模様や飾りの色。 */
  accent?: string;
  name: ItemName;
  /** 最初からみんなが持っている。 */
  starter?: boolean;
  /** 期間限定でお店に並ぶ（売る期間と値段は catalog/ が持つ）。プレゼントや景品にはならない。 */
  limited?: boolean;
}

function item(
  id: string,
  slot: Slot,
  rarity: Rarity,
  style: string,
  color: string,
  name: ItemName,
  extra: { accent?: string; starter?: boolean; limited?: boolean } = {},
): WearItem {
  return { id, slot, rarity, style, color, name, ...extra };
}

export const wearItems: WearItem[] = [
  // 帽子
  item(
    'cap-red',
    'hat',
    'common',
    'cap',
    '#e0584a',
    { ja: '赤いキャップ', en: 'Red cap', ru: 'Красная кепка' },
    { accent: '#fff4e8', starter: true },
  ),
  item(
    'beanie-sky',
    'hat',
    'common',
    'beanie',
    '#6fa8dc',
    { ja: '空色のニット帽', en: 'Sky beanie', ru: 'Голубая шапка' },
    { accent: '#ffffff', starter: true },
  ),
  item(
    'straw-hat',
    'hat',
    'common',
    'straw',
    '#e8c97a',
    { ja: '麦わら帽子', en: 'Straw hat', ru: 'Соломенная шляпа' },
    { accent: '#d9534a' },
  ),
  item('beret-wine', 'hat', 'uncommon', 'beret', '#8c3b52', {
    ja: 'ワイン色のベレー帽',
    en: 'Wine beret',
    ru: 'Винный берет',
  }),
  item('ribbon-pink', 'hat', 'uncommon', 'ribbon', '#ff8fb8', {
    ja: '大きなリボン',
    en: 'Big ribbon',
    ru: 'Большой бант',
  }),
  item(
    'flower-crown',
    'hat',
    'uncommon',
    'flowers',
    '#7fb36a',
    { ja: '花かんむり', en: 'Flower crown', ru: 'Венок' },
    { accent: '#ffd1e3' },
  ),
  item(
    'party-hat',
    'hat',
    'uncommon',
    'party',
    '#8ec5ff',
    { ja: 'パーティー帽', en: 'Party hat', ru: 'Праздничный колпак' },
    { accent: '#ffe066' },
  ),
  item(
    'crown-gold',
    'hat',
    'rare',
    'crown',
    '#f3c24f',
    { ja: '金のかんむり', en: 'Golden crown', ru: 'Золотая корона' },
    { accent: '#e0584a' },
  ),
  item(
    'witch-hat',
    'hat',
    'rare',
    'witch',
    '#4a3b6b',
    { ja: '魔法使いの帽子', en: 'Wizard hat', ru: 'Шляпа волшебника' },
    { accent: '#f3c24f' },
  ),
  item(
    'bunny-ears',
    'hat',
    'rare',
    'bunny',
    '#fff7f2',
    { ja: 'うさ耳', en: 'Bunny ears', ru: 'Заячьи ушки' },
    { accent: '#ffb3c8' },
  ),
  item('halo', 'hat', 'rare', 'halo', '#ffe27a', { ja: '天使の輪', en: 'Halo', ru: 'Нимб' }),

  // 上着
  item(
    'tee-sky',
    'top',
    'common',
    'plain',
    '#7cc2e8',
    { ja: '空色のTシャツ', en: 'Sky tee', ru: 'Голубая футболка' },
    { starter: true },
  ),
  item(
    'tee-lemon',
    'top',
    'common',
    'plain',
    '#f7d86b',
    { ja: 'レモン色のTシャツ', en: 'Lemon tee', ru: 'Лимонная футболка' },
    { starter: true },
  ),
  item('tee-coral', 'top', 'common', 'plain', '#f2837a', {
    ja: 'さんご色のTシャツ',
    en: 'Coral tee',
    ru: 'Коралловая футболка',
  }),
  item(
    'stripe-navy',
    'top',
    'common',
    'stripes',
    '#fdfaf3',
    { ja: 'ボーダーシャツ', en: 'Striped shirt', ru: 'Тельняшка' },
    { accent: '#34427a' },
  ),
  item(
    'dots-pink',
    'top',
    'uncommon',
    'dots',
    '#ffb7cf',
    { ja: '水玉のシャツ', en: 'Polka-dot shirt', ru: 'Рубашка в горошек' },
    { accent: '#ffffff' },
  ),
  item(
    'checks-green',
    'top',
    'uncommon',
    'checks',
    '#8cc084',
    { ja: 'チェックのシャツ', en: 'Plaid shirt', ru: 'Рубашка в клетку' },
    { accent: '#4f7f4a' },
  ),
  item(
    'hearts-lilac',
    'top',
    'uncommon',
    'hearts',
    '#c9b3f0',
    { ja: 'ハートのセーター', en: 'Heart sweater', ru: 'Свитер с сердечками' },
    { accent: '#ff7aa8' },
  ),
  item('rainbow-top', 'top', 'rare', 'rainbow', '#ff6b6b', {
    ja: 'にじ色のシャツ',
    en: 'Rainbow shirt',
    ru: 'Радужная рубашка',
  }),
  item(
    'starry-top',
    'top',
    'rare',
    'stars',
    '#2f3a6b',
    { ja: '星空のシャツ', en: 'Starry shirt', ru: 'Звёздная рубашка' },
    { accent: '#ffe27a' },
  ),
  item(
    'gold-top',
    'top',
    'rare',
    'shiny',
    '#f3c24f',
    { ja: 'きんきらのシャツ', en: 'Shiny gold shirt', ru: 'Золотая рубашка' },
    { accent: '#fff3c4' },
  ),

  // ズボン・スカート
  item(
    'pants-denim',
    'bottom',
    'common',
    'pants',
    '#4a6fa5',
    { ja: 'デニム', en: 'Denim', ru: 'Джинсы' },
    { starter: true },
  ),
  item('pants-khaki', 'bottom', 'common', 'pants', '#b89b6a', {
    ja: 'チノパン',
    en: 'Chinos',
    ru: 'Чиносы',
  }),
  item('pants-cherry', 'bottom', 'common', 'pants', '#c2455d', {
    ja: 'さくらんぼ色のズボン',
    en: 'Cherry pants',
    ru: 'Вишнёвые брюки',
  }),
  item(
    'skirt-pink',
    'bottom',
    'uncommon',
    'skirt',
    '#ff9fc4',
    { ja: 'ピンクのスカート', en: 'Pink skirt', ru: 'Розовая юбка' },
    { accent: '#4d5673' },
  ),
  item(
    'skirt-plaid',
    'bottom',
    'uncommon',
    'skirt',
    '#d4574f',
    { ja: 'チェックのスカート', en: 'Plaid skirt', ru: 'Клетчатая юбка' },
    { accent: '#4d5673' },
  ),
  item(
    'tutu',
    'bottom',
    'rare',
    'tutu',
    '#ffd1e3',
    { ja: 'チュチュ', en: 'Tutu', ru: 'Пачка' },
    { accent: '#fff3f8' },
  ),
  item('pants-rainbow', 'bottom', 'rare', 'rainbow', '#ff6b6b', {
    ja: 'にじ色のズボン',
    en: 'Rainbow pants',
    ru: 'Радужные брюки',
  }),

  // メガネ
  item(
    'sunglasses',
    'glasses',
    'common',
    'round-dark',
    '#2b2730',
    { ja: 'サングラス', en: 'Sunglasses', ru: 'Солнечные очки' },
    { starter: true },
  ),
  item('aviator-dark', 'glasses', 'uncommon', 'aviator-dark', '#c9a35a', {
    ja: 'パイロットのサングラス',
    en: 'Aviators',
    ru: 'Авиаторы',
  }),
  item(
    'goggles',
    'glasses',
    'uncommon',
    'goggles',
    '#6fa8dc',
    { ja: 'ゴーグル', en: 'Goggles', ru: 'Очки-маска' },
    { accent: '#ff9f43' },
  ),
  item('shades-heart', 'glasses', 'rare', 'heart', '#ff5c93', {
    ja: 'ハートのサングラス',
    en: 'Heart shades',
    ru: 'Очки-сердечки',
  }),
  item('shades-star', 'glasses', 'rare', 'star', '#f3b83f', {
    ja: '星のサングラス',
    en: 'Star shades',
    ru: 'Очки-звёзды',
  }),
  item('shades-rainbow', 'glasses', 'rare', 'rainbow', '#7a5cff', {
    ja: 'にじ色のサングラス',
    en: 'Rainbow shades',
    ru: 'Радужные очки',
  }),

  // 飾り
  item(
    'bowtie-red',
    'accessory',
    'common',
    'bowtie',
    '#d9534a',
    { ja: '赤い蝶ネクタイ', en: 'Red bow tie', ru: 'Красная бабочка' },
    { starter: true },
  ),
  item(
    'scarf-mustard',
    'accessory',
    'common',
    'scarf',
    '#e2b33c',
    { ja: 'からし色のマフラー', en: 'Mustard scarf', ru: 'Горчичный шарф' },
    { accent: '#fff4d6' },
  ),
  item('necklace-pearl', 'accessory', 'uncommon', 'pearls', '#fbf6ec', {
    ja: '真珠のネックレス',
    en: 'Pearl necklace',
    ru: 'Жемчужное ожерелье',
  }),
  item(
    'backpack-green',
    'accessory',
    'uncommon',
    'backpack',
    '#6aa86a',
    { ja: 'リュック', en: 'Backpack', ru: 'Рюкзак' },
    { accent: '#f3c24f' },
  ),
  item(
    'bell-collar',
    'accessory',
    'uncommon',
    'bell',
    '#e0584a',
    { ja: '鈴の首輪', en: 'Bell collar', ru: 'Ошейник с колокольчиком' },
    { accent: '#f3c24f' },
  ),
  item('wings-angel', 'accessory', 'rare', 'wings', '#ffffff', {
    ja: '天使の羽',
    en: 'Angel wings',
    ru: 'Крылья ангела',
  }),
  item(
    'cape-royal',
    'accessory',
    'rare',
    'cape',
    '#b0304a',
    { ja: '王さまのマント', en: 'Royal cape', ru: 'Королевская мантия' },
    { accent: '#f3c24f' },
  ),
  item('balloon-heart', 'accessory', 'rare', 'balloon', '#ff6b8f', {
    ja: 'ハートの風船',
    en: 'Heart balloon',
    ru: 'Шарик-сердце',
  }),
  // #27 で足した服。メガネを増やし、景品だけのエピック（いちばんレア）を用意した。
  item('goggles-lime', 'glasses', 'common', 'goggles', '#9ddb7a', {
    ja: '黄緑のゴーグル',
    en: 'Lime goggles',
    ru: 'Салатовые гогглы',
  }),
  item('goggles-pink', 'glasses', 'uncommon', 'goggles', '#ff8fb8', {
    ja: '桃色のゴーグル',
    en: 'Pink goggles',
    ru: 'Розовые гогглы',
  }),
  item(
    'crown-crystal',
    'hat',
    'epic',
    'crown',
    '#b8e6ff',
    { ja: '氷の王冠', en: 'Crystal crown', ru: 'Хрустальная корона' },
    { accent: '#ffffff' },
  ),
  item('shades-galaxy', 'glasses', 'epic', 'star', '#6b4bd6', {
    ja: '星空のサングラス',
    en: 'Galaxy shades',
    ru: 'Звёздные очки',
  }),
  item('wings-fairy', 'accessory', 'epic', 'wings', '#c9f2ff', {
    ja: '妖精の羽',
    en: 'Fairy wings',
    ru: 'Крылья феи',
  }),
  item(
    'cape-galaxy',
    'accessory',
    'epic',
    'cape',
    '#2f3a6b',
    { ja: '星空のマント', en: 'Starry cape', ru: 'Звёздная мантия' },
    { accent: '#f3c24f' },
  ),
  item('aurora-top', 'top', 'epic', 'shiny', '#7fe0d0', {
    ja: 'オーロラのシャツ',
    en: 'Aurora shirt',
    ru: 'Рубашка «Северное сияние»',
  }),
  // 期間限定（#25）。毎年その季節だけ、お店に並ぶ。
  item(
    'flower-crown-sakura',
    'hat',
    'uncommon',
    'flowers',
    '#f7a8c4',
    { ja: '桜の花かんむり', en: 'Cherry blossom crown', ru: 'Венок из сакуры' },
    { accent: '#ffffff', limited: true },
  ),
  item(
    'straw-hat-summer',
    'hat',
    'uncommon',
    'straw',
    '#f0d27a',
    { ja: '夏祭りの麦わら帽子', en: 'Summer festival straw hat', ru: 'Летняя соломенная шляпа' },
    { accent: '#3a8fd9', limited: true },
  ),
  item(
    'beanie-maple',
    'hat',
    'uncommon',
    'beanie',
    '#d9531e',
    { ja: 'もみじ色のニット帽', en: 'Maple beanie', ru: 'Кленовая шапка' },
    { accent: '#ffd08a', limited: true },
  ),
  item(
    'scarf-maple',
    'accessory',
    'uncommon',
    'scarf',
    '#c8522a',
    { ja: '秋色のマフラー', en: 'Autumn scarf', ru: 'Осенний шарф' },
    { accent: '#f2c14e', limited: true },
  ),
  item(
    'beanie-santa',
    'hat',
    'rare',
    'beanie',
    '#d93a3a',
    { ja: 'サンタのニット帽', en: 'Santa beanie', ru: 'Шапка Санты' },
    { accent: '#ffffff', limited: true },
  ),
  item(
    'sweater-snow',
    'top',
    'uncommon',
    'dots',
    '#2f6db3',
    { ja: '雪の日のセーター', en: 'Snowy-day sweater', ru: 'Свитер «Снежный день»' },
    { accent: '#ffffff', limited: true },
  ),
];

const byId = new Map(wearItems.map((entry) => [entry.id, entry]));

export function wearItem(id: string | null | undefined): WearItem | undefined {
  return id ? byId.get(id) : undefined;
}

export const starterItems: string[] = wearItems
  .filter((entry) => entry.starter)
  .map((entry) => entry.id);

/** プレゼントで贈れるもの（レア以上はゲームの景品だけ。期間限定の服はお店だけ）。 */
export const giftableItems: WearItem[] = wearItems.filter(
  (entry) => (entry.rarity === 'common' || entry.rarity === 'uncommon') && !entry.limited,
);

/** ゲームの景品になるもの（期間限定の服は除く）。 */
export const rareItems: WearItem[] = wearItems.filter(
  (entry) => entry.rarity === 'rare' && !entry.limited,
);

/** 着ているもの。何も着ていない場所は null（いつもの服）。 */
export type Outfit = Record<Slot, string | null>;

export function emptyOutfit(): Outfit {
  return { hat: null, top: null, bottom: null, glasses: null, accessory: null };
}

/** 形のおかしいもの・その場所に着られないものは外す。 */
export function normalizeOutfit(input: unknown): Outfit {
  const outfit = emptyOutfit();
  if (!input || typeof input !== 'object') return outfit;
  const record = input as Record<string, unknown>;
  for (const slot of slots) {
    const id = record[slot];
    if (typeof id === 'string' && byId.get(id)?.slot === slot) outfit[slot] = id;
  }
  return outfit;
}

/** 持っていないものを外す。 */
export function keepOwned(outfit: Outfit, owned: Iterable<string>): Outfit {
  const set = new Set(owned);
  const next = { ...outfit };
  for (const slot of slots) {
    if (next[slot] && !set.has(next[slot]!)) next[slot] = null;
  }
  return next;
}

/* プレゼント -------------------------------------------------------------- */

/** プレゼントに添えるひとことの長さ。 */
export const GIFT_MESSAGE_MAX = 40;

/** お店で買って贈れるのは、1日にこの回数まで（いたずら防止、#26）。 */
export const BOUGHT_GIFTS_PER_DAY = 10;

/** 包み紙の色（#26）。 */
export const giftWraps = ['red', 'blue', 'green', 'yellow', 'pink'] as const;
export type GiftWrap = (typeof giftWraps)[number];

/** 包み紙の色見本（箱とリボン）。 */
export const giftWrapColors: Record<GiftWrap, { box: string; ribbon: string }> = {
  red: { box: '#e0584a', ribbon: '#fff4e0' },
  blue: { box: '#5b8fd6', ribbon: '#ffe27a' },
  green: { box: '#6aa86a', ribbon: '#fff4e0' },
  yellow: { box: '#f3c24f', ribbon: '#e0584a' },
  pink: { box: '#ff9fc4', ribbon: '#ffffff' },
};

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間の日付（'YYYY-MM-DD'）。プレゼントは、この日付が変わると贈れるようになる。 */
export function giftDay(now: Date = new Date()): string {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 次に贈れるようになる時刻（日本時間の次の0時）。 */
export function nextGiftAt(now: Date = new Date()): Date {
  const shifted = new Date(now.getTime() + JST_OFFSET_MS);
  const midnight = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
  );
  return new Date(midnight - JST_OFFSET_MS);
}

/** 広場に落ちてくるプレゼント（中身は開けるまで秘密）。 */
export interface GiftDrop {
  id: string;
  from: { id: string; name: string };
  to: string;
  message: string;
  /** 包み紙の色（無料のプレゼントは、いつもの色）。 */
  wrap?: GiftWrap | null;
}
