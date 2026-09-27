import type { Season } from '../decor.js';
import {
  type EconomyConfig,
  FISH_TANK_BASE,
  FISH_TANK_MAX,
  type ItemRarity,
  prices,
  scaledPrice,
  wearPrice,
} from '../economy.js';
import type { FishingGear } from '../games/fishing/pond.js';
import type { BaitId } from '../games/fishing/species.js';
import { type FlowerId, flowers } from '../garden.js';
import type { PetSpecies } from '../pets.js';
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
  'seed',
  'emote',
  'title',
  'aquarium-slot',
  'trophy',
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

/**
 * エサ（#35）。1回投げるたびに1つ使う。種類で寄ってくる魚が変わり、寄りやすいエサほど
 * めずらしい魚も来やすい。お店では何個かまとめて売る。
 */
export interface BaitCatalogItem extends ItemBase {
  kind: 'bait';
  bait: {
    /** 種類（魚ごとに好きなエサがある）。 */
    type: BaitId;
    /** 魚の寄りやすさ（1がふつう）。 */
    lure: number;
    /** その季節の魚が、よく寄ってくる。 */
    season?: Season;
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

/** 釣り道具（#35）の種類。 */
export type TackleKind = 'rod' | 'reel' | 'line' | 'sinker';
export const tackleKinds = [
  'rod',
  'line',
  'sinker',
  'reel',
] as const satisfies readonly TackleKind[];

/**
 * 釣り道具（#35）。竿で遠くへ、糸で深くへ、おもりで速く沈み、リールで速く・強く巻ける。
 * 段階が上がるほど強い。こわれない（減るのはエサだけ）。
 */
export interface TackleCatalogItem extends ItemBase {
  kind: TackleKind;
  tackle: {
    /** 段階（最初の道具が0。お店では1〜4、いちばん上は景品）。 */
    tier: number;
    /** 最初の道具から変わる数字。 */
    stats: Partial<FishingGear>;
    /** 見本の色。 */
    color: string;
  };
}

/**
 * 水槽の拡張（#37）。買うたびに、ひろばの水槽に飾れる魚が1匹増える（最初は5匹、最大10匹）。
 * 値段は、持っている数で上がる（economy.ts の prices.tankExpansions）。
 */
export interface AquariumSlotCatalogItem extends ItemBase {
  kind: 'aquarium-slot';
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
  | BaitCatalogItem
  | TackleCatalogItem
  | SpecialCatalogItem
  | AquariumSlotCatalogItem
  | TrophyCatalogItem
  | PetCatalogItem
  | SeedCatalogItem;

export function isTackle(item: CatalogItem): item is TackleCatalogItem {
  return (
    item.kind === 'rod' || item.kind === 'reel' || item.kind === 'line' || item.kind === 'sinker'
  );
}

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
    { type: 'worm', lure: 1, pack: 10, color: '#c9776b' },
    { ja: 'ミミズ', en: 'Worms', ru: 'Черви' },
    {
      ja: 'いちばんふつうのエサ。ハゼやキスなど、近くの魚がよく寄ってくる。',
      en: 'The everyday bait. Gobies, whiting and other nearby fish love it.',
      ru: 'Самая обычная наживка. Её любят бычки, силлаго и другая рыба у берега.',
    },
  ),
  bait(
    'bait-shrimp',
    'uncommon',
    60,
    { type: 'shrimp', lure: 1.3, pack: 10, color: '#f2a07b' },
    { ja: 'エビ', en: 'Shrimp', ru: 'Креветки' },
    {
      ja: 'アジやイワシ、マダイが好きなエサ。めずらしい魚も来やすい。',
      en: 'Loved by horse mackerel, sardines and sea bream. Uncommon fish come more often.',
      ru: 'Её любят ставрида, сардина и пагр. Чаще клюёт необычная рыба.',
    },
  ),
  bait(
    'bait-sakura-shrimp',
    'uncommon',
    80,
    { type: 'shrimp', lure: 1.4, season: 'spring', pack: 10, color: '#f7a8b8' },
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
    { type: 'squid', lure: 1.6, pack: 10, color: '#e8e1f5' },
    { ja: 'イカの切り身', en: 'Squid strips', ru: 'Кусочки кальмара' },
    {
      ja: 'タコやウツボ、深場の魚が好きなエサ。大物やレアな魚をねらえる。',
      en: 'Loved by octopus, morays and deep-water fish. Big and rare fish bite on it.',
      ru: 'Её любят осьминоги, мурены и глубоководная рыба. Клюёт крупная и редкая рыба.',
    },
  ),
  bait(
    'bait-lure',
    'uncommon',
    100,
    { type: 'lure', lure: 1.3, pack: 10, color: '#8fd3e8' },
    { ja: 'ルアー', en: 'Lures', ru: 'Блёсны' },
    {
      ja: 'スズキやブリ、イカなど、動くものに飛びつく魚をねらう。',
      en: 'For fish that pounce on anything moving: sea bass, yellowtail and squid.',
      ru: 'Для рыбы, что бросается на движущееся: лаврака, желтохвоста и кальмара.',
    },
  ),
  bait(
    'bait-premium-shrimp',
    'rare',
    140,
    { type: 'shrimp', lure: 1.8, pack: 10, color: '#ff8a65' },
    { ja: '高級エビ', en: 'Premium shrimp', ru: 'Отборные креветки' },
    {
      ja: 'エビが好きな魚が、遠くからでも寄ってくる。レアな魚にも会いやすい。',
      en: 'Shrimp-loving fish come from far away. Rare fish show up more often.',
      ru: 'Любители креветок приплывают издалека. Чаще попадается редкая рыба.',
    },
  ),
  bait(
    'bait-glow',
    'rare',
    150,
    { type: 'squid', lure: 1.8, pack: 10, color: '#c6f7e2' },
    { ja: '光るエサ', en: 'Glowing bait', ru: 'Светящаяся наживка' },
    {
      ja: '暗い深場でも目立つエサ。深い海のめずらしい魚が、遠くから寄ってくる。',
      en: 'Stands out even in the dark depths. Rare deep-sea fish come from far away.',
      ru: 'Заметна даже в тёмной глубине. Редкая глубоководная рыба приплывает издалека.',
    },
  ),
];

function tackle(
  id: string,
  kind: TackleKind,
  tier: number,
  stats: Partial<FishingGear>,
  color: string,
  name: ItemText,
  description: ItemText,
  prize = false,
): TackleCatalogItem {
  return {
    id,
    kind,
    rarity: tier >= 4 ? 'epic' : tier >= 3 ? 'rare' : tier >= 2 ? 'uncommon' : 'common',
    name,
    description,
    // 段階ごとの値段（economy.ts の prices.tackleTiers）。景品の道具は売らない。
    price: prize ? null : (prices.tackleTiers[tier - 1] ?? null),
    prizeOnly: prize,
    giftable: !prize,
    stackable: false,
    tackle: { tier, stats, color },
  };
}

/**
 * 釣り道具（#35）。4段階をお店で売り、いちばん上の金の竿は実績やトーナメントの景品。
 * 最初の道具（竿15m・糸6m・軽いおもり・×1.0のリール）は、みんな持っている（ここには入れない）。
 */
const tackleCatalog: TackleCatalogItem[] = [
  tackle(
    'rod-bamboo',
    'rod',
    1,
    { castDistance: 22, scatter: 0.09 },
    '#c9a86b',
    { ja: '竹の竿', en: 'Bamboo rod', ru: 'Бамбуковая удочка' },
    {
      ja: '22mまで投げられる。',
      en: 'Casts up to 22 m.',
      ru: 'Забрасывает на 22 м.',
    },
  ),
  tackle(
    'rod-carbon',
    'rod',
    2,
    { castDistance: 32, scatter: 0.06 },
    '#4a5563',
    { ja: 'カーボンの竿', en: 'Carbon rod', ru: 'Карбоновое удилище' },
    {
      ja: '32mまで投げられ、ねらった所に落ちやすい。',
      en: 'Casts up to 32 m and lands closer to where you aim.',
      ru: 'Забрасывает на 32 м и точнее попадает в цель.',
    },
  ),
  tackle(
    'rod-surf',
    'rod',
    3,
    { castDistance: 45, scatter: 0.04 },
    '#2f6f8f',
    { ja: '遠投竿', en: 'Surf-casting rod', ru: 'Удилище для дальнего заброса' },
    {
      ja: '45mまで投げられる。沖に近い、深い所をねらえる。',
      en: 'Casts up to 45 m, out toward the deep water.',
      ru: 'Забрасывает на 45 м — туда, где глубже.',
    },
  ),
  tackle(
    'rod-pro',
    'rod',
    4,
    { castDistance: 58, scatter: 0.02 },
    '#8a2f3c',
    { ja: 'プロの竿', en: 'Pro rod', ru: 'Профессиональное удилище' },
    {
      ja: '58mまで、ねらった所へ正確に投げられる（沖の手前まで）。',
      en: 'Casts accurately up to 58 m, right to the edge of the open sea.',
      ru: 'Точно забрасывает на 58 м — до самого края открытого моря.',
    },
  ),
  tackle(
    'rod-gold',
    'rod',
    5,
    { castDistance: 72, scatter: 0.01 },
    '#e6b422',
    { ja: '金の竿', en: 'Golden rod', ru: 'Золотая удочка' },
    {
      ja: '桟橋から、沖（72m）まで投げられる特別な竿。実績やトーナメントの景品。',
      en: 'A special rod that reaches offshore (72 m) from the pier. Won through achievements or tournaments.',
      ru: 'Особая удочка: достаёт с пирса до открытого моря (72 м). Награда за достижения и турниры.',
    },
    true,
  ),
  tackle(
    'line-nylon',
    'line',
    1,
    { maxDepth: 10, lineStrength: 1.1 },
    '#e8e4d8',
    { ja: 'ナイロンの糸', en: 'Nylon line', ru: 'Нейлоновая леска' },
    {
      ja: '10mまで沈められる。',
      en: 'Lets the bait sink to 10 m.',
      ru: 'Опускает наживку на 10 м.',
    },
  ),
  tackle(
    'line-fluoro',
    'line',
    2,
    { maxDepth: 18, lineStrength: 1.25 },
    '#bfe3ec',
    { ja: 'フロロの糸', en: 'Fluorocarbon line', ru: 'Флюорокарбоновая леска' },
    {
      ja: '18mまで沈められ、魚が暴れても切れにくい。',
      en: 'Sinks to 18 m and holds when fish thrash.',
      ru: 'Опускает на 18 м и держит, когда рыба бьётся.',
    },
  ),
  tackle(
    'line-braid',
    'line',
    3,
    { maxDepth: 30, lineStrength: 1.45 },
    '#6fae7a',
    { ja: 'PEライン', en: 'Braided line', ru: 'Плетёная леска' },
    {
      ja: '30mの深場まで沈められる、じょうぶな糸。',
      en: 'A tough line that reaches the deep zone at 30 m.',
      ru: 'Прочная леска, достаёт до глубины 30 м.',
    },
  ),
  tackle(
    'line-deep',
    'line',
    4,
    { maxDepth: 60, lineStrength: 1.7 },
    '#3a4f8a',
    { ja: '深海の糸', en: 'Deep-sea line', ru: 'Глубоководная леска' },
    {
      ja: '60mの深海まで沈められる。大物に走られても、まず切れない。',
      en: 'Reaches the abyss at 60 m. Hardly snaps even when big fish run.',
      ru: 'Достаёт до бездны на 60 м. Почти не рвётся, даже когда рыба рвётся прочь.',
    },
  ),
  tackle(
    'sinker-split',
    'sinker',
    1,
    { sinkSpeed: 1.8 },
    '#9aa3ad',
    { ja: 'ガン玉', en: 'Split shot', ru: 'Дробинка' },
    {
      ja: 'エサが少し速く沈む。',
      en: 'Makes the bait sink a little faster.',
      ru: 'Наживка тонет чуть быстрее.',
    },
  ),
  tackle(
    'sinker-bullet',
    'sinker',
    2,
    { sinkSpeed: 2.6 },
    '#7d8590',
    { ja: '中通しおもり', en: 'Bullet sinker', ru: 'Скользящее грузило' },
    {
      ja: 'エサが速く沈む。',
      en: 'Makes the bait sink faster.',
      ru: 'Наживка тонет быстрее.',
    },
  ),
  tackle(
    'sinker-jet',
    'sinker',
    3,
    { sinkSpeed: 3.5 },
    '#d0a040',
    { ja: 'ジェット天びん', en: 'Jet sinker', ru: 'Реактивное грузило' },
    {
      ja: 'エサがとても速く沈む。深い所をねらうときに。',
      en: 'Sinks the bait very fast, for fishing deep.',
      ru: 'Очень быстро топит наживку — для ловли на глубине.',
    },
  ),
  tackle(
    'sinker-deep',
    'sinker',
    4,
    { sinkSpeed: 5 },
    '#4a4f5a',
    { ja: '深場用おもり', en: 'Deep-water sinker', ru: 'Глубоководное грузило' },
    {
      ja: '深場まで、あっというまに沈む。',
      en: 'Drops the bait to the deep in no time.',
      ru: 'Мигом опускает наживку на глубину.',
    },
  ),
  tackle(
    'reel-spin',
    'reel',
    1,
    { reelSpeed: 2, clickPower: 1.15 },
    '#6a8aa8',
    { ja: 'スピニングリール', en: 'Spinning reel', ru: 'Безынерционная катушка' },
    {
      ja: 'エサを少し速く動かせ、1回で ×1.15 巻ける。',
      en: 'Moves the bait a little faster and reels ×1.15 per click.',
      ru: 'Быстрее водит наживку и тянет ×1,15 за нажатие.',
    },
  ),
  tackle(
    'reel-smooth',
    'reel',
    2,
    { reelSpeed: 2.5, clickPower: 1.3 },
    '#5f9f8a',
    { ja: 'なめらかリール', en: 'Smooth reel', ru: 'Плавная катушка' },
    {
      ja: 'エサを速く動かせ、1回で ×1.3 巻ける。',
      en: 'Moves the bait faster and reels ×1.3 per click.',
      ru: 'Быстро водит наживку и тянет ×1,3 за нажатие.',
    },
  ),
  tackle(
    'reel-power',
    'reel',
    3,
    { reelSpeed: 3.1, clickPower: 1.5 },
    '#c0503a',
    { ja: 'パワーリール', en: 'Power reel', ru: 'Силовая катушка' },
    {
      ja: '大物にも負けない。1回で ×1.5 巻ける。',
      en: 'Stands up to big fish. Reels ×1.5 per click.',
      ru: 'Не уступит крупной рыбе. Тянет ×1,5 за нажатие.',
    },
  ),
  tackle(
    'reel-pro',
    'reel',
    4,
    { reelSpeed: 3.8, clickPower: 1.8 },
    '#2b2f5a',
    { ja: 'プロのリール', en: 'Pro reel', ru: 'Профессиональная катушка' },
    {
      ja: 'エサをとても速く動かせ、1回で ×1.8 巻ける。',
      en: 'Moves the bait very fast and reels ×1.8 per click.',
      ru: 'Очень быстро водит наживку и тянет ×1,8 за нажатие.',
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
/** 水槽の拡張（#37）。値段は、いま持っている数で決まる（tankExpansionPrice）。 */
const aquariumCatalog: AquariumSlotCatalogItem[] = [
  {
    id: 'aquarium-slot',
    kind: 'aquarium-slot',
    rarity: 'rare',
    name: { ja: '水槽の拡張', en: 'Tank expansion', ru: 'Расширение аквариума' },
    description: {
      ja: 'ひろばの水槽に飾れる魚が、1匹ふえる（最大10匹まで）。買うたびに値段が上がる。',
      en: 'Display one more fish in the plaza aquarium (up to 10). The price rises with each one.',
      ru: 'Ещё одна рыба в аквариуме на площади (до 10). С каждой покупкой цена растёт.',
    },
    price: prices.tankExpansions[0],
    prizeOnly: false,
    giftable: false,
    stackable: true,
  },
];

/** おとものペット（#44）。レア（きつね）とエピック（ドラゴン）は、宝箱の景品だけ。 */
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
  ...baitCatalog,
  ...tackleCatalog,
  ...specialCatalog,
  ...aquariumCatalog,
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

/** 水槽の拡張の、次の値段（もう最大なら null）。持っている数で上がる。 */
export function tankExpansionPrice(owned: number): number | null {
  return prices.tankExpansions[Math.max(0, Math.floor(owned))] ?? null;
}

/** 飾れる魚の数（最初は5匹、拡張1つで+1、最大10匹）。 */
export function tankCapacity(expansions: number): number {
  return Math.min(FISH_TANK_MAX, FISH_TANK_BASE + Math.max(0, Math.floor(expansions)));
}

const byId = new Map(catalog.map((item) => [item.id, item]));

/** その品の、いまの値段（オーナーが決めた倍率をかける、#30）。売らない品は null。 */
export function priceOf(item: CatalogItem, config: EconomyConfig): number | null {
  if (item.price === null) return null;
  const scale =
    item.kind === 'wear'
      ? config.priceScale.wear
      : item.kind === 'bait' || item.kind === 'seed'
        ? config.priceScale.bait
        : isTackle(item)
          ? config.priceScale.tackle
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
