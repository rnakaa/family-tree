import type { ItemText } from './catalog/index.js';
import type { Season } from './decor.js';

/**
 * みんなの花壇（rnakaa/family-tree#45）。庭には、生きている家族1人ずつの花壇がある。
 * 種をまくと、だれでも水をやれる（1人が1つの花壇に1日1回）。水をもらった日の数で育って咲く。
 * 水をもらえない日が続くと、しおれて眠る（枯れない。また水をやると起きる）。
 * 育ち方は、サーバーが日付（日本時間）から決める。
 *
 * 何色の花かは、はじめて咲いた日にわかる。いろいろな人が水をやった花ほど、めずらしい色が出やすい。
 * 咲いた花は摘んで花束にし、家族の花壇に飾れる（株は残り、また咲く）。同じ花の色ちがいどうしを
 * かけ合わせると、お店の種からは咲かない色が出る。見つけた色と、庭に来た生き物は、家族みんなの
 * 花図鑑に残る。どれもコインにはならない（docs/plaza-economy.md）。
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
  /** 摘んだあと、また咲くまでに要る、水をもらった日の数。 */
  rebloom: number;
  /** 一度に摘める本数。 */
  stems: number;
  /** 色ちがい。 */
  varieties: readonly Variety[];
}

/** 色の出やすさ。common はお店の種から、rare はときどき、dream はかけ合わせからだけ咲く。 */
export type VarietyRarity = 'common' | 'rare' | 'dream';

export interface Variety {
  id: string;
  name: ItemText;
  rarity: VarietyRarity;
  /** 花びらの色（根もと・先）と、花の芯の色。 */
  base: string;
  tip: string;
  center: string;
}

const variety = (
  id: string,
  rarity: VarietyRarity,
  [ja, en, ru]: readonly [string, string, string],
  [base, tip, center]: readonly [string, string, string],
): Variety => ({ id, rarity, name: { ja, en, ru }, base, tip, center });

