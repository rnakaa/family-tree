import type { ItemText } from './catalog/index.js';
import { achievementReward } from './economy.js';
import { dexSpecies } from './games/fishing/index.js';
import { wearItems } from './wardrobe.js';
import { benches, portals } from './world.js';

/**
 * ひろばの実績（rnakaa/family-tree#29）。ひろばの中のことだけを数える（家系図の編集などは数えない）。
 * 数える物（stat）を、ひろば・ゲーム・お店などのサーバーが出来事ごとに増やし、
 * 目標に届いたら、その段階をとる。報酬のコインは段階ごとに一度きり（economy.ts）。
 */

export const achievementTiers = ['bronze', 'silver', 'gold', 'rainbow'] as const;
export type AchievementTier = (typeof achievementTiers)[number];

export const achievementCategories = [
  'first',
  'social',
  'games',
  'fishing',
  'collection',
  'seasons',
  'secret',
] as const;
export type AchievementCategory = (typeof achievementCategories)[number];

/**
 * 数える物と、その数え方。
 * - count：出来事のたびに足す
 * - max：これまでのいちばん大きな値（連勝・持っている服の数など）
 * - set：集めた種類の数（会った人・立った入口など。同じものは二度数えない）
 */
export const statKinds = {
  visits: 'count',
  avatar_saved: 'count',
  emotes: 'count',
  bubbles: 'count',
  sits: 'count',
  walk_m: 'count',
  portals: 'set',
  edge: 'count',
  fountain_laps: 'count',
  met: 'set',
  crowd: 'max',
  gifts_sent: 'count',
  gift_to: 'set',
  gift_from: 'set',
  birthday_gifts: 'count',
  invites: 'count',
  wins_checkers: 'count',
  wins_chess: 'count',
  trolley_goals: 'count',
  win_streak: 'max',
  flawless_wins: 'count',
  quick_wins: 'count',
  promotions: 'count',
  trolley_perfect: 'count',
  trolley_riders: 'max',
  games_played: 'count',
  played_with: 'set',
  duels: 'count',
  duel_wins: 'count',
  tournament_podiums: 'count',
  tournament_wins: 'count',
  fish_caught: 'count',
  fish_uncommon: 'count',
  fish_rare: 'count',
  fish_epic: 'count',
  fish_legendary: 'count',
  dex: 'set',
  big_fish: 'count',
  night_fish: 'count',
  dawn_fish: 'count',
  coop_fish: 'count',
  boat: 'count',
  aquarium: 'max',
  boots: 'count',
  wear_owned: 'max',
  hats_owned: 'max',
  limited_owned: 'max',
  stamp_cards: 'max',
  purchases: 'count',
  coins_earned: 'max',
  coins_held: 'max',
  new_year: 'count',
  nye_fireworks: 'count',
  own_birthday: 'count',
  family_birthday: 'count',
  seasons: 'set',
  midnight: 'count',
  early: 'count',
  spins: 'count',
  fountain_wait: 'count',
  benches: 'set',
  treasures: 'count',
  daikichi_streak: 'max',
  fountain_coins: 'count',
  garden_plants: 'count',
  garden_waters: 'count',
  garden_beds: 'set',
  garden_blooms: 'count',
} as const satisfies Record<string, 'count' | 'max' | 'set'>;
export type StatKey = keyof typeof statKinds;
export type StatKind = (typeof statKinds)[StatKey];
export const statKeys = Object.keys(statKinds) as StatKey[];

/**
 * 目標。数のほかに、家族の全員（自分をのぞく、アカウントのある生きている人）、
 * 全部（入口・ベンチ・帽子など、表にある数）、その半分。
 */
export type AchievementGoal = number | 'everyone' | 'all' | 'half';

/** 目標と進み具合の数え方（画面で「3人」「1.2 km」のように出す）。 */
export type AchievementUnit =
  | 'times'
  | 'people'
  | 'km'
  | 'items'
  | 'coins'
  | 'laps'
  | 'fish'
  | 'cards'
  | 'wins'
  | 'kinds'
  | 'places';

