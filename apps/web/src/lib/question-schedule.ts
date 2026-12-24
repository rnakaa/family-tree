/**
 * 家族への質問を、いつ出すか（rnakaa/family-tree#63）。
 * 開くたびに出ると落ち着かないので、数日おきに、日も時間もばらばらに出す。
 * 次に出す日はこの端末の中だけに持つ。答えたいときは、人物の編集からいつでも答えられる。
 */
const KEY = 'family-tree.next-question';
const DAY = 24 * 60 * 60 * 1000;

/** 次に出すまでの日数の幅。答えてもらったあとより、閉じられたあとを長くあける。 */
const gaps = {
  first: [1, 3],
  shown: [3, 7],
  dismissed: [6, 12],
} as const;
export type QuestionMoment = keyof typeof gaps;

const between = ([min, max]: readonly [number, number], random: () => number) =>
  min + (max - min) * random();

/** 次に出してよい時刻。 */
export function nextQuestionAt(
  moment: QuestionMoment,
  now: number,
  random: () => number = Math.random,
): number {
  return now + between(gaps[moment], random) * DAY;
}

/** 開いてから出すまでの間（ミリ秒）。開いた直後には出さない。 */
export function questionDelay(random: () => number = Math.random): number {
  return between([20_000, 60_000], random);
}

export function scheduleQuestion(moment: QuestionMoment, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, String(nextQuestionAt(moment, now)));
  } catch {
    // 覚えられないときは、下の questionIsDue が「まだ」と答える。
  }
}

/** いま出してよいか。初めての人には出さず、次の機会だけを決める。 */
export function questionIsDue(now = Date.now()): boolean {
  try {
    const next = Number(localStorage.getItem(KEY));
    if (next > 0) return now >= next;
    scheduleQuestion('first', now);
  } catch {
    // 端末に覚えられない設定では、毎回出てしまわないように出さない。
  }
  return false;
}
