import { type EconomyConfig, type ItemRarity, prices, scaledPrice, wearPrice } from '../economy.js';
import { type FlowerId, flowers } from '../garden.js';
import type { PetSpecies } from '../pets.js';
import { type WearItem, wearItems } from '../wardrobe.js';

/**
 * 品物の表（rnakaa/family-tree#24）。服・特別な品・ペット・花の種など、ひろばの品物を
 * すべてここにまとめる（サーバーと画面の両方で使う）。値段と当たり方の数字は economy.ts。
 * id は保存済みの持ち物やアバターが指しているので、一度決めたら変えない。
 */

export const itemKinds = ['wear', 'special', 'pet', 'seed', 'emote', 'title', 'trophy'] as const;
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
  /** 花の種のように、数を持てる。 */
  stackable: boolean;
  /** 期間限定で売る品（その間だけお店に並ぶ）。 */
  limited?: LimitedWindow;
}

/** 服。見本（形と色）は wardrobe.ts の WearItem。 */
export interface WearCatalogItem extends ItemBase {
  kind: 'wear';
  wear: WearItem;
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

/** おとものペット（#44）。1匹を連れて歩ける（持ち物の場所 pet）。 */
export interface PetCatalogItem extends ItemBase {
  kind: 'pet';
  pet: {
    species: PetSpecies;
    /** 体の色と、差し色（耳・しっぽの先など）。 */
    color: string;
    accent: string;
  };
}

/** トーナメントの優勝トロフィー（#42）。優勝するたびに1つふえる。売らない・贈れない。 */
export interface TrophyCatalogItem extends ItemBase {
  kind: 'trophy';
}

/**
 * 花の種（#45）。みんなの花壇に1つまくと、1つ減る。最初の種（野の花）は品物ではなく、
 * いくらでもまける（garden.ts の FREE_FLOWER）。
 */
export interface SeedCatalogItem extends ItemBase {
  kind: 'seed';
  seed: { flower: FlowerId };
}

export type CatalogItem =
  | WearCatalogItem
  | SpecialCatalogItem
  | TrophyCatalogItem
  | PetCatalogItem
  | SeedCatalogItem;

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
function pet(
  id: string,
  species: PetSpecies,
  rarity: ItemRarity,
  name: ItemText,
  colors: { color: string; accent: string },
): PetCatalogItem {
  const prize = rarity === 'rare' || rarity === 'epic';
  return {
    id,
    kind: 'pet',
    rarity,
    name,
    description: {
      ja: 'あとをついてくる、おともの動物。持ち物から、連れて歩くペットを選べる。',
      en: 'A little companion that follows you. Choose which pet walks with you in your bag.',
      ru: 'Маленький спутник, который ходит за вами. Выберите питомца в сумке.',
    },
    price: prize ? null : rarity === 'common' ? prices.pets.common : prices.pets.uncommon,
    prizeOnly: prize,
    giftable: !prize,
    stackable: false,
    pet: { species, ...colors },
  };
}

const petCatalog: PetCatalogItem[] = [
  pet(
    'pet-cat',
    'cat',
    'common',
    { ja: 'ねこ', en: 'Cat', ru: 'Кошка' },
    {
      color: '#f2a65a',
      accent: '#fff1e0',
    },
  ),
  pet(
    'pet-dog',
    'dog',
    'common',
    { ja: 'いぬ', en: 'Dog', ru: 'Собака' },
    {
      color: '#c8915f',
      accent: '#6b4a2f',
    },
  ),
  pet(
    'pet-chick',
    'chick',
    'common',
    { ja: 'ひよこ', en: 'Chick', ru: 'Цыплёнок' },
    {
      color: '#ffd84d',
      accent: '#ff9f1c',
    },
  ),
  pet(
    'pet-rabbit',
    'rabbit',
    'common',
    { ja: 'うさぎ', en: 'Rabbit', ru: 'Кролик' },
    {
      color: '#f4f1ec',
      accent: '#f7b6c2',
    },
  ),
  pet(
    'pet-penguin',
    'penguin',
    'uncommon',
    { ja: 'ペンギン', en: 'Penguin', ru: 'Пингвин' },
    {
      color: '#2f3a4a',
      accent: '#ffb000',
    },
  ),
  pet(
    'pet-fox',
    'fox',
    'rare',
    { ja: 'きつね', en: 'Fox', ru: 'Лиса' },
    {
      color: '#e8762d',
      accent: '#fff7ee',
    },
  ),
  pet(
    'pet-dragon',
    'dragon',
    'epic',
    { ja: '小さなドラゴン', en: 'Little dragon', ru: 'Маленький дракон' },
    { color: '#4fbf8a', accent: '#ffd35c' },
  ),
];

/** トーナメントの景品（#42）。 */
const trophyCatalog: TrophyCatalogItem[] = [
  {
    id: 'trophy',
    kind: 'trophy',
    rarity: 'epic',
    name: { ja: '優勝トロフィー', en: 'Champion trophy', ru: 'Кубок победителя' },
    description: {
      ja: 'トーナメントで優勝した印。優勝するたびに1つふえる。',
      en: 'Proof of a tournament win. You get one more for every win.',
      ru: 'Знак победы в турнире. За каждую победу — ещё один.',
    },
    price: null,
    prizeOnly: true,
    giftable: false,
    stackable: true,
  },
];

function seed(
  flower: Exclude<FlowerId, 'wild'>,
  rarity: ItemRarity,
  price: number,
  name: ItemText,
  description: ItemText,
): SeedCatalogItem {
  return {
    id: `seed-${flower}`,
    kind: 'seed',
    rarity,
    name,
    description,
    price,
    prizeOnly: false,
    giftable: true,
    stackable: true,
    seed: { flower },
  };
}

/** 花の種（#45）。1つずつ売る。値段は economy.ts の prices.seeds の範囲。 */
const seedCatalog: SeedCatalogItem[] = [
  seed(
    'tulip',
    'common',
    60,
    { ja: 'チューリップの種', en: 'Tulip bulb', ru: 'Луковица тюльпана' },
    {
      ja: `みんなの花壇にまく。赤・黄・ピンク・白のチューリップが、水やり${flowers.tulip.days}日で咲く。`,
      en: `Plant it in a family flower bed. Red, yellow, pink or white tulips bloom after ${flowers.tulip.days} days of watering.`,
      ru: `Посадите на семейной клумбе. Тюльпаны зацветут после ${flowers.tulip.days} дней полива.`,
    },
  ),
  seed(
    'cosmos',
    'common',
    60,
    { ja: 'コスモスの種', en: 'Cosmos seeds', ru: 'Семена космеи' },
    {
      ja: `風にゆれる、ピンクと白のコスモス。水やり${flowers.cosmos.days}日で咲く。`,
      en: `Pink and white cosmos that sway in the wind. Blooms after ${flowers.cosmos.days} days of watering.`,
      ru: `Розовая и белая космея, качающаяся на ветру. Цветёт после ${flowers.cosmos.days} дней полива.`,
    },
  ),
  seed(
    'sunflower',
    'common',
    80,
    { ja: 'ひまわりの種', en: 'Sunflower seeds', ru: 'Семена подсолнуха' },
    {
      ja: `背の高い、大きなひまわり。水やり${flowers.sunflower.days}日で咲く。`,
      en: `Tall, big sunflowers. Bloom after ${flowers.sunflower.days} days of watering.`,
      ru: `Высокие большие подсолнухи. Цветут после ${flowers.sunflower.days} дней полива.`,
    },
  ),
  seed(
    'hydrangea',
    'uncommon',
    150,
    { ja: 'あじさいの苗', en: 'Hydrangea seedling', ru: 'Саженец гортензии' },
    {
      ja: `青・むらさき・ピンクの、まるいあじさい。水やり${flowers.hydrangea.days}日で咲く。`,
      en: `Round hydrangeas in blue, purple and pink. Bloom after ${flowers.hydrangea.days} days of watering.`,
      ru: `Круглые гортензии: голубые, фиолетовые и розовые. Цветут после ${flowers.hydrangea.days} дней полива.`,
    },
  ),
  seed(
    'rose',
    'uncommon',
    200,
    { ja: 'バラの苗', en: 'Rose seedling', ru: 'Саженец розы' },
    {
      ja: `花びらの重なった、赤とピンクのバラ。水やり${flowers.rose.days}日で咲く。`,
      en: `Layered red and pink roses. Bloom after ${flowers.rose.days} days of watering.`,
      ru: `Пышные красные и розовые розы. Цветут после ${flowers.rose.days} дней полива.`,
    },
  ),
  seed(
    'moonflower',
    'uncommon',
    250,
    { ja: '月下美人の苗', en: 'Moonflower seedling', ru: 'Саженец лунного цветка' },
    {
      ja: `白い花が、夜になるとほんのり光る。水やり${flowers.moonflower.days}日で咲く。`,
      en: `White flowers that softly glow at night. Bloom after ${flowers.moonflower.days} days of watering.`,
      ru: `Белые цветы, которые мягко светятся ночью. Цветут после ${flowers.moonflower.days} дней полива.`,
    },
  ),
];

export const catalog: CatalogItem[] = [
  ...wearCatalog,
  ...specialCatalog,
  ...trophyCatalog,
  ...petCatalog,
  ...seedCatalog,
];

/** ペットの品物（#44）。 */
export const petItems: PetCatalogItem[] = petCatalog;

export function isPet(item: CatalogItem | undefined): item is PetCatalogItem {
  return item?.kind === 'pet';
}

/** 花の種（#45）。 */
export const seedItems: SeedCatalogItem[] = seedCatalog;

/** その花の種の品物（最初の種・野の花は品物がないので undefined）。 */
export function seedItemOf(flower: FlowerId): SeedCatalogItem | undefined {
  return seedCatalog.find((item) => item.seed.flower === flower);
}

const byId = new Map(catalog.map((item) => [item.id, item]));

/** その品の、いまの値段（オーナーが決めた倍率をかける、#30）。売らない品は null。 */
export function priceOf(item: CatalogItem, config: EconomyConfig): number | null {
  if (item.price === null) return null;
  const scale =
    item.kind === 'wear'
      ? config.priceScale.wear
      : item.kind === 'seed'
        ? config.priceScale.seed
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

/** 身につける物・使う物の組み合わせの場所（いまはペットだけ）。 */
export const loadoutSlots = ['pet'] as const;
export type LoadoutSlot = (typeof loadoutSlots)[number];

/** その場所に置ける品物か。 */
export function fitsLoadout(slot: LoadoutSlot, item: CatalogItem): boolean {
  return item.kind === slot;
}
