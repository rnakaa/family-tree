import { trolley } from '@family-tree/plaza';
import type { BankEntry } from './trolley-bank/entry.js';
import { nature } from './trolley-bank/nature.js';
import { people } from './trolley-bank/people.js';
import { pictures } from './trolley-bank/pictures.js';
import { world } from './trolley-bank/world.js';

/**
 * トロッコの2択クイズ（rnakaa/family-tree#9）の問題集。答えとうんちくは、締め切りまで
 * サーバーの中だけに置く（左右は出すたびにくじで決める）。1問ずつ出典を持つ。
 */
export const questionBank: readonly BankEntry[] = [...nature, ...world, ...people, ...pictures];

/** 何問目を、見て答える問題にするか（0から数える）。どの難しさの写真も出番があるようにする。 */
const PICTURE_ROUNDS: readonly number[] = [1, 3, 4, 6, 8];

/**
 * 最近だれに何を出したか。新しい順に思い出せる数だけ持つ（サーバーを立て直すと忘れる）。
 * 部屋を変えても、同じ人には同じ問題が出にくくなる。
 */
export class QuestionMemory {
  private readonly seen = new Map<string, Map<string, number>>();
  private serial = 0;

  /** その問題を最後に見たのはいつか（乗っている人の中でいちばん新しいもの。見ていなければ0）。 */
  lastSeen(riders: readonly string[], questionId: string): number {
    return Math.max(0, ...riders.map((id) => this.seen.get(id)?.get(questionId) ?? 0));
  }

  remember(riders: readonly string[], questionIds: readonly string[]): void {
    for (const questionId of questionIds) {
      this.serial += 1;
      for (const id of riders) {
        const mine = this.seen.get(id) ?? new Map<string, number>();
        mine.set(questionId, this.serial);
        this.seen.set(id, mine);
      }
    }
  }
}

/**
 * 1回ぶんの問題を選ぶ。だんだん難しくし、見て答える問題をまぜ、同じ分野は続けない。
 * 見たことのない問題から選び、全部見ていたら、いちばん前に見たものから出す。
 */
export function pickQuestions(
  count: number,
  random: () => number,
  lastSeen: (questionId: string) => number = () => 0,
): BankEntry[] {
  // くじで並べ替えてから、見ていない順・古い順にそろえる（同じ順位の中では、くじの順のまま）。
  const pool = [...questionBank];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const seen = new Map(pool.map((question) => [question.id, lastSeen(question.id)]));
  pool.sort((a, b) => seen.get(a.id)! - seen.get(b.id)!);

  const picked: BankEntry[] = [];
  for (let round = 0; round < count && pool.length > 0; round++) {
    const level = trolley.ROUND_LEVELS[round] ?? 3;
    const picture = PICTURE_ROUNDS.includes(round);
    const last = picked.at(-1)?.category;
    const used = (category: trolley.Category) =>
      picked.filter((question) => question.category === category).length;
    // きびしい条件から順にゆるめる：難しさは必ず守り、分野・画像の有無はできるだけ。
    const wishes: ((question: BankEntry) => boolean)[] = [
      (q) => !!q.image === picture && used(q.category) === 0,
      (q) => !!q.image === picture && q.category !== last,
      (q) => q.category !== last,
      () => true,
    ];
    const level_ = pool.filter((question) => question.level === level);
    const from = level_.length > 0 ? level_ : pool;
    // 見ていない問題を、条件より先に選ぶ（条件に合う見ていない問題 → 条件に合わない見ていない問題）。
    const fresh = from.filter((question) => seen.get(question.id) === 0);
    const choice =
      [fresh, from]
        .flatMap((list) => wishes.map((wish) => list.find(wish)))
        .find((question) => question !== undefined) ?? pool[0]!;
    picked.push(choice);
    pool.splice(pool.indexOf(choice), 1);
  }
  return picked;
}
