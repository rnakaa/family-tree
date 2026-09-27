import { seededRandom } from './random.js';

/**
 * 花火（rnakaa/family-tree#40）。いつ・どんな玉が上がるかを、日付と時刻から決まる乱数で決める。
 * ひろばの時計はサーバーに合わせてあるので、通信しなくても、みんながだいたい同じ花火を見られる。
 * 花火セット（#28）だけは、サーバーから全員に知らせる。
 *
 * 時刻は、いまはひろばの時計（日本時間。季節や夕方と同じ）。
 * 地域の時刻（#38）が決まったら、その人の地域の時刻に合わせる。
 */

export const shellKinds = [
  'chrysanthemum',
  'peony',
  'willow',
  'ring',
  'heart',
  'smile',
  'star',
] as const;
/** 菊・牡丹・柳・輪・ハート・笑顔・星。 */
export type ShellKind = (typeof shellKinds)[number];

/** 花火が上がるわけ：大みそか・誕生日の夜・花火セット。 */
export type FireworksOccasion = 'new-year' | 'birthday' | 'set';

/** 打ち上げる玉1つ。 */
export interface Shell {
  /** 打ち上げる時刻（ミリ秒）。 */
  at: number;
  kind: ShellKind;
  /** 見ている向きからの横の位置（-1〜1。画面の左右のはしのあたり）。 */
  side: number;
  /** 見ている人からの距離と、開く高さ（m）。 */
  distance: number;
  height: number;
  /** 開いたときの半径（m）。 */
  size: number;
  /** 火の粉の色と、尾・芯の色。 */
  color: string;
  accent: string;
  /** 輪・ハート・笑顔・星の傾き（ラジアン）。 */
  tilt: number;
  /** 0時ちょうどの大きな玉。 */
  grand: boolean;
}

/** 花火セット（#28）が上がり続ける時間。 */
export const FIREWORKS_SET_MS = 20_000;
/** 大みそかのカウントダウン（0時の10秒前から）。 */
export const COUNTDOWN_MS = 10_000;
/** 0時の「あけましておめでとう」を出しておく時間。 */
export const GREETING_MS = 15_000;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const JST_OFFSET_MS = 9 * HOUR;
/** 玉は10秒ずつの区切りで作る（区切りごとに、日付と時刻から乱数の種を決める）。 */
const SLOT_MS = 10 * SECOND;
/** 誕生日の夜：19〜22時に、4分おきに50秒ずつ上がる。 */
const BIRTHDAY_FROM = 19 * HOUR;
const BIRTHDAY_TO = 22 * HOUR;
const BIRTHDAY_EVERY = 4 * MINUTE;
const BIRTHDAY_SHOW = 50 * SECOND;
/** 大みそか：20時から、元日の0時30分まで。 */
const EVE_FROM = 20 * HOUR;
const NEW_YEAR_TO = 30 * MINUTE;

const COLORS = [
  '#ff4d6d',
  '#ffd166',
  '#4ade80',
  '#4cc9f0',
  '#b388ff',
  '#ff9f1c',
  '#ff70c8',
  '#f8f9ff',
];
const WILLOW = ['#ffcf70', '#ffb347', '#ffe3a3'];

/** ひろばの時計の、日付と、その日の0時からの時間。 */
function wall(time: number): { month: number; day: number; ms: number } {
  const shifted = new Date(time + JST_OFFSET_MS);
  return {
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    ms: (((time + JST_OFFSET_MS) % DAY) + DAY) % DAY,
  };
}

/** その時刻の花火の出し方。 */
type Phase =
  | 'eve'
  | 'countdown'
  | 'midnight'
  | 'celebration'
  | 'late'
  | 'birthday-show'
  | 'birthday-rest';

function phaseAt(time: number, birthday: boolean): Phase | null {
  const { month, day, ms } = wall(time);
  if (month === 12 && day === 31 && ms >= EVE_FROM) {
    return ms >= DAY - COUNTDOWN_MS ? 'countdown' : 'eve';
  }
  if (month === 1 && day === 1 && ms < NEW_YEAR_TO) {
    if (ms < SLOT_MS) return 'midnight';
    return ms < 2 * MINUTE ? 'celebration' : 'late';
  }
  if (birthday && ms >= BIRTHDAY_FROM && ms < BIRTHDAY_TO) {
    return (ms - BIRTHDAY_FROM) % BIRTHDAY_EVERY < BIRTHDAY_SHOW
      ? 'birthday-show'
      : 'birthday-rest';
  }
  return null;
}

/**
 * いまの花火：どの花火の時間か（occasion）と、いま玉が上がっているところか（live）。
 * 誕生日の夜は、数分おきの合間には上がらない。
 */
export function fireworksShow(
  time: number,
  birthday: boolean,
): { occasion: Exclude<FireworksOccasion, 'set'> | null; live: boolean } {
  const phase = phaseAt(time, birthday);
  if (!phase) return { occasion: null, live: false };
  if (phase === 'birthday-show' || phase === 'birthday-rest') {
    return { occasion: 'birthday', live: phase === 'birthday-show' };
  }
  return { occasion: 'new-year', live: phase !== 'countdown' };
}