/** 画面の絵（lucide のアイコンの名前）。 */
export type AchievementIcon =
  | 'door-open'
  | 'smile'
  | 'hand'
  | 'message-circle'
  | 'armchair'
  | 'footprints'
  | 'map'
  | 'mountain'
  | 'droplets'
  | 'users'
  | 'party-popper'
  | 'hand-heart'
  | 'gift'
  | 'heart-handshake'
  | 'heart'
  | 'cake'
  | 'mail'
  | 'circle-dot'
  | 'castle'
  | 'train-front'
  | 'flame'
  | 'shield'
  | 'zap'
  | 'crown'
  | 'brain'
  | 'users-round'
  | 'swords'
  | 'handshake'
  | 'flag'
  | 'medal'
  | 'award'
  | 'trophy'
  | 'fish'
  | 'book-open'
  | 'ruler'
  | 'moon'
  | 'sunrise'
  | 'hand-helping'
  | 'sailboat'
  | 'waves'
  | 'anchor'
  | 'shirt'
  | 'graduation-cap'
  | 'hourglass'
  | 'stamp'
  | 'shopping-bag'
  | 'coins'
  | 'piggy-bank'
  | 'sparkles'
  | 'star'
  | 'cake-slice'
  | 'leaf'
  | 'moon-star'
  | 'sun'
  | 'rotate-cw'
  | 'droplet'
  | 'gem'
  | 'clover'
  | 'sprout'
  | 'flower';

export interface AchievementStep {
  tier: AchievementTier;
  goal: AchievementGoal;
  /** この段階でもらえる称号（名札に出せる）。 */
  title?: ItemText;
}

export interface Achievement {
  id: string;
  category: AchievementCategory;
  icon: AchievementIcon;
  name: ItemText;
  description: ItemText;
  stat: StatKey;
  unit: AchievementUnit;
  /** 段階（目標の小さい順）。 */
  steps: AchievementStep[];
  /** とるまで、名前も中身も「？？？」。 */
  secret?: boolean;
  /** 人数の目標を、家族の人数までにする（家族が少なくても、とれるように）。 */
  capped?: boolean;
  /** まだない遊びで数える。その issue ができたら、とれるようになる。 */
  soon?: number;
}

const t = (ja: string, en: string, ru: string): ItemText => ({ ja, en, ru });
const step = (tier: AchievementTier, goal: AchievementGoal, title?: ItemText): AchievementStep =>
  title ? { tier, goal, title } : { tier, goal };

