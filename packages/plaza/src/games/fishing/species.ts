import type { ItemText } from '../../catalog/index.js';
import type { Season } from '../../decor.js';
import type { FishRarity } from '../../economy.js';

/**
 * 魚の表（rnakaa/family-tree#34）。速い・遅い・大きい・小さい。
 * 近くて浅い所には小さくてふつうの魚が多く、遠い所・深い所にはレアや伝説がいる。
 * 魚でない「当たり」（長靴・空き缶・流木、まれに宝箱）も、ここに置く。
 */

/** 動き方：群れ・底・水面・すばやく曲がる・ゆったり泳ぐ。 */
export type FishBehavior = 'school' | 'bottom' | 'surface' | 'darting' | 'cruise';

/** 時間帯（日本時間）：朝 5〜9時・昼 9〜16時・夕方 16〜19時・夜 19〜5時。 */
export type FishTime = 'morning' | 'day' | 'evening' | 'night';

/** エサ（#35 でお店に並ぶ。最初はミミズだけ）。 */
export const baitIds = ['worm', 'shrimp', 'squid', 'lure'] as const;
export type BaitId = (typeof baitIds)[number];

/** 魚・はずれ（長靴など）・宝箱。 */
export type CatchKind = 'fish' | 'junk' | 'treasure';

/** 絵の形。 */
export type FishShape =
  | 'fish'
  | 'slim'
  | 'deep'
  | 'flat'
  | 'round'
  | 'eel'
  | 'long'
  | 'octopus'
  | 'squid'
  | 'ray'
  | 'seahorse'
  | 'turtle'
  | 'billfish'
  | 'sunfish'
  | 'angler'
  | 'boot'
  | 'can'
  | 'wood'
  | 'chest';

/** 模様：斑点・背の波線・横の線・白い帯・虹色・金色。 */
export type FishPattern = 'spots' | 'stripes' | 'lines' | 'bands' | 'rainbow' | 'gold';

export interface FishLook {
  shape: FishShape;
  /** からだの色（背）。 */
  color: string;
  /** おなかの色（なければ、からだの色を明るくする）。 */
  belly?: string;
  pattern?: FishPattern;
  /** 模様の色。 */
  mark?: string;
}

export interface FishSpecies {
  id: string;
  name: ItemText;
  rarity: FishRarity;
  /** 魚でないもの（なければ魚）。 */
  kind?: CatchKind;
  /** 大きさの幅（cm）。この中でばらつき、大物はまれ。 */
  length: readonly [number, number];
  /** 重さの係数（重さ g = 係数 × 長さ cm の3乗）。 */
  weight: number;
  /** 泳ぐ速さ（m/秒）。速い魚ほど、ひっぱり合いで急に走って、にげやすい。 */
  speed: number;
  /** ひっぱり合いで引きかえす力（1秒に戻す量）。 */
  strength: number;
  /** 粘り（0〜1）。低いと、ひっぱり合いの終わりに疲れて弱る。 */
  stamina: number;
  /** エサに気づく距離（m）。 */
  sight: number;
  behavior: FishBehavior;
  /** すむ深さ（m）と、岸からの距離（m）。 */
  depth: readonly [number, number];
  distance: readonly [number, number];
  /** 出る時間帯・季節（なければ、いつでも）。 */
  times?: readonly FishTime[];
  seasons?: readonly Season[];
  /** 好きなエサ（付けていると寄ってきやすい）。 */
  baits: readonly BaitId[];
  look: FishLook;
  /** 図鑑では、釣るまで影も出さない。 */
  secret?: boolean;
  /** 釣っても、はなすだけ（とっておけない）。 */
  releaseOnly?: boolean;
}

const t = (ja: string, en: string, ru: string): ItemText => ({ ja, en, ru });

const anywhere = [0, 300] as const;

