/**
 * 家族の合言葉（/join）。オーナーが決めて家族に送り、初めて登録するときに入れてもらう。
 * 打ち方の違いで弾かないように、比べる前に形をそろえる。
 */

/** 見えない文字（ゼロ幅の空白など）。コピーしたときに混ざることがある。 */
const invisible = /[\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff\u00ad]/g;

/**
 * 全角と半角・大文字と小文字・空白の有無・ロシア語の ё と е の違いをそろえる。
 * 日本語では言葉の間を空けない人もいるので、空白は比べない。
 */
export function normalizePassphrase(text: string): string {
  return text
    .normalize('NFKC')
    .replace(invisible, '')
    .replace(/\s+/gu, '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .normalize('NFC');
}

/** 言葉で区切ってあるときの、いちばん短い長さ（4語以上）。 */
export const PASSPHRASE_MIN_WORDS = 4;
export const PASSPHRASE_MIN_WITH_WORDS = 12;
/** 区切りがないときの、いちばん短い長さ。漢字やかなは1文字が重いので、短くてもよい。 */
export const PASSPHRASE_MIN_CHARS = 16;
export const PASSPHRASE_MIN_KANA = 12;
export const PASSPHRASE_MAX = 200;

export type PassphraseProblem = 'short' | 'simple';

/** 合言葉として弱すぎないか。よければ null。 */
export function passphraseProblem(text: string): PassphraseProblem | null {
  const chars = [...normalizePassphrase(text)];
  const words = text
    .normalize('NFKC')
    .replace(invisible, '')
    .trim()
    .split(/\s+/u)
    .map((word) => word.toLowerCase());
  const kana = chars.filter((char) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(char),
  ).length;
  const needed =
    words.length >= PASSPHRASE_MIN_WORDS
      ? PASSPHRASE_MIN_WITH_WORDS
      : kana > chars.length / 2
        ? PASSPHRASE_MIN_KANA
        : PASSPHRASE_MIN_CHARS;
  if (chars.length < needed) return 'short';
  // 同じ文字や言葉のくり返し・数字だけ・並び順（abcd…、1234…）は、長くてもすぐ当たる。
  if (new Set(chars).size < 8) return 'simple';
  if (chars.every((char) => /\p{N}/u.test(char))) return 'simple';
  if (words.length >= PASSPHRASE_MIN_WORDS && new Set(words).size < PASSPHRASE_MIN_WORDS) {
    return 'simple';
  }
  const steps = chars.slice(1).filter((char, index) => {
    const step = char.codePointAt(0)! - chars[index]!.codePointAt(0)!;
    return Math.abs(step) <= 1;
  }).length;
  if (steps > chars.length / 2) return 'simple';
  return null;
}