export const achievements: Achievement[] = [
  /* はじめの一歩 ------------------------------------------------------------ */
  {
    id: 'first-visit',
    category: 'first',
    icon: 'door-open',
    stat: 'visits',
    unit: 'times',
    name: t('はじめまして', 'Nice to meet you', 'Приятно познакомиться'),
    description: t(
      '初めてひろばに入る',
      'Enter the plaza for the first time',
      'Впервые зайти на площадь',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'my-face',
    category: 'first',
    icon: 'smile',
    stat: 'avatar_saved',
    unit: 'times',
    name: t('わたしの顔', 'My face', 'Моё лицо'),
    description: t('アバターを保存する', 'Save your avatar', 'Сохранить свой аватар'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'hello',
    category: 'first',
    icon: 'hand',
    stat: 'emotes',
    unit: 'times',
    name: t('こんにちは', 'Hello!', 'Привет!'),
    description: t(
      '初めて身ぶりをする',
      'Use a gesture for the first time',
      'Впервые сделать жест',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'first-words',
    category: 'first',
    icon: 'message-circle',
    stat: 'bubbles',
    unit: 'times',
    name: t('ひとこと', 'A few words', 'Пара слов'),
    description: t(
      '初めて吹き出しを出す',
      'Show a speech bubble for the first time',
      'Впервые показать облачко с текстом',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'rest',
    category: 'first',
    icon: 'armchair',
    stat: 'sits',
    unit: 'times',
    name: t('ひと休み', 'Take a break', 'Передышка'),
    description: t('ベンチに座る', 'Sit on a bench', 'Посидеть на скамейке'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'first-seed',
    category: 'first',
    icon: 'sprout',
    stat: 'garden_plants',
    unit: 'times',
    name: t('種まき', 'Sowing', 'Посев'),
    description: t(
      'みんなの花壇に、種をまく',
      'Plant a seed in the family garden',
      'Посадить семена в семейном саду',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'walker',
    category: 'first',
    icon: 'footprints',
    stat: 'walk_m',
    unit: 'km',
    name: t('お散歩', 'Stroll', 'Прогулка'),
    description: t(
      'ひろばを歩く（走っても数える）',
      'Walk around the plaza (running counts too)',
      'Гулять по площади (бег тоже считается)',
    ),
    steps: [
      step('bronze', 1000),
      step('silver', 10_000),
      step('gold', 42_195, t('マラソンランナー', 'Marathon runner', 'Марафонец')),
    ],
  },
  {
    id: 'explorer',
    category: 'first',
    icon: 'map',
    stat: 'portals',
    unit: 'places',
    name: t('冒険家', 'Explorer', 'Путешественник'),
    description: t(
      'すべての入口の前に立つ',
      'Stand in front of every entrance',
      'Постоять у каждого входа',
    ),
    steps: [step('silver', 'all')],
  },
  {
    id: 'hilltop',
    category: 'first',
    icon: 'mountain',
    stat: 'edge',
    unit: 'times',
    name: t('丘の上', 'On the hilltop', 'На вершине холма'),
    description: t(
      '歩けるところの、いちばん端まで行く',
      'Walk to the very edge of where you can go',
      'Дойти до самого края, куда можно пройти',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'fountain-laps',
    category: 'first',
    icon: 'droplets',
    stat: 'fountain_laps',
    unit: 'laps',
    name: t('噴水まわり', 'Around the fountain', 'Вокруг фонтана'),
    description: t(
      '噴水のまわりを歩いて回る',
      'Walk laps around the fountain',
      'Обходить фонтан по кругу',
    ),
    steps: [step('bronze', 10)],
  },

  /* ふれあい ---------------------------------------------------------------- */
  {
    id: 'meet',
    category: 'social',
    icon: 'users',
    stat: 'met',
    unit: 'people',
    capped: true,
    name: t('顔あわせ', 'Get-together', 'Встреча'),
    description: t(
      'ひろばで家族と同じ時間にいる',
      'Be in the plaza at the same time as family members',
      'Быть на площади одновременно с родными',
    ),
    steps: [
      step('bronze', 3),
      step('silver', 10),
      step('gold', 'everyone', t('ひろばの顔', 'Plaza regular', 'Завсегдатай площади')),
    ],
  },
  {
    id: 'lively',
    category: 'social',
    icon: 'party-popper',
    stat: 'crowd',
    unit: 'people',
    name: t('にぎやか', 'Lively', 'Оживлённо'),
    description: t(
      '大勢がいっしょにいるひろばにいる',
      'Be in the plaza when lots of people are there at once',
      'Быть на площади, когда там собралось много людей',
    ),
    steps: [step('silver', 5)],
  },
  {
    id: 'wave',
    category: 'social',
    icon: 'hand-heart',
    stat: 'emotes',
    unit: 'times',
    name: t('手をふる', 'Wave hello', 'Помахать рукой'),
    description: t('身ぶりをする', 'Use gestures', 'Делать жесты'),
    steps: [
      step('bronze', 100),
      step('silver', 1000, t('あいさつ名人', 'Greeting master', 'Мастер приветствий')),
    ],
  },
  {
    id: 'first-gift',
    category: 'social',
    icon: 'gift',
    stat: 'gifts_sent',
    unit: 'times',
    name: t('はじめての贈り物', 'First present', 'Первый подарок'),
    description: t(
      '家族にプレゼントを贈る',
      'Give a present to a family member',
      'Подарить подарок кому-то из родных',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'generous',
    category: 'social',
    icon: 'heart-handshake',
    stat: 'gift_to',
    unit: 'people',
    capped: true,
    name: t('贈り上手', 'Generous giver', 'Щедрая душа'),
    description: t(
      'たくさんの家族にプレゼントを贈る',
      'Give presents to many family members',
      'Дарить подарки многим родным',
    ),
    steps: [step('silver', 10), step('gold', 'everyone', t('サンタさん', 'Santa', 'Дед Мороз'))],
  },
  {
    id: 'popular',
    category: 'social',
    icon: 'heart',
    stat: 'gift_from',
    unit: 'people',
    capped: true,
    name: t('人気者', 'Popular', 'Любимец семьи'),
    description: t(
      'たくさんの家族からプレゼントをもらう',
      'Receive presents from many family members',
      'Получать подарки от многих родных',
    ),
    steps: [step('silver', 5)],
  },
  {
    id: 'birthday-gift',
    category: 'social',
    icon: 'cake',
    stat: 'birthday_gifts',
    unit: 'times',
    name: t('おめでとう', 'Happy birthday!', 'С днём рождения!'),
    description: t(
      '誕生日の人に、その日にプレゼントを贈る',
      'Give a present to someone on their birthday',
      'Подарить подарок кому-то в его день рождения',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'invite',
    category: 'social',
    icon: 'mail',
    stat: 'invites',
    unit: 'times',
    name: t('お誘い', 'Invitation', 'Приглашение'),
    description: t(
      'ゲームの部屋に人を招く、または招待を受けて入る',
      'Invite someone to a game room, or join one by invitation',
      'Позвать кого-нибудь в игровую комнату или прийти по приглашению',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'watering',
    category: 'social',
    icon: 'droplets',
    stat: 'garden_waters',
    unit: 'times',
    name: t('水やり', 'Watering', 'Полив'),
    description: t(
      'みんなの花壇で、花に水をやる',
      'Water the flowers in the family garden',
      'Поливать цветы в семейном саду',
    ),
    steps: [
      step('bronze', 1),
      step('silver', 30),
      step('gold', 200, t('みどりの手', 'Green thumb', 'Зелёные руки')),
    ],
  },
  {
    id: 'garden-round',
    category: 'social',
    icon: 'sprout',
    stat: 'garden_beds',
    unit: 'people',
    name: t('花壇めぐり', 'Garden round', 'Обход клумб'),
    description: t(
      'いろいろな家族の花壇に、水をやる',
      'Water the flower beds of many family members',
      'Поливать клумбы многих родных',
    ),
    steps: [step('bronze', 3), step('silver', 10), step('gold', 20)],
  },
  {
    id: 'in-bloom',
    category: 'social',
    icon: 'flower',
    stat: 'garden_blooms',
    unit: 'times',
    name: t('花ざかり', 'In full bloom', 'В полном цвету'),
    description: t(
      '自分がまいた種の花を、みんなの水やりで咲かせる',
      'See a flower you planted bloom with everyone’s watering',
      'Увидеть, как посаженный вами цветок расцвёл благодаря общему поливу',
    ),
    steps: [step('bronze', 1), step('silver', 5), step('gold', 20)],
  },

  /* ゲーム ------------------------------------------------------------------ */
  {
    id: 'first-win-checkers',
    category: 'games',
    icon: 'circle-dot',
    stat: 'wins_checkers',
    unit: 'times',
    name: t('初勝利（チェッカー）', 'First win: checkers', 'Первая победа: шашки'),
    description: t('チェッカーで勝つ', 'Win a game of checkers', 'Выиграть партию в шашки'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'first-win-chess',
    category: 'games',
    icon: 'castle',
    stat: 'wins_chess',
    unit: 'times',
    name: t('初勝利（チェス）', 'First win: chess', 'Первая победа: шахматы'),
    description: t('チェスで勝つ', 'Win a game of chess', 'Выиграть партию в шахматы'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'first-goal-trolley',
    category: 'games',
    icon: 'train-front',
    stat: 'trolley_goals',
    unit: 'times',
    name: t('ゴール！（トロッコ）', 'Made it! (trolley)', 'Доехали! (вагонетка)'),
    description: t(
      'トロッコでゴールまで行く',
      'Reach the goal on the trolley ride',
      'Доехать на вагонетке до конца',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'streak',
    category: 'games',
    icon: 'flame',
    stat: 'win_streak',
    unit: 'wins',
    name: t('連勝', 'Winning streak', 'Серия побед'),
    description: t(
      'チェスかチェッカーで、続けて勝つ',
      'Win chess or checkers games in a row',
      'Побеждать в шахматы или шашки подряд',
    ),
    steps: [step('bronze', 3), step('gold', 10, t('常勝', 'Unbeatable', 'Непобедимый'))],
  },
  {
    id: 'flawless',
    category: 'games',
    icon: 'shield',
    stat: 'flawless_wins',
    unit: 'times',
    name: t('無傷の勝利', 'Flawless victory', 'Чистая победа'),
    description: t(
      'チェッカーで、コマを1つも取られずに勝つ',
      'Win at checkers without losing a single piece',
      'Выиграть в шашки, не потеряв ни одной шашки',
    ),
    steps: [step('gold', 1)],
  },
  {
    id: 'lightning',
    category: 'games',
    icon: 'zap',
    stat: 'quick_wins',
    unit: 'times',
    name: t('電光石火', 'Lightning fast', 'Молниеносно'),
    description: t(
      'チェスで、20手以内に勝つ',
      'Win a chess game in 20 moves or fewer',
      'Выиграть в шахматы за 20 ходов или быстрее',
    ),
    steps: [step('silver', 1)],
  },
  {
    id: 'promotion',
    category: 'games',
    icon: 'crown',
    stat: 'promotions',
    unit: 'times',
    name: t('成り上がり', 'Rags to riches', 'Из пешек в ферзи'),
    description: t(
      'チェスで、ポーンをクイーンにする',
      'Promote a pawn to a queen in chess',
      'Провести пешку в ферзи',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'quiz-master',
    category: 'games',
    icon: 'brain',
    stat: 'trolley_perfect',
    unit: 'times',
    name: t('物知り', 'Know-it-all', 'Всезнайка'),
    description: t(
      'トロッコで、全問正解する',
      'Answer every question right on a trolley ride',
      'Ответить правильно на все вопросы в вагонетке',
    ),
    steps: [step('bronze', 1), step('gold', 10, t('物知り博士', 'Professor', 'Профессор'))],
  },
  {
    id: 'full-car',
    category: 'games',
    icon: 'users-round',
    stat: 'trolley_riders',
    unit: 'people',
    name: t('満員', 'Full car', 'Полный вагон'),
    description: t(
      '大勢でトロッコに乗る',
      'Ride the trolley with a full car',
      'Прокатиться на вагонетке полным составом',
    ),
    steps: [step('silver', 6)],
  },
  {
    id: 'veteran',
    category: 'games',
    icon: 'swords',
    stat: 'games_played',
    unit: 'times',
    name: t('百戦錬磨', 'Seasoned player', 'Бывалый игрок'),
    description: t('ゲームで遊ぶ', 'Play games', 'Играть в игры'),
    steps: [step('gold', 100, t('百戦錬磨', 'Veteran', 'Ветеран'))],
  },
  {
    id: 'played-everyone',
    category: 'games',
    icon: 'handshake',
    stat: 'played_with',
    unit: 'people',
    capped: true,
    name: t('みんなと遊んだ', 'Played with everyone', 'Сыграл со всеми'),
    description: t(
      '家族のみんなと、1回ずつゲームで遊ぶ',
      'Play a game with every family member',
      'Сыграть в игру с каждым из родных',
    ),
    steps: [step('gold', 'everyone')],
  },
  {
    id: 'challenger',
    category: 'games',
    icon: 'flag',
    stat: 'duels',
    unit: 'times',
    name: t('挑戦者', 'Challenger', 'Претендент'),
    description: t(
      '対決を申し込む、または受ける',
      'Send or accept a challenge',
      'Бросить вызов или принять его',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'duel-champion',
    category: 'games',
    icon: 'medal',
    stat: 'duel_wins',
    unit: 'times',
    name: t('対決の王者', 'Duel champion', 'Чемпион поединков'),
    description: t('対決で勝つ', 'Win challenges', 'Побеждать в поединках'),
    steps: [step('gold', 10)],
  },
  {
    id: 'tournament-podium',
    category: 'games',
    icon: 'award',
    stat: 'tournament_podiums',
    unit: 'times',
    name: t('表彰台', 'On the podium', 'На пьедестале'),
    description: t(
      'トーナメントで、準優勝以上になる',
      'Finish first or second in a tournament',
      'Занять первое или второе место в турнире',
    ),
    steps: [step('silver', 1)],
  },
  {
    id: 'tournament-winner',
    category: 'games',
    icon: 'trophy',
    stat: 'tournament_wins',
    unit: 'times',
    name: t('優勝', 'Champion', 'Чемпион'),
    description: t('トーナメントで優勝する', 'Win a tournament', 'Выиграть турнир'),
    steps: [step('gold', 1), step('rainbow', 3, t('チャンピオン', 'Champion', 'Чемпион'))],
  },

  /* 釣り -------------------------------------------------------------------- */
  {
    id: 'first-fish',
    category: 'fishing',
    icon: 'fish',
    stat: 'fish_caught',
    unit: 'fish',
    name: t('初めての一匹', 'First catch', 'Первый улов'),
    description: t('魚を釣る', 'Catch fish', 'Ловить рыбу'),
    steps: [
      step('bronze', 1),
      step('silver', 100),
      step('gold', 1000, t('釣り名人', 'Master angler', 'Мастер рыбалки')),
    ],
  },
  {
    id: 'catch-uncommon',
    category: 'fishing',
    icon: 'fish',
    stat: 'fish_uncommon',
    unit: 'fish',
    name: t('めずらしい魚', 'Uncommon fish', 'Необычная рыба'),
    description: t('めずらしい魚を釣る', 'Catch an uncommon fish', 'Поймать необычную рыбу'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'catch-rare',
    category: 'fishing',
    icon: 'fish',
    stat: 'fish_rare',
    unit: 'fish',
    name: t('レアな魚', 'Rare fish', 'Редкая рыба'),
    description: t('レアな魚を釣る', 'Catch a rare fish', 'Поймать редкую рыбу'),
    steps: [step('silver', 1)],
  },
  {
    id: 'catch-epic',
    category: 'fishing',
    icon: 'fish',
    stat: 'fish_epic',
    unit: 'fish',
    name: t('エピックな魚', 'Epic fish', 'Эпическая рыба'),
    description: t('エピックな魚を釣る', 'Catch an epic fish', 'Поймать эпическую рыбу'),
    steps: [step('gold', 1)],
  },
  {
    id: 'catch-legendary',
    category: 'fishing',
    icon: 'fish',
    stat: 'fish_legendary',
    unit: 'fish',
    name: t('伝説の魚', 'Legendary fish', 'Легендарная рыба'),
    description: t('伝説の魚を釣る', 'Catch a legendary fish', 'Поймать легендарную рыбу'),
    steps: [step('rainbow', 1)],
  },
  {
    id: 'fish-dex',
    category: 'fishing',
    icon: 'book-open',
    stat: 'dex',
    unit: 'kinds',
    name: t('魚の図鑑', 'Fish guide', 'Рыбный атлас'),
    description: t('図鑑に魚をそろえる', 'Fill in the fish guide', 'Заполнить рыбный атлас'),
    steps: [
      step('silver', 'half'),
      step('rainbow', 'all', t('魚博士', 'Fish expert', 'Знаток рыб')),
    ],
  },
  {
    id: 'big-fish',
    category: 'fishing',
    icon: 'ruler',
    stat: 'big_fish',
    unit: 'fish',
    name: t('大物', 'Big one', 'Крупная добыча'),
    description: t('1m以上の魚を釣る', 'Catch a fish over 1 m long', 'Поймать рыбу длиннее 1 м'),
    steps: [step('silver', 1)],
  },
  {
    id: 'night-angler',
    category: 'fishing',
    icon: 'moon',
    stat: 'night_fish',
    unit: 'fish',
    name: t('夜の釣り人', 'Night angler', 'Ночной рыбак'),
    description: t('夜に魚を釣る', 'Catch a fish at night', 'Поймать рыбу ночью'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'dawn-angler',
    category: 'fishing',
    icon: 'sunrise',
    stat: 'dawn_fish',
    unit: 'fish',
    name: t('朝まずめ', 'Dawn angler', 'Утренний клёв'),
    description: t(
      '朝5〜7時に魚を釣る',
      'Catch a fish between 5 and 7 a.m.',
      'Поймать рыбу с 5 до 7 утра',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'teamwork',
    category: 'fishing',
    icon: 'hand-helping',
    stat: 'coop_fish',
    unit: 'fish',
    name: t('力を合わせて', 'Teamwork', 'Вместе веселее'),
    description: t(
      '2人で大物を釣り上げる',
      'Land a big fish together with someone',
      'Вытащить крупную рыбу вдвоём',
    ),
    steps: [step('silver', 1)],
  },
  {
    id: 'offshore',
    category: 'fishing',
    icon: 'sailboat',
    stat: 'boat',
    unit: 'times',
    name: t('沖へ', 'Out to sea', 'В открытое море'),
    description: t('ボートで沖に出る', 'Go out to sea on a boat', 'Выйти в море на лодке'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'aquarium',
    category: 'fishing',
    icon: 'waves',
    stat: 'aquarium',
    unit: 'fish',
    name: t('水族館', 'Aquarium', 'Аквариум'),
    description: t('ひろばに魚を飾る', 'Display fish in the plaza', 'Выставить рыб на площади'),
    steps: [step('silver', 5), step('gold', 10)],
  },
  {
    id: 'boot',
    category: 'fishing',
    icon: 'anchor',
    stat: 'boots',
    unit: 'times',
    secret: true,
    name: t('長靴', 'Old boot', 'Старый сапог'),
    description: t('長靴を釣り上げる', 'Fish up an old boot', 'Выловить старый сапог'),
    steps: [step('bronze', 1)],
  },

  /* コレクション・お店 ------------------------------------------------------ */
  {
    id: 'fashion',
    category: 'collection',
    icon: 'shirt',
    stat: 'wear_owned',
    unit: 'items',
    name: t('おしゃれさん', 'Fashionista', 'Модник'),
    description: t('服を集める', 'Collect clothes', 'Собирать одежду'),
    steps: [
      step('bronze', 10),
      step('silver', 50),
      step('rainbow', 'all', t('おしゃれ番長', 'Style icon', 'Икона стиля')),
    ],
  },
  {
    id: 'hat-collector',
    category: 'collection',
    icon: 'graduation-cap',
    stat: 'hats_owned',
    unit: 'items',
    name: t('帽子コレクター', 'Hat collector', 'Коллекционер шляп'),
    description: t('帽子を全部そろえる', 'Collect every hat', 'Собрать все шляпы'),
    steps: [step('gold', 'all')],
  },
  {
    id: 'limited',
    category: 'collection',
    icon: 'hourglass',
    stat: 'limited_owned',
    unit: 'items',
    name: t('期間限定', 'Limited edition', 'Ограниченная серия'),
    description: t(
      '期間限定の品を手に入れる',
      'Get a limited-time item',
      'Получить предмет ограниченной серии',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'stamp-book',
    category: 'collection',
    icon: 'stamp',
    stat: 'stamp_cards',
    unit: 'cards',
    name: t('スタンプ帳', 'Stamp book', 'Альбом штампов'),
    description: t(
      'スタンプカードをそろえる',
      'Complete stamp cards',
      'Заполнять карточки со штампами',
    ),
    steps: [step('bronze', 1), step('silver', 10), step('gold', 52)],
  },
  {
    id: 'shopping',
    category: 'collection',
    icon: 'shopping-bag',
    stat: 'purchases',
    unit: 'times',
    name: t('お買い物', 'Shopping', 'Покупки'),
    description: t('お店で買い物をする', 'Buy something at the shop', 'Купить что-нибудь в лавке'),
    steps: [step('bronze', 1)],
  },
  {
    id: 'tycoon',
    category: 'collection',
    icon: 'coins',
    stat: 'coins_earned',
    unit: 'coins',
    name: t('大富豪', 'Tycoon', 'Богач'),
    description: t(
      'これまでに、コインをたくさんもらう',
      'Earn lots of coins over time',
      'Заработать много монет за всё время',
    ),
    steps: [step('gold', 10_000, t('大富豪', 'Tycoon', 'Магнат'))],
  },
  {
    id: 'piggy-bank',
    category: 'collection',
    icon: 'piggy-bank',
    stat: 'coins_held',
    unit: 'coins',
    name: t('貯金箱', 'Piggy bank', 'Копилка'),
    description: t('コインをためる', 'Save up coins', 'Накопить монеты'),
    steps: [step('silver', 5000)],
  },

  /* 季節と行事 -------------------------------------------------------------- */
  {
    id: 'new-year',
    category: 'seasons',
    icon: 'sparkles',
    stat: 'new_year',
    unit: 'times',
    name: t('あけましておめでとう', 'Happy New Year', 'С Новым годом'),
    description: t(
      '元日にひろばへ来る',
      'Visit the plaza on New Year’s Day',
      'Прийти на площадь 1 января',
    ),
    steps: [step('silver', 1)],
  },
  {
    id: 'countdown',
    category: 'seasons',
    icon: 'star',
    stat: 'nye_fireworks',
    unit: 'times',
    name: t('年越し', 'See the year out', 'Проводы года'),
    description: t(
      '大みそかの花火を見る',
      'Watch the New Year’s Eve fireworks',
      'Посмотреть новогодний салют',
    ),
    steps: [step('gold', 1)],
  },
  {
    id: 'my-birthday',
    category: 'seasons',
    icon: 'cake',
    stat: 'own_birthday',
    unit: 'times',
    name: t('お誕生日', 'My birthday', 'Мой день рождения'),
    description: t(
      '自分の誕生日にひろばへ来る',
      'Visit the plaza on your birthday',
      'Прийти на площадь в свой день рождения',
    ),
    steps: [step('silver', 1)],
  },
  {
    id: 'celebrate',
    category: 'seasons',
    icon: 'cake-slice',
    stat: 'family_birthday',
    unit: 'times',
    name: t('お祝い', 'Celebration', 'Праздник'),
    description: t(
      '家族の誕生日にひろばへ来る',
      'Visit the plaza on a family member’s birthday',
      'Прийти на площадь в день рождения кого-то из родных',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'four-seasons',
    category: 'seasons',
    icon: 'leaf',
    stat: 'seasons',
    unit: 'kinds',
    name: t('四季', 'Four seasons', 'Четыре сезона'),
    description: t(
      '春・夏・秋・冬のそれぞれに、ひろばへ来る',
      'Visit the plaza in spring, summer, autumn and winter',
      'Прийти на площадь весной, летом, осенью и зимой',
    ),
    steps: [step('gold', 4)],
  },
  {
    id: 'night-owl',
    category: 'seasons',
    icon: 'moon-star',
    stat: 'midnight',
    unit: 'times',
    name: t('夜ふかし', 'Night owl', 'Сова'),
    description: t(
      '夜0時台にひろばにいる',
      'Be in the plaza between midnight and 1 a.m.',
      'Быть на площади с полуночи до часу ночи',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'early-bird',
    category: 'seasons',
    icon: 'sun',
    stat: 'early',
    unit: 'times',
    name: t('早起き', 'Early bird', 'Жаворонок'),
    description: t(
      '朝5時台にひろばにいる',
      'Be in the plaza between 5 and 6 a.m.',
      'Быть на площади с 5 до 6 утра',
    ),
    steps: [step('bronze', 1)],
  },

  /* ひみつ ------------------------------------------------------------------ */
  {
    id: 'spin',
    category: 'secret',
    icon: 'rotate-cw',
    stat: 'spins',
    unit: 'times',
    secret: true,
    name: t('くるくる', 'Round and round', 'Голова кругом'),
    description: t(
      'その場で、くるっと回る身ぶりをたくさんする',
      'Spin around on the spot many times',
      'Много раз покружиться на месте',
    ),
    steps: [step('silver', 100)],
  },
  {
    id: 'wishing-coins',
    category: 'secret',
    icon: 'coins',
    stat: 'fountain_coins',
    unit: 'times',
    secret: true,
    name: t('願いごとの噴水', 'Wishing fountain', 'Фонтан желаний'),
    description: t(
      '噴水にコインを投げる',
      'Toss coins into the fountain',
      'Бросать монетки в фонтан',
    ),
    steps: [step('bronze', 10), step('gold', 100)],
  },
  {
    id: 'fountain-edge',
    category: 'secret',
    icon: 'droplet',
    stat: 'fountain_wait',
    unit: 'times',
    secret: true,
    name: t('噴水のへり', 'By the fountain', 'У фонтана'),
    description: t(
      '噴水のそばで、1分じっと立っている',
      'Stand still by the fountain for a whole minute',
      'Простоять у фонтана целую минуту',
    ),
    steps: [step('bronze', 1)],
  },
  {
    id: 'bench-tour',
    category: 'secret',
    icon: 'armchair',
    stat: 'benches',
    unit: 'places',
    secret: true,
    name: t('ベンチめぐり', 'Bench tour', 'Все скамейки'),
    description: t('全部のベンチに座る', 'Sit on every bench', 'Посидеть на каждой скамейке'),
    steps: [step('silver', 'all')],
  },
  {
    id: 'treasure-map',
    category: 'secret',
    icon: 'gem',
    stat: 'treasures',
    unit: 'times',
    secret: true,
    name: t('宝の地図', 'Treasure map', 'Карта сокровищ'),
    description: t(
      '宝探しで、宝を見つける',
      'Find treasures in the treasure hunt',
      'Находить сокровища в поисках клада',
    ),
    steps: [step('gold', 30)],
    soon: 47,
  },
  {
    id: 'great-luck',
    category: 'secret',
    icon: 'clover',
    stat: 'daikichi_streak',
    unit: 'times',
    secret: true,
    name: t('大吉', 'Great luck', 'Большая удача'),
    description: t(
      'おみくじで、大吉を続けて引く',
      'Draw “great luck” several times in a row',
      'Несколько раз подряд вытянуть «большую удачу»',
    ),
    steps: [step('gold', 3)],
  },
];

const byId = new Map(achievements.map((entry) => [entry.id, entry]));

export function achievementById(id: string): Achievement | undefined {
  return byId.get(id);
}

/** 段階の報酬のコイン。 */
export function tierCoins(tier: AchievementTier): number {
  return achievementReward[tier];
}

/** 表にある数（「全部」の目標）。まだない遊びの物は0（とれない）。 */
function totalOf(stat: StatKey): number {
  switch (stat) {
    case 'portals':
      return portals.length;
    case 'benches':
      return benches.length;
    case 'wear_owned':
      return wearItems.length;
    case 'hats_owned':
      return wearItems.filter((item) => item.slot === 'hat').length;
    case 'dex':
      return dexSpecies.length;
    default:
      return 0;
  }
}

export interface GoalContext {
  /** 自分をのぞいた家族の人数（アカウントのある、生きている人）。 */
  everyone: number;
}

/** 段階の目標の数。いまは届かない（家族がいない・まだない遊び）なら null。 */
export function goalOf(
  achievement: Achievement,
  step: AchievementStep,
  context: GoalContext,
): number | null {
  let goal: number;
  if (step.goal === 'everyone') goal = context.everyone;
  else if (step.goal === 'all') goal = totalOf(achievement.stat);
  else if (step.goal === 'half') goal = Math.ceil(totalOf(achievement.stat) / 2);
  else goal = achievement.capped ? Math.min(step.goal, context.everyone) : step.goal;
  return goal > 0 ? goal : null;
}

/** その値で届いている段階（小さい順）。 */
export function reachedTiers(
  achievement: Achievement,
  value: number,
  context: GoalContext,
): AchievementTier[] {
  return achievement.steps.flatMap((entry) => {
    const goal = goalOf(achievement, entry, context);
    return goal !== null && value >= goal ? [entry.tier] : [];
  });
}

/** 次に目指す段階と、その目標（全部とっていたら null）。 */
export function nextStep(
  achievement: Achievement,
  value: number,
  context: GoalContext,
): { tier: AchievementTier; goal: number | null } | null {
  for (const entry of achievement.steps) {
    const goal = goalOf(achievement, entry, context);
    if (goal === null || value < goal) return { tier: entry.tier, goal };
  }
  return null;
}

/** 段階の称号（なければ null）。 */
export function titleOf(id: string, tier: AchievementTier): ItemText | null {
  return achievementById(id)?.steps.find((entry) => entry.tier === tier)?.title ?? null;
}

/** 名札に飾れる実績の数。 */
export const SHOWCASE_MAX = 3;

/** 名札に出す実績の印（実績と、とった段階）。 */
export interface AchievementBadge {
  id: string;
  tier: AchievementTier;
}