/** 大みそかの0時の前後：残りの秒（10〜1）。0時からしばらくは 0。ほかのときは null。 */
export function newYearCountdown(time: number): number | null {
  const { month, day, ms } = wall(time);
  if (month === 12 && day === 31 && ms >= DAY - COUNTDOWN_MS) return Math.ceil((DAY - ms) / SECOND);
  if (month === 1 && day === 1 && ms < GREETING_MS) return 0;
  return null;
}

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function pick<T>(random: () => number, weights: [T, number][]): T {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of weights) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return weights[weights.length - 1]![0];
}

const newYearKinds: [ShellKind, number][] = [
  ['chrysanthemum', 3],
  ['peony', 3],
  ['willow', 2],
  ['ring', 1.5],
  ['star', 1],
  ['heart', 0.6],
  ['smile', 0.6],
];
const birthdayKinds: [ShellKind, number][] = [
  ['heart', 2.5],
  ['smile', 2],
  ['star', 1.5],
  ['peony', 2],
  ['chrysanthemum', 2],
  ['ring', 1],
  ['willow', 1],
];

/** 玉を1つ作る。 */
function makeShell(
  random: () => number,
  at: number,
  kinds: [ShellKind, number][],
  grand = false,
): Shell {
  const kind = pick(random, kinds);
  const distance = 48 + random() * 24;
  const color =
    kind === 'willow'
      ? WILLOW[Math.floor(random() * WILLOW.length)]!
      : kind === 'heart'
        ? random() < 0.7
          ? '#ff4d6d'
          : '#ff70c8'
        : kind === 'smile'
          ? '#ffd166'
          : COLORS[Math.floor(random() * COLORS.length)]!;
  return {
    at,
    kind,
    side: (random() * 2 - 1) * 0.85,
    distance,
    height: 6 + distance * 0.1 + random() * 3,
    size: grand ? 10 + random() * 2 : 5 + random() * 3.5,
    color,
    accent: kind === 'willow' ? '#fff1c1' : COLORS[Math.floor(random() * COLORS.length)]!,
    tilt: (random() * 2 - 1) * 0.4,
    grand,
  };
}

/** 区切り1つぶんの玉（区切りの始まりの時刻と、日付から決まる乱数で）。 */
function slotShells(start: number, birthday: boolean): Shell[] {
  const phase = phaseAt(start, birthday);
  if (!phase || phase === 'countdown' || phase === 'birthday-rest') return [];
  const random = seededRandom(hash(`fireworks:${phase}:${start}`));
  const shells: Shell[] = [];
  const add = (count: number, kinds: [ShellKind, number][], within = SLOT_MS) => {
    for (let index = 0; index < count; index++) {
      shells.push(makeShell(random, start + Math.floor(random() * within), kinds));
    }
  };
  switch (phase) {
    case 'eve':
      add(
        pick(random, [
          [1, 3],
          [2, 4.5],
          [3, 2.5],
        ]),
        newYearKinds,
      );
      // 2分ごとに、続けてたくさん上がる。
      if (Math.floor(start / SLOT_MS) % 12 === 0) add(5, newYearKinds, 3 * SECOND);
      break;
    case 'midnight':
      // 0時ちょうど：大きな玉が、いっせいに上がる。
      for (let index = 0; index < 14; index++) {
        shells.push(makeShell(random, start + Math.floor(random() * 1800), newYearKinds, true));
      }
      add(4, newYearKinds);
      break;
    case 'celebration':
      add(5 + Math.floor(random() * 3), newYearKinds);
      break;
    case 'late':
      add(
        pick(random, [
          [1, 3],
          [2, 4],
          [3, 2],
        ]),
        newYearKinds,
      );
      break;
    case 'birthday-show':
      add(3 + Math.floor(random() * 3), birthdayKinds);
      break;
  }
  return shells.sort((a, b) => a.at - b.at);
}

/** from より後、to までに打ち上げる玉（大みそか・誕生日の夜）。 */
export function scheduledShells(from: number, to: number, birthday: boolean): Shell[] {
  if (to <= from) return [];
  const shells: Shell[] = [];
  for (let start = Math.floor(from / SLOT_MS) * SLOT_MS; start <= to; start += SLOT_MS) {
    for (const shell of slotShells(start, birthday)) {
      if (shell.at > from && shell.at <= to) shells.push(shell);
    }
  }
  return shells;
}

/** 花火セット（#28）：startedAt から20秒の玉のうち、from より後、to までのもの。 */
export function setShells(startedAt: number, from: number, to: number): Shell[] {
  const random = seededRandom(hash(`fireworks:set:${startedAt}`));
  const shells: Shell[] = [];
  const kinds = newYearKinds.map(([kind]) => [kind, 1] as [ShellKind, number]);
  for (let at = startedAt; at < startedAt + FIREWORKS_SET_MS; at += 450 + random() * 700) {
    const shell = makeShell(random, Math.floor(at), kinds);
    if (shell.at > from && shell.at <= to) shells.push(shell);
  }
  return shells;
}