export const flowers: Record<FlowerId, FlowerSpec> = {
  wild: {
    id: 'wild',
    name: { ja: '野の花', en: 'Wildflowers', ru: 'Полевые цветы' },
    days: 3,
    shape: 'daisy',
    petals: ['#ffffff', '#ffd6e7', '#fff1a1', '#dccbff'],
    center: '#f6c945',
    height: 0.42,
    rebloom: 1,
    stems: 3,
    varieties: [
      variety(
        'snow',
        'common',
        ['雪しろ', 'Snow white', 'Белоснежный'],
        ['#f3ecd2', '#ffffff', '#f6c945'],
      ),
      variety(
        'peach',
        'common',
        ['もも', 'Peach pink', 'Персиковый'],
        ['#ffe3ec', '#ff9fc0', '#f8cf58'],
      ),
      variety(
        'honey',
        'common',
        ['はちみつ', 'Honey', 'Медовый'],
        ['#ffd34d', '#fff0a0', '#c9791d'],
      ),
      variety(
        'violet',
        'rare',
        ['すみれ色', 'Violet', 'Фиалковый'],
        ['#ece2ff', '#8a63e0', '#ffe07a'],
      ),
      variety(
        'daybreak',
        'dream',
        ['朝やけ', 'Daybreak', 'Рассвет'],
        ['#ffd27a', '#ff6f91', '#fff3c4'],
      ),
    ],
  },
  tulip: {
    id: 'tulip',
    name: { ja: 'チューリップ', en: 'Tulips', ru: 'Тюльпаны' },
    days: 4,
    shape: 'cup',
    petals: ['#ff5f6d', '#ffd23f', '#ff9ecb', '#ffffff'],
    center: '#ffe28a',
    height: 0.5,
    rebloom: 3,
    stems: 2,
    varieties: [
      variety('red', 'common', ['赤', 'Red', 'Красный'], ['#c81f38', '#ff5a5f', '#2c1a24']),
      variety('yellow', 'common', ['黄', 'Yellow', 'Жёлтый'], ['#f0a91c', '#ffdf4d', '#6b4a12']),
      variety('pink', 'common', ['ピンク', 'Pink', 'Розовый'], ['#fff0f2', '#ff8fbe', '#e9c35a']),
      variety('white', 'common', ['白', 'White', 'Белый'], ['#eef3dc', '#ffffff', '#e9c35a']),
      variety(
        'flame',
        'rare',
        ['ほのお絞り', 'Flamed', 'Пламенный'],
        ['#fff6e6', '#d7263d', '#e9c35a'],
      ),
      variety(
        'nocturne',
        'dream',
        ['夜想曲', 'Nocturne', 'Ноктюрн'],
        ['#2a1030', '#7a3f9d', '#ffcf5c'],
      ),
    ],
  },
  cosmos: {
    id: 'cosmos',
    name: { ja: 'コスモス', en: 'Cosmos', ru: 'Космея' },
    days: 4,
    shape: 'star',
    petals: ['#ff8fc8', '#ffffff', '#d94f9b'],
    center: '#f8d13f',
    height: 0.66,
    rebloom: 1,
    stems: 3,
    varieties: [
      variety('pink', 'common', ['ピンク', 'Pink', 'Розовый'], ['#ffc6e2', '#f57fbb', '#f8d13f']),
      variety('white', 'common', ['白', 'White', 'Белый'], ['#ffeaf4', '#ffffff', '#f8d13f']),
      variety(
        'crimson',
        'common',
        ['紅', 'Crimson', 'Багряный'],
        ['#e0559b', '#a81d5e', '#f8d13f'],
      ),
      variety(
        'chocolate',
        'rare',
        ['ショコラ', 'Chocolate', 'Шоколадный'],
        ['#7c2a35', '#4a1420', '#d9a441'],
      ),
      variety(
        'aurora',
        'dream',
        ['オーロラ', 'Aurora', 'Полярное сияние'],
        ['#fff6c9', '#7fd6d0', '#ff9ecf'],
      ),
    ],
  },
  sunflower: {
    id: 'sunflower',
    name: { ja: 'ひまわり', en: 'Sunflowers', ru: 'Подсолнухи' },
    days: 5,
    shape: 'sun',
    petals: ['#ffc928', '#ffb300'],
    center: '#6b3f1d',
    height: 1.05,
    rebloom: 4,
    stems: 1,
    varieties: [
      variety('gold', 'common', ['こがね', 'Gold', 'Золотой'], ['#f29a12', '#ffd02e', '#54301a']),
      variety(
        'lemon',
        'common',
        ['レモン', 'Lemon', 'Лимонный'],
        ['#ffd84a', '#fff2a1', '#6d4a22'],
      ),
      variety('sunset', 'rare', ['夕やけ', 'Sunset', 'Закат'], ['#7a1e18', '#ee7a2b', '#2f1710']),
      variety(
        'whitesun',
        'dream',
        ['白い太陽', 'White sun', 'Белое солнце'],
        ['#ffe9b3', '#fffdf5', '#3a2a4d'],
      ),
    ],
  },
  hydrangea: {
    id: 'hydrangea',
    name: { ja: 'あじさい', en: 'Hydrangeas', ru: 'Гортензии' },
    days: 5,
    shape: 'ball',
    petals: ['#7aa7ff', '#b08cff', '#ff9ed1'],
    center: '#ffffff',
    height: 0.5,
    rebloom: 2,
    stems: 2,
    varieties: [
      variety('blue', 'common', ['青', 'Blue', 'Синий'], ['#b9d4ff', '#5f8ff0', '#ffffff']),
      variety('lilac', 'common', ['藤色', 'Lilac', 'Сиреневый'], ['#e3d2ff', '#a37cf0', '#ffffff']),
      variety(
        'rose',
        'common',
        ['桃色', 'Rose pink', 'Розовый'],
        ['#ffd9ea', '#f57fb5', '#ffffff'],
      ),
      variety(
        'snowball',
        'rare',
        ['雪だま', 'Snowball', 'Снежный шар'],
        ['#e6f2d5', '#ffffff', '#dcefb0'],
      ),
      variety(
        'kaleido',
        'dream',
        ['万華鏡', 'Kaleidoscope', 'Калейдоскоп'],
        ['#ffffff', '#4353d8', '#fff3b0'],
      ),
    ],
  },
  rose: {
    id: 'rose',
    name: { ja: 'バラ', en: 'Roses', ru: 'Розы' },
    days: 6,
    shape: 'rose',
    petals: ['#e0314b', '#ff7aa2', '#fff4f0'],
    center: '#b3203a',
    height: 0.6,
    rebloom: 2,
    stems: 2,
    varieties: [
      variety('red', 'common', ['赤', 'Red', 'Красный'], ['#7d0f22', '#dd2c47', '#5a0a18']),
      variety('pink', 'common', ['ピンク', 'Pink', 'Розовый'], ['#f2668f', '#ffb0c6', '#c9446d']),
      variety('white', 'common', ['白', 'White', 'Белый'], ['#f6e7c8', '#fffdf8', '#ecd59c']),
      variety(
        'apricot',
        'rare',
        ['あんず', 'Apricot', 'Абрикосовый'],
        ['#ee7f45', '#ffd3a1', '#d9622e'],
      ),
      variety(
        'blue',
        'dream',
        ['青いバラ', 'Blue rose', 'Синяя роза'],
        ['#2f3f9c', '#93b4ff', '#20296b'],
      ),
    ],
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
    rebloom: 3,
    stems: 1,
    varieties: [
      variety(
        'moon',
        'common',
        ['月しろ', 'Moon white', 'Лунно-белый'],
        ['#f0f3d2', '#fffef6', '#fff3b0'],
      ),
      variety(
        'blush',
        'rare',
        ['さくら月', 'Cherry moon', 'Розовая луна'],
        ['#ffd9e6', '#fff4f7', '#ffe08a'],
      ),
      variety(
        'stardust',
        'dream',
        ['星くず', 'Stardust', 'Звёздная пыль'],
        ['#8fb4ff', '#eef4ff', '#ffffff'],
      ),
    ],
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
  /** 最後に摘んだときの、水をもらった日の数（摘んでいなければ null）。 */
  cutDays?: number | null;
}): Growth {
  const spec = flowers[input.flower];
  const days = Math.max(0, input.wateredDays);
  const since = daysBetween(input.lastWatered ?? input.plantedOn, input.today);
  const sleeping = since >= SLEEP_AFTER_DAYS;
  // 摘んだあとは、つぼみに戻り、種からより早くまた咲く。
  if (input.cutDays !== undefined && input.cutDays !== null) {
    const left = Math.max(0, spec.rebloom - Math.max(0, days - input.cutDays));
    return { stage: left === 0 ? 'bloom' : 'bud', sleeping, wateredDays: days, daysLeft: left };
  }
  const stage: GrowthStage =
    days >= spec.days
      ? 'bloom'
      : days >= Math.ceil(spec.days / 2)
        ? 'bud'
        : days >= 1
          ? 'sprout'
          : 'seed';
  return {
    stage,
    sleeping,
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

/* 色ちがい ------------------------------------------------------------------ */

export function varietyOf(flower: FlowerId, id: string | null | undefined): Variety | undefined {
  return flowers[flower].varieties.find((entry) => entry.id === id);
}

/** 図鑑の鍵（'tulip:red'）。 */
export function varietyKey(flower: FlowerId, id: string): string {
  return `${flower}:${id}`;
}

/** めずらしい色が出る割合。水をやった人が1人なら6%、1人ふえるごとに8%ずつ上がり、40%まで。 */
export function rareChance(helpers: number): number {
  return Math.min(0.4, 0.06 + 0.08 * Math.max(0, helpers - 1));
}

function pickOf(flower: FlowerId, rarity: VarietyRarity, random: () => number): Variety {
  const list = flowers[flower].varieties.filter((entry) => entry.rarity === rarity);
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
}

/** はじめて咲いたときの色（種から）。 */
export function rollVariety(flower: FlowerId, helpers: number, random: () => number): Variety {
  return pickOf(flower, random() < rareChance(helpers) ? 'rare' : 'common', random);
}

/** 決まった文字からいつも同じ数（0以上1未満）を作る。日替わりのようすや、昔の花の色に使う。 */
export function hashUnit(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 1540483477);
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}

/** 色が決まる前（この仕組みができる前）に咲いていた花の色。いつ見ても同じ、ふつうの色。 */
export function legacyVariety(flower: FlowerId, seed: string): Variety {
  return pickOf(flower, 'common', () => hashUnit(seed));
}

/** かけ合わせられるか：同じ花の、色ちがいどうし。 */
export function canCross(
  a: { flower: FlowerId; variety: string },
  b: { flower: FlowerId; variety: string },
): boolean {
  return a.flower === b.flower && a.variety !== b.variety;
}

/** かけ合わせた種から咲く色。めずらしい色を親にすると、夢の色が出やすい。 */
export function crossVariety(
  flower: FlowerId,
  parents: readonly [string, string],
  random: () => number,
): Variety {
  const special = parents.some((id) => (varietyOf(flower, id)?.rarity ?? 'common') !== 'common');
  return pickOf(flower, random() < (special ? 0.5 : 0.25) ? 'dream' : 'rare', random);
}

/* 花束 ---------------------------------------------------------------------- */

export const BOUQUET_MIN = 3;
export const BOUQUET_MAX = 7;
/** 花束を飾っておく日数と、1人が1日に贈れる数。 */
export const BOUQUET_DAYS = 7;
export const BOUQUETS_PER_DAY = 3;
export const BOUQUET_MESSAGE_MAX = 60;

export interface Stem {
  flower: FlowerId;
  variety: string;
}

export interface Bouquet {
  id: string;
  from: { id: string; name: string } | null;
  stems: Stem[];
  message: string;
  /** 贈った日（日本時間）。 */
  day: string;
}

/* 天気と、庭に来る生き物 -------------------------------------------------------- */

export const gardenWeathers = ['sunny', 'cloudy', 'rain', 'snow'] as const;
export type GardenWeather = (typeof gardenWeathers)[number];

/** その日の花壇の天気。日付だけで決まるので、だれが見ても同じ。 */
export function gardenWeather(day: string, season: Season): GardenWeather {
  const roll = hashUnit(`weather:${day}`);
  if (roll < 0.55) return 'sunny';
  if (roll < 0.75) return 'cloudy';
  return season === 'winter' ? 'snow' : 'rain';
}

export const visitorIds = [
  'bee',
  'white-butterfly',
  'swallowtail',
  'ladybug',
  'red-dragonfly',
  'frog',
  'snail',
  'firefly',
  'hawkmoth',
  'white-eye',
  'robin',
  'hedgehog',
  'rabbit',
  'owl',
] as const;
export type VisitorId = (typeof visitorIds)[number];

export interface VisitorSpec {
  id: VisitorId;
  name: ItemText;
  /** 図鑑に出す、会い方のヒント。 */
  hint: ItemText;
  seasons: readonly Season[];
  /** 昼（day）だけか、夕方から夜（evening）だけか。 */
  time: 'day' | 'evening' | 'any';
  weather?: readonly GardenWeather[];
  /** この花のどれかが咲いている花壇に来る（なければ、咲いている花壇ならどこでも）。 */
  likes?: readonly FlowerId[];
  /** 来られる日に、ほんとうに来る割合。 */
  chance: number;
}

const visitor = (
  id: VisitorId,
  name: readonly [string, string, string],
  hint: readonly [string, string, string],
  when: Omit<VisitorSpec, 'id' | 'name' | 'hint'>,
): VisitorSpec => ({
  id,
  name: { ja: name[0], en: name[1], ru: name[2] },
  hint: { ja: hint[0], en: hint[1], ru: hint[2] },
  ...when,
});

const warm: readonly Season[] = ['spring', 'summer', 'autumn'];
const every: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export const visitors: Record<VisitorId, VisitorSpec> = {
  bee: visitor(
    'bee',
    ['ミツバチ', 'Honeybee', 'Медоносная пчела'],
    [
      'あたたかい季節の昼、ひまわりや野の花に',
      'By day in the warm seasons, on sunflowers or wildflowers',
      'Днём в тёплое время, на подсолнухах и полевых цветах',
    ],
    {
      seasons: warm,
      time: 'day',
      weather: ['sunny', 'cloudy'],
      likes: ['sunflower', 'wild'],
      chance: 0.6,
    },
  ),
  'white-butterfly': visitor(
    'white-butterfly',
    ['モンシロチョウ', 'Small white', 'Репница'],
    ['春と夏の晴れた昼に', 'On sunny days in spring and summer', 'Солнечным днём весной и летом'],
    { seasons: ['spring', 'summer'], time: 'day', weather: ['sunny'], chance: 0.6 },
  ),
  swallowtail: visitor(
    'swallowtail',
    ['アゲハチョウ', 'Swallowtail', 'Махаон'],
    [
      '晴れた昼、コスモスやバラに',
      'On sunny days, on cosmos or roses',
      'Солнечным днём, на космее и розах',
    ],
    { seasons: warm, time: 'day', weather: ['sunny'], likes: ['cosmos', 'rose'], chance: 0.45 },
  ),
  ladybug: visitor(
    'ladybug',
    ['テントウムシ', 'Ladybird', 'Божья коровка'],
    [
      'あたたかい季節の昼、バラやチューリップに',
      'By day in the warm seasons, on roses or tulips',
      'Днём в тёплое время, на розах и тюльпанах',
    ],
    { seasons: warm, time: 'day', likes: ['rose', 'tulip'], chance: 0.5 },
  ),
  'red-dragonfly': visitor(
    'red-dragonfly',
    ['赤とんぼ', 'Red dragonfly', 'Красная стрекоза'],
    ['秋の晴れた日に', 'On fine autumn days', 'В ясные осенние дни'],
    { seasons: ['autumn'], time: 'day', weather: ['sunny', 'cloudy'], chance: 0.6 },
  ),
  frog: visitor(
    'frog',
    ['アマガエル', 'Tree frog', 'Квакша'],
    ['雨の日に', 'On rainy days', 'В дождливые дни'],
    { seasons: warm, time: 'any', weather: ['rain'], chance: 0.7 },
  ),
  snail: visitor(
    'snail',
    ['カタツムリ', 'Snail', 'Улитка'],
    ['雨の日、あじさいに', 'On rainy days, on hydrangeas', 'В дождь, на гортензиях'],
    { seasons: warm, time: 'any', weather: ['rain'], likes: ['hydrangea'], chance: 0.8 },
  ),
  firefly: visitor(
    'firefly',
    ['ホタル', 'Firefly', 'Светлячок'],
    ['夏の夜に', 'On summer nights', 'Летними ночами'],
    { seasons: ['summer'], time: 'evening', weather: ['sunny', 'cloudy'], chance: 0.7 },
  ),
  hawkmoth: visitor(
    'hawkmoth',
    ['スズメガ', 'Hawk moth', 'Бражник'],
    [
      '夜、月下美人が開くころ',
      'At night, when moonflowers open',
      'Ночью, когда раскрываются лунные цветы',
    ],
    { seasons: every, time: 'evening', likes: ['moonflower'], chance: 0.6 },
  ),
  'white-eye': visitor(
    'white-eye',
    ['メジロ', 'White-eye', 'Белоглазка'],
    ['冬と春の昼に', 'By day in winter and spring', 'Днём зимой и весной'],
    { seasons: ['winter', 'spring'], time: 'day', chance: 0.5 },
  ),
  robin: visitor(
    'robin',
    ['コマドリ', 'Robin', 'Зарянка'],
    ['秋と冬の昼に', 'By day in autumn and winter', 'Днём осенью и зимой'],
    { seasons: ['autumn', 'winter'], time: 'day', chance: 0.5 },
  ),
  hedgehog: visitor(
    'hedgehog',
    ['ハリネズミ', 'Hedgehog', 'Ёж'],
    ['あたたかい季節の夜に', 'At night in the warm seasons', 'Ночью в тёплое время года'],
    { seasons: warm, time: 'evening', chance: 0.45 },
  ),
  rabbit: visitor(
    'rabbit',
    ['野うさぎ', 'Wild rabbit', 'Дикий кролик'],
    [
      '雪の日か、春の夕方に',
      'On snowy days, or spring evenings',
      'В снежный день или весенним вечером',
    ],
    { seasons: ['winter', 'spring'], time: 'any', weather: ['snow', 'cloudy'], chance: 0.6 },
  ),
  owl: visitor(
    'owl',
    ['フクロウ', 'Owl', 'Сова'],
    ['秋と冬の静かな夜に', 'On quiet nights in autumn and winter', 'Тихими ночами осенью и зимой'],
    { seasons: ['autumn', 'winter'], time: 'evening', weather: ['sunny', 'cloudy'], chance: 0.45 },
  ),
};

export function isVisitorId(value: string): value is VisitorId {
  return (visitorIds as readonly string[]).includes(value);
}

/** 一度に来るのは、これだけまで。 */
export const VISITORS_MAX = 3;

/**
 * いま庭に来ている生き物と、いる花壇。日付・昼夜・天気・咲いている花から決まるので、
 * だれが見ても同じ。花がひとつも咲いていなければ、だれも来ない。
 */
export function visitorsNow(input: {
  day: string;
  season: Season;
  evening: boolean;
  weather: GardenWeather;
  blooming: readonly { personId: string; flower: FlowerId }[];
}): { id: VisitorId; personId: string }[] {
  const { day, season, evening, weather } = input;
  const phase = evening ? 'evening' : 'day';
  const beds = [...input.blooming].sort((a, b) => (a.personId < b.personId ? -1 : 1));
  const found = visitorIds.flatMap((id) => {
    const spec = visitors[id];
    if (!spec.seasons.includes(season)) return [];
    if (spec.time !== 'any' && spec.time !== phase) return [];
    if (spec.weather && !spec.weather.includes(weather)) return [];
    const roll = hashUnit(`${day}:${phase}:${id}`);
    if (roll >= spec.chance) return [];
    const places = beds.filter((bed) => !spec.likes || spec.likes.includes(bed.flower));
    const place = places[Math.floor(hashUnit(`${day}:${id}:place`) * places.length)];
    return place ? [{ id, personId: place.personId, roll: roll / spec.chance }] : [];
  });
  return found
    .sort((a, b) => a.roll - b.roll)
    .slice(0, VISITORS_MAX)
    .map(({ id, personId }) => ({ id, personId }));
}

/* 花図鑑 -------------------------------------------------------------------- */

/** 見つけた色（key は varietyKey）か、会った生き物（key は VisitorId）。家族みんなで1冊。 */
export interface GardenFind {
  kind: 'flower' | 'visitor';
  key: string;
  /** はじめて見つけた人（いなくなっていれば null）と、その日。 */
  by: { id: string; name: string } | null;
  day: string;
}

/** 図鑑のます目の数（花の色の数・生き物の数）。 */
export const varietyCount = flowerIds.reduce((sum, id) => sum + flowers[id].varieties.length, 0);
export const visitorCount = visitorIds.length;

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
    /** 花の色。はじめて咲くまでは、わからない（null）。 */
    variety: string | null;
    /** かけ合わせた種からの花。 */
    hybrid: boolean;
    /** 植えてから、水をやった人の数（多いほど、めずらしい色が出やすい）。 */
    helpers: number;
    /** 自分が、いま摘める（咲いていて、持ち主か植えた人）。 */
    canCut: boolean;
  } | null;
  /** この花壇に飾ってある花束（新しい順、3つまで）。 */
  bouquets: Bouquet[];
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
  /** いま何時か（日本時間、0〜23）と、その日の天気。 */
  hour: number;
  weather: GardenWeather;
  /** 自分のかご（摘んだ花）。 */
  basket: (Stem & { count: number })[];
  /** 自分の、かけ合わせた種。 */
  hybrids: { flower: FlowerId; count: number }[];
  /** 今日、もうかけ合わせた。 */
  crossedToday: boolean;
  /** 今日、あと何束贈れるか。 */
  bouquetsLeft: number;
  /** いま来ている生き物。 */
  visitors: { id: VisitorId; personId: string }[];
  /** 家族の花図鑑。 */
  finds: GardenFind[];
}
