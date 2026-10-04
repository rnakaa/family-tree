import type { ItemText } from './catalog/index.js';
import type { Season } from './decor.js';

/**
 * みんなの花壇（rnakaa/family-tree#45）。庭には、生きている家族1人ずつの花壇がある。
 * 種をまくと、だれでも水をやれる（1人が1つの花壇に1日1回）。水をもらった日の数で育って咲く。
 * 水をもらえない日が続くと、しおれて眠る（枯れない。また水をやると起きる）。
 * 育ち方は、サーバーが日付（日本時間）から決める。
 */

export const flowerIds = [
  'wild',
  'tulip',
  'cosmos',
  'sunflower',
  'hydrangea',
  'rose',
  'moonflower',
] as const;
export type FlowerId = (typeof flowerIds)[number];

/** 花の形（画面で作り分ける）。 */
export type FlowerShape = 'daisy' | 'cup' | 'star' | 'sun' | 'ball' | 'rose' | 'trumpet';

export interface FlowerSpec {
  id: FlowerId;
  name: ItemText;
  /** 咲くまでに要る、水をもらった日の数。 */
  days: number;
  shape: FlowerShape;
  /** 花びらの色（1本ずつ順に使う）と、花の芯の色。 */
  petals: readonly string[];
  center: string;
  /** 咲いたときの背の高さ（m）。 */
  height: number;
  /** 夜に光る（月下美人）。 */
  glow?: boolean;
}

export const flowers: Record<FlowerId, FlowerSpec> = {
  wild: {
    id: 'wild',
    name: { ja: '野の花', en: 'Wildflowers', ru: 'Полевые цветы' },
    days: 3,
    shape: 'daisy',
    petals: ['#ffffff', '#ffd6e7', '#fff1a1', '#dccbff'],
    center: '#f6c945',
    height: 0.42,
  },
  tulip: {
    id: 'tulip',
    name: { ja: 'チューリップ', en: 'Tulips', ru: 'Тюльпаны' },
    days: 4,
    shape: 'cup',
    petals: ['#ff5f6d', '#ffd23f', '#ff9ecb', '#ffffff'],
    center: '#ffe28a',
    height: 0.5,
  },
  cosmos: {
    id: 'cosmos',
    name: { ja: 'コスモス', en: 'Cosmos', ru: 'Космея' },
    days: 4,
    shape: 'star',
    petals: ['#ff8fc8', '#ffffff', '#d94f9b'],
    center: '#f8d13f',
    height: 0.66,
  },
  sunflower: {
    id: 'sunflower',
    name: { ja: 'ひまわり', en: 'Sunflowers', ru: 'Подсолнухи' },
    days: 5,
    shape: 'sun',
    petals: ['#ffc928', '#ffb300'],
    center: '#6b3f1d',
    height: 1.05,
  },
  hydrangea: {
    id: 'hydrangea',
    name: { ja: 'あじさい', en: 'Hydrangeas', ru: 'Гортензии' },
    days: 5,
    shape: 'ball',
    petals: ['#7aa7ff', '#b08cff', '#ff9ed1'],
    center: '#ffffff',
    height: 0.5,
  },
  rose: {
    id: 'rose',
    name: { ja: 'バラ', en: 'Roses', ru: 'Розы' },
    days: 6,
    shape: 'rose',
    petals: ['#e0314b', '#ff7aa2', '#fff4f0'],
    center: '#b3203a',
    height: 0.6,
  },
  moonflower: {
    id: 'moonflower',
    name: { ja: '月下美人', en: 'Moonflowers', ru: 'Лунные цветы' },
    days: 6,
    shape: 'trumpet',
    petals: ['#fffdf4'],
    center: '#fff3b0',
    height: 0.62,
    glow: true,
  },
};

/** 最初の種（野の花）。お店で買わなくても、いくらでもまける。 */
export const FREE_FLOWER: FlowerId = 'wild';

/** 水をもらえない日が、これだけ続くと眠る（植えた日から数えることもある）。 */
export const SLEEP_AFTER_DAYS = 3;

export const growthStages = ['seed', 'sprout', 'bud', 'bloom'] as const;
export type GrowthStage = (typeof growthStages)[number];

export interface Growth {
  stage: GrowthStage;
  /** しおれて眠っている（水をやると起きる）。 */
  sleeping: boolean;
  /** 水をもらった日の数（植えてから）。 */
  wateredDays: number;
  /** 咲くまで、あと何日の水やりか（咲いていれば0）。 */
  daysLeft: number;
}

export function isFlowerId(value: string): value is FlowerId {
  return (flowerIds as readonly string[]).includes(value);
}

/** 'YYYY-MM-DD' から 'YYYY-MM-DD' まで、何日あるか（to が後なら正）。 */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * 育ち方。水をもらった日の数で、種 → 芽 → つぼみ → 花と進む（1日に何人が水をやっても1日）。
 * 最後に水をもらった日（まだなら植えた日）から SLEEP_AFTER_DAYS 日たつと眠る。
 */
export function growthOf(input: {
  flower: FlowerId;
  wateredDays: number;
  /** 最後に水をもらった日（まだなら null）。 */
  lastWatered: string | null;
  plantedOn: string;
  today: string;
}): Growth {
  const spec = flowers[input.flower];
  const days = Math.max(0, input.wateredDays);
  const stage: GrowthStage =
    days >= spec.days
      ? 'bloom'
      : days >= Math.ceil(spec.days / 2)
        ? 'bud'
        : days >= 1
          ? 'sprout'
          : 'seed';
  const since = daysBetween(input.lastWatered ?? input.plantedOn, input.today);
  return {
    stage,
    sleeping: since >= SLEEP_AFTER_DAYS,
    wateredDays: days,
    daysLeft: Math.max(0, spec.days - days),
  };
}

/**
 * 種をまけるか。空いている花壇には、だれでもまける。花が植わっていれば、花壇の持ち主
 * （その人のアカウント）と、植えた人だけが植えかえられる。
 */
export function canPlant(
  bed: { planted: boolean; ownerId: string | null; plantedBy: string | null },
  userId: string,
): boolean {
  if (!bed.planted) return true;
  return bed.ownerId === userId || bed.plantedBy === userId;
}

/** 花壇1つ（GET /plaza/garden）。 */
export interface GardenBed {
  /** 家系図の人。 */
  personId: string;
  name: string;
  /** その人のアカウント（なければ null）。自分の花壇なら mine。 */
  ownerId: string | null;
  mine: boolean;
  /** 今日が誕生日（特別な花が咲く）。 */
  birthday: boolean;
  plant: {
    flower: FlowerId;
    plantedAt: string;
    plantedBy: { id: string; name: string } | null;
    growth: Growth;
  } | null;
  /** 今日、水をくれた人（先にくれた順）。 */
  wateredToday: { id: string; name: string }[];
  /** 自分が今日、もう水をやった。 */
  wateredByMe: boolean;
  /** 自分が、いま種をまける（植えかえも含む）。 */
  canPlant: boolean;
}

export interface GardenView {
  /** 日本時間の今日。 */
  today: string;
  /** 日本時間の季節（庭の芝の色）と、夕方から夜か（月下美人が光る）。 */
  season: Season;
  evening: boolean;
  /** 花壇（自分の花壇、年上の人から順）。 */
  beds: GardenBed[];
  /** まける種と、持っている数（最初の種は null＝いくらでも）。 */
  seeds: { flower: FlowerId; itemId: string | null; count: number | null }[];
}