export const fishSpecies: FishSpecies[] = [
  /* ふつう ---------------------------------------------------------------- */
  {
    id: 'goby',
    name: t('ハゼ', 'Goby', 'Бычок'),
    rarity: 'common',
    length: [7, 16],
    weight: 0.011,
    speed: 0.5,
    strength: 0.03,
    stamina: 0.3,
    sight: 2.2,
    behavior: 'bottom',
    depth: [0.5, 4],
    distance: [0, 12],
    baits: ['worm'],
    look: { shape: 'fish', color: '#b8a27a', belly: '#ece2c8', pattern: 'spots', mark: '#6f5a3a' },
  },
  {
    id: 'sillago',
    name: t('キス', 'Japanese whiting', 'Силлаго'),
    rarity: 'common',
    length: [12, 28],
    weight: 0.007,
    speed: 0.9,
    strength: 0.04,
    stamina: 0.4,
    sight: 2.4,
    behavior: 'bottom',
    depth: [1, 6],
    distance: [3, 25],
    seasons: ['spring', 'summer', 'autumn'],
    baits: ['worm'],
    look: { shape: 'slim', color: '#e4d6bc', belly: '#fff8ea' },
  },
  {
    id: 'sardine',
    name: t('イワシ', 'Sardine', 'Сардина'),
    rarity: 'common',
    length: [10, 22],
    weight: 0.008,
    speed: 1.3,
    strength: 0.03,
    stamina: 0.3,
    sight: 2.8,
    behavior: 'school',
    depth: [0, 5],
    distance: [2, 40],
    baits: ['shrimp'],
    look: { shape: 'slim', color: '#5f84aa', belly: '#eef4fb', pattern: 'spots', mark: '#1f2f45' },
  },
  {
    id: 'horse-mackerel',
    name: t('アジ', 'Horse mackerel', 'Ставрида'),
    rarity: 'common',
    length: [14, 35],
    weight: 0.009,
    speed: 1.1,
    strength: 0.05,
    stamina: 0.5,
    sight: 2.6,
    behavior: 'school',
    depth: [1, 8],
    distance: [3, 40],
    baits: ['shrimp', 'worm'],
    look: { shape: 'fish', color: '#8fb4c8', belly: '#eef4f6' },
  },
  {
    id: 'mackerel',
    name: t('サバ', 'Chub mackerel', 'Скумбрия'),
    rarity: 'common',
    length: [25, 45],
    weight: 0.009,
    speed: 1.5,
    strength: 0.07,
    stamina: 0.5,
    sight: 2.8,
    behavior: 'school',
    depth: [0, 10],
    distance: [8, 60],
    baits: ['shrimp', 'lure'],
    look: {
      shape: 'slim',
      color: '#4f8a8b',
      belly: '#eef3f0',
      pattern: 'stripes',
      mark: '#1f3a3a',
    },
  },
  {
    id: 'rockfish',
    name: t('メバル', 'Rockfish', 'Морской окунь'),
    rarity: 'common',
    length: [12, 30],
    weight: 0.014,
    speed: 0.7,
    strength: 0.05,
    stamina: 0.5,
    sight: 2.2,
    behavior: 'cruise',
    depth: [1, 8],
    distance: [0, 20],
    times: ['evening', 'night'],
    baits: ['shrimp', 'worm'],
    look: { shape: 'deep', color: '#7a6a5a', belly: '#d8c8b0' },
  },
  {
    id: 'scorpionfish',
    name: t('カサゴ', 'Scorpionfish', 'Скорпена'),
    rarity: 'common',
    length: [12, 30],
    weight: 0.016,
    speed: 0.4,
    strength: 0.06,
    stamina: 0.5,
    sight: 1.8,
    behavior: 'bottom',
    depth: [2, 15],
    distance: [0, 30],
    baits: ['worm', 'squid'],
    look: { shape: 'fish', color: '#b0533c', belly: '#e8b89a', pattern: 'spots', mark: '#6a2a1a' },
  },
  {
    id: 'wrasse',
    name: t('ベラ', 'Wrasse', 'Губан'),
    rarity: 'common',
    length: [10, 25],
    weight: 0.01,
    speed: 1,
    strength: 0.04,
    stamina: 0.4,
    sight: 2.2,
    behavior: 'darting',
    depth: [1, 8],
    distance: [0, 20],
    times: ['morning', 'day'],
    baits: ['worm'],
    look: { shape: 'slim', color: '#6fae7a', belly: '#f3e2a8', pattern: 'lines', mark: '#c0503a' },
  },
  {
    id: 'surfperch',
    name: t('ウミタナゴ', 'Surfperch', 'Живородящий окунь'),
    rarity: 'common',
    length: [12, 25],
    weight: 0.015,
    speed: 0.7,
    strength: 0.04,
    stamina: 0.4,
    sight: 2.2,
    behavior: 'cruise',
    depth: [1, 5],
    distance: [0, 15],
    seasons: ['winter', 'spring'],
    baits: ['shrimp', 'worm'],
    look: { shape: 'deep', color: '#9aa6b2', belly: '#eef0f2' },
  },
  {
    id: 'pufferfish',
    name: t('フグ', 'Pufferfish', 'Рыба-фугу'),
    rarity: 'common',
    length: [8, 25],
    weight: 0.02,
    speed: 0.6,
    strength: 0.03,
    stamina: 0.3,
    sight: 2.4,
    behavior: 'darting',
    depth: [0.5, 6],
    distance: [0, 25],
    baits: ['worm', 'shrimp', 'squid'],
    look: { shape: 'round', color: '#c9b27a', belly: '#fbf6e8', pattern: 'spots', mark: '#4a3a1a' },
  },

  /* めずらしい ------------------------------------------------------------ */
  {
    id: 'filefish',
    name: t('カワハギ', 'Filefish', 'Рыба-напильник'),
    rarity: 'uncommon',
    length: [15, 30],
    weight: 0.012,
    speed: 0.6,
    strength: 0.06,
    stamina: 0.6,
    sight: 1.8,
    behavior: 'bottom',
    depth: [3, 15],
    distance: [5, 30],
    baits: ['shrimp', 'worm'],
    look: { shape: 'deep', color: '#a8a07a', belly: '#e8e2c8', pattern: 'spots', mark: '#5a5030' },
  },
  {
    id: 'greenling',
    name: t('アイナメ', 'Greenling', 'Терпуг'),
    rarity: 'uncommon',
    length: [20, 45],
    weight: 0.011,
    speed: 0.7,
    strength: 0.08,
    stamina: 0.6,
    sight: 2,
    behavior: 'bottom',
    depth: [2, 12],
    distance: [0, 25],
    seasons: ['autumn', 'winter', 'spring'],
    baits: ['worm'],
    look: { shape: 'fish', color: '#8a6a3a', belly: '#e8d4a8', pattern: 'spots', mark: '#4a3010' },
  },
  {
    id: 'grunt',
    name: t('イサキ', 'Chicken grunt', 'Ворчун'),
    rarity: 'uncommon',
    length: [20, 40],
    weight: 0.012,
    speed: 1,
    strength: 0.07,
    stamina: 0.6,
    sight: 2.4,
    behavior: 'school',
    depth: [5, 20],
    distance: [12, 50],
    seasons: ['summer'],
    baits: ['shrimp'],
    look: { shape: 'fish', color: '#8a8f6a', belly: '#e6e2cc', pattern: 'lines', mark: '#4a4a30' },
  },
  {
    id: 'black-seabream',
    name: t('クロダイ', 'Black sea bream', 'Чёрный пагр'),
    rarity: 'uncommon',
    length: [25, 55],
    weight: 0.018,
    speed: 0.8,
    strength: 0.1,
    stamina: 0.7,
    sight: 2.2,
    behavior: 'cruise',
    depth: [1, 10],
    distance: [0, 30],
    baits: ['shrimp', 'worm'],
    look: { shape: 'deep', color: '#4a5058', belly: '#b8bec6' },
  },
  {
    id: 'flatfish',
    name: t('カレイ', 'Flatfish', 'Камбала'),
    rarity: 'uncommon',
    length: [20, 45],
    weight: 0.012,
    speed: 0.4,
    strength: 0.07,
    stamina: 0.5,
    sight: 1.8,
    behavior: 'bottom',
    depth: [3, 15],
    distance: [5, 35],
    seasons: ['winter', 'spring'],
    baits: ['worm'],
    look: { shape: 'flat', color: '#8a7a5a', belly: '#f4efe4', pattern: 'spots', mark: '#5a4a2a' },
  },
  {
    id: 'octopus',
    name: t('タコ', 'Octopus', 'Осьминог'),
    rarity: 'uncommon',
    length: [30, 80],
    weight: 0.02,
    speed: 0.45,
    strength: 0.1,
    stamina: 0.8,
    sight: 1.8,
    behavior: 'bottom',
    depth: [2, 12],
    distance: [0, 30],
    baits: ['squid', 'shrimp'],
    look: { shape: 'octopus', color: '#c46b5a' },
  },
  {
    id: 'bigfin-squid',
    name: t('アオリイカ', 'Bigfin reef squid', 'Широкоплавниковый кальмар'),
    rarity: 'uncommon',
    length: [20, 45],
    weight: 0.008,
    speed: 1.2,
    strength: 0.08,
    stamina: 0.6,
    sight: 2.6,
    behavior: 'darting',
    depth: [2, 10],
    distance: [5, 40],
    times: ['evening', 'night'],
    seasons: ['spring', 'autumn'],
    baits: ['lure'],
    look: { shape: 'squid', color: '#e8c8b8' },
  },
  {
    id: 'seahorse',
    name: t('タツノオトシゴ', 'Seahorse', 'Морской конёк'),
    rarity: 'uncommon',
    length: [5, 15],
    weight: 0.003,
    speed: 0.2,
    strength: 0.01,
    stamina: 0.2,
    sight: 1.4,
    behavior: 'cruise',
    depth: [1, 6],
    distance: [0, 15],
    baits: ['shrimp'],
    look: { shape: 'seahorse', color: '#e0a040' },
  },
  {
    id: 'clownfish',
    name: t('クマノミ', 'Clownfish', 'Рыба-клоун'),
    rarity: 'uncommon',
    length: [6, 12],
    weight: 0.015,
    speed: 0.8,
    strength: 0.02,
    stamina: 0.3,
    sight: 1.8,
    behavior: 'darting',
    depth: [1, 8],
    distance: [0, 20],
    seasons: ['summer'],
    baits: ['shrimp'],
    look: { shape: 'fish', color: '#f07a2a', pattern: 'bands', mark: '#ffffff' },
  },

  /* レア ------------------------------------------------------------------ */
  {
    id: 'red-seabream',
    name: t('マダイ', 'Red sea bream', 'Красный пагр'),
    rarity: 'rare',
    length: [30, 90],
    weight: 0.016,
    speed: 1,
    strength: 0.12,
    stamina: 0.8,
    sight: 2.4,
    behavior: 'cruise',
    depth: [8, 40],
    distance: [15, 80],
    baits: ['shrimp', 'squid'],
    look: { shape: 'deep', color: '#e0707a', belly: '#fbe4e6', pattern: 'spots', mark: '#6ab0e0' },
  },
  {
    id: 'olive-flounder',
    name: t('ヒラメ', 'Olive flounder', 'Оливковая камбала'),
    rarity: 'rare',
    length: [40, 90],
    weight: 0.012,
    speed: 0.8,
    strength: 0.12,
    stamina: 0.7,
    sight: 2.4,
    behavior: 'bottom',
    depth: [5, 30],
    distance: [10, 60],
    seasons: ['autumn', 'winter'],
    baits: ['lure', 'squid'],
    look: { shape: 'flat', color: '#7a6a4a', belly: '#f4efe4', pattern: 'spots', mark: '#3a3020' },
  },
  {
    id: 'sea-bass',
    name: t('スズキ', 'Japanese sea bass', 'Японский лаврак'),
    rarity: 'rare',
    length: [40, 100],
    weight: 0.009,
    speed: 1.3,
    strength: 0.12,
    stamina: 0.7,
    sight: 2.8,
    behavior: 'cruise',
    depth: [0, 10],
    distance: [0, 40],
    times: ['evening', 'night', 'morning'],
    baits: ['lure', 'worm'],
    look: { shape: 'slim', color: '#9aa8b4', belly: '#f2f4f6' },
  },
  {
    id: 'striped-jack',
    name: t('シマアジ', 'Striped jack', 'Полосатая ставрида'),
    rarity: 'rare',
    length: [40, 90],
    weight: 0.011,
    speed: 1.6,
    strength: 0.14,
    stamina: 0.8,
    sight: 2.6,
    behavior: 'school',
    depth: [5, 30],
    distance: [20, 80],
    baits: ['shrimp'],
    look: { shape: 'fish', color: '#a8c0c8', belly: '#f0f4f4', pattern: 'lines', mark: '#e8c040' },
  },
  {
    id: 'amberjack',
    name: t('カンパチ', 'Greater amberjack', 'Большая сериола'),
    rarity: 'rare',
    length: [50, 130],
    weight: 0.012,
    speed: 1.8,
    strength: 0.16,
    stamina: 0.8,
    sight: 3,
    behavior: 'cruise',
    depth: [10, 50],
    distance: [30, 120],
    baits: ['lure', 'squid'],
    look: { shape: 'slim', color: '#9a8a6a', belly: '#ece6d8' },
  },
  {
    id: 'yellowtail',
    name: t('ブリ', 'Yellowtail', 'Желтохвост'),
    rarity: 'rare',
    length: [50, 110],
    weight: 0.012,
    speed: 1.9,
    strength: 0.16,
    stamina: 0.8,
    sight: 3,
    behavior: 'school',
    depth: [5, 40],
    distance: [30, 120],
    seasons: ['autumn', 'winter'],
    baits: ['lure'],
    look: { shape: 'slim', color: '#6a8aa8', belly: '#f0f2f4', pattern: 'lines', mark: '#e8c040' },
  },
  {
    id: 'moray',
    name: t('ウツボ', 'Moray eel', 'Мурена'),
    rarity: 'rare',
    length: [50, 120],
    weight: 0.002,
    speed: 0.8,
    strength: 0.14,
    stamina: 0.9,
    sight: 1.6,
    behavior: 'bottom',
    depth: [2, 25],
    distance: [0, 40],
    times: ['evening', 'night'],
    baits: ['squid'],
    look: { shape: 'eel', color: '#8a6a2a', pattern: 'spots', mark: '#3a2a10' },
  },
  {
    id: 'stingray',
    name: t('エイ', 'Stingray', 'Скат'),
    rarity: 'rare',
    length: [40, 120],
    weight: 0.006,
    speed: 0.7,
    strength: 0.14,
    stamina: 0.8,
    sight: 2,
    behavior: 'bottom',
    depth: [3, 30],
    distance: [5, 60],
    baits: ['squid', 'shrimp'],
    look: { shape: 'ray', color: '#6a5a4a', belly: '#e8e0d8' },
  },
  {
    id: 'alfonsino',
    name: t('キンメダイ', 'Splendid alfonsino', 'Берикс'),
    rarity: 'rare',
    length: [25, 50],
    weight: 0.014,
    speed: 1,
    strength: 0.1,
    stamina: 0.7,
    sight: 2.4,
    behavior: 'cruise',
    depth: [20, 80],
    distance: [40, 160],
    baits: ['squid'],
    look: { shape: 'deep', color: '#e04a3a', belly: '#f8c8b8' },
  },
  {
    id: 'blackthroat',
    name: t('ノドグロ', 'Blackthroat seaperch', 'Черногорлый окунь'),
    rarity: 'rare',
    length: [20, 40],
    weight: 0.014,
    speed: 0.9,
    strength: 0.09,
    stamina: 0.6,
    sight: 2.2,
    behavior: 'cruise',
    depth: [20, 60],
    distance: [40, 160],
    baits: ['squid', 'shrimp'],
    look: { shape: 'fish', color: '#e86a5a', belly: '#fbe0d8' },
  },

  /* エピック（多くは沖・深海。ボートで行く #36） --------------------------- */
  {
    id: 'skipjack',
    name: t('カツオ', 'Skipjack tuna', 'Полосатый тунец'),
    rarity: 'epic',
    length: [40, 90],
    weight: 0.016,
    speed: 2.2,
    strength: 0.18,
    stamina: 0.8,
    sight: 3.2,
    behavior: 'school',
    depth: [0, 20],
    distance: [60, 250],
    seasons: ['spring', 'summer', 'autumn'],
    baits: ['lure'],
    look: { shape: 'fish', color: '#34506e', belly: '#e8eef4', pattern: 'lines', mark: '#5a6a80' },
  },
  {
    id: 'bluefin-tuna',
    name: t('クロマグロ', 'Pacific bluefin tuna', 'Синий тунец'),
    rarity: 'epic',
    length: [100, 250],
    weight: 0.02,
    speed: 2.5,
    strength: 0.22,
    stamina: 0.95,
    sight: 3.4,
    behavior: 'cruise',
    depth: [5, 60],
    distance: [80, 300],
    baits: ['lure', 'squid'],
    look: { shape: 'fish', color: '#20304a', belly: '#e8eef4' },
  },
  {
    id: 'marlin',
    name: t('カジキ', 'Marlin', 'Марлин'),
    rarity: 'epic',
    length: [150, 350],
    weight: 0.006,
    speed: 2.5,
    strength: 0.24,
    stamina: 0.9,
    sight: 3.4,
    behavior: 'cruise',
    depth: [0, 30],
    distance: [100, 300],
    seasons: ['summer'],
    baits: ['lure'],
    look: { shape: 'billfish', color: '#2a4a7a', belly: '#e8eef4' },
  },
  {
    id: 'sunfish',
    name: t('マンボウ', 'Ocean sunfish', 'Рыба-луна'),
    rarity: 'epic',
    length: [80, 250],
    weight: 0.03,
    speed: 0.3,
    strength: 0.15,
    stamina: 0.5,
    sight: 1.8,
    behavior: 'surface',
    depth: [0, 10],
    distance: [60, 300],
    seasons: ['summer', 'autumn'],
    baits: ['squid'],
    look: { shape: 'sunfish', color: '#8a9aa8', belly: '#dce4ea' },
  },
  {
    id: 'anglerfish',
    name: t('チョウチンアンコウ', 'Anglerfish', 'Удильщик'),
    rarity: 'epic',
    length: [20, 60],
    weight: 0.03,
    speed: 0.3,
    strength: 0.12,
    stamina: 0.8,
    sight: 3,
    behavior: 'bottom',
    depth: [30, 300],
    distance: [60, 300],
    baits: ['squid', 'shrimp'],
    look: { shape: 'angler', color: '#3a3040' },
  },
  {
    id: 'giant-squid',
    name: t('ダイオウイカ', 'Giant squid', 'Гигантский кальмар'),
    rarity: 'epic',
    length: [200, 600],
    weight: 0.0012,
    speed: 1,
    strength: 0.25,
    stamina: 0.95,
    sight: 3,
    behavior: 'cruise',
    depth: [40, 300],
    distance: [100, 300],
    baits: ['squid'],
    look: { shape: 'squid', color: '#c85a4a' },
  },
  {
    id: 'sea-turtle',
    name: t('ウミガメ', 'Sea turtle', 'Морская черепаха'),
    rarity: 'epic',
    length: [60, 120],
    weight: 0.1,
    speed: 0.6,
    strength: 0.15,
    stamina: 0.8,
    sight: 2.4,
    behavior: 'cruise',
    depth: [0, 20],
    distance: [20, 200],
    seasons: ['summer'],
    baits: ['squid'],
    look: { shape: 'turtle', color: '#6a8a5a', belly: '#d8c89a' },
    releaseOnly: true,
  },

  /* 伝説 ------------------------------------------------------------------ */
  {
    id: 'oarfish',
    name: t('リュウグウノツカイ', 'Oarfish', 'Сельдяной король'),
    rarity: 'legendary',
    length: [300, 800],
    weight: 0.0004,
    speed: 0.5,
    strength: 0.2,
    stamina: 0.9,
    sight: 2.6,
    behavior: 'cruise',
    depth: [15, 200],
    distance: [60, 300],
    seasons: ['winter'],
    baits: ['shrimp'],
    look: { shape: 'long', color: '#d8dde4', belly: '#f4f6f8', mark: '#e0404a' },
  },
  {
    id: 'coelacanth',
    name: t('シーラカンス', 'Coelacanth', 'Латимерия'),
    rarity: 'legendary',
    length: [120, 200],
    weight: 0.012,
    speed: 0.6,
    strength: 0.22,
    stamina: 0.95,
    sight: 2.2,
    behavior: 'bottom',
    depth: [60, 300],
    distance: [120, 300],
    times: ['night'],
    baits: ['squid'],
    look: { shape: 'fish', color: '#3a4a6a', pattern: 'spots', mark: '#e8eef4' },
  },
  {
    id: 'golden-carp',
    name: t('金色のコイ', 'Golden carp', 'Золотой карп'),
    rarity: 'legendary',
    length: [40, 90],
    weight: 0.014,
    speed: 0.7,
    strength: 0.12,
    stamina: 0.8,
    sight: 2.2,
    behavior: 'surface',
    depth: [0.3, 3],
    distance: [0, 6],
    times: ['morning'],
    baits: ['worm'],
    look: { shape: 'fish', color: '#f0c040', pattern: 'gold' },
    secret: true,
  },
  {
    id: 'rainbow-fish',
    name: t('にじ色の魚', 'Rainbow fish', 'Радужная рыба'),
    rarity: 'legendary',
    length: [30, 70],
    weight: 0.012,
    speed: 1.4,
    strength: 0.12,
    stamina: 0.7,
    sight: 2.6,
    behavior: 'darting',
    depth: [3, 20],
    distance: [10, 60],
    seasons: ['spring'],
    baits: ['lure'],
    look: { shape: 'fish', color: '#8ab4f8', pattern: 'rainbow' },
  },

  /* はずれ・おまけ（海の底に落ちていて、エサを引きずると引っかかる） ---------- */
  {
    id: 'boot',
    name: t('長靴', 'Old boot', 'Старый сапог'),
    rarity: 'common',
    kind: 'junk',
    length: [25, 30],
    weight: 0.035,
    speed: 0,
    strength: 0.02,
    stamina: 1,
    sight: 0,
    behavior: 'bottom',
    depth: anywhere,
    distance: anywhere,
    baits: [],
    look: { shape: 'boot', color: '#3a4a3a' },
  },
  {
    id: 'can',
    name: t('空き缶', 'Empty can', 'Пустая банка'),
    rarity: 'common',
    kind: 'junk',
    length: [10, 13],
    weight: 0.02,
    speed: 0,
    strength: 0,
    stamina: 1,
    sight: 0,
    behavior: 'bottom',
    depth: anywhere,
    distance: anywhere,
    baits: [],
    look: { shape: 'can', color: '#c84a3a' },
  },
  {
    id: 'driftwood',
    name: t('流木', 'Driftwood', 'Коряга'),
    rarity: 'common',
    kind: 'junk',
    length: [40, 120],
    weight: 0.004,
    speed: 0,
    strength: 0.04,
    stamina: 1,
    sight: 0,
    behavior: 'bottom',
    depth: anywhere,
    distance: anywhere,
    baits: [],
    look: { shape: 'wood', color: '#8a7050' },
  },
  {
    id: 'treasure-chest',
    name: t('宝箱', 'Treasure chest', 'Сундук с сокровищами'),
    rarity: 'rare',
    kind: 'treasure',
    length: [35, 45],
    weight: 0.05,
    speed: 0,
    strength: 0.03,
    stamina: 1,
    sight: 0,
    behavior: 'bottom',
    depth: anywhere,
    distance: anywhere,
    baits: [],
    look: { shape: 'chest', color: '#a8783a' },
  },
];

const speciesById = new Map(fishSpecies.map((species) => [species.id, species]));

export function fishSpeciesById(id: string): FishSpecies | undefined {
  return speciesById.get(id);
}

export function kindOf(species: FishSpecies): CatchKind {
  return species.kind ?? 'fish';
}

/** 図鑑に載る魚（はずれと宝箱は、べつの「おまけ」）。 */
export const dexSpecies = fishSpecies.filter((species) => kindOf(species) === 'fish');

/** はずれと宝箱。 */
export const extraCatches = fishSpecies.filter((species) => kindOf(species) !== 'fish');

/** 長さ（cm）から重さ（g）。 */
export function fishWeight(species: FishSpecies, length: number): number {
  return Math.round(species.weight * length ** 3);
}
