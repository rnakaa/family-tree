/**
 * 頭の上の吹き出し（rnakaa/family-tree#4）。会話の履歴は残さず、いまの一言だけを持つ。
 */
export const BUBBLE_MAX = 40;

/** 吹き出しを続けて変えられる間隔。 */
export const BUBBLE_COOLDOWN_MS = 600;

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('ja', { granularity: 'grapheme' })
    : null;

/** 表示を乱す文字（改行・制御文字・文字の向きを変える記号）。吹き出しとペットの名前で使う。 */
export const UNSAFE_TEXT = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

/** 見た目の1文字ずつ（絵文字の組み合わせを途中で切らない）。 */
export function graphemes(text: string): string[] {
  if (!segmenter) return Array.from(text);
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

/**
 * 吹き出しに出せる形に整える。改行・制御文字・文字の向きを変える記号は取り除き、
 * 空白はまとめ、40字で切る。何も残らなければ null（吹き出しを消す）。
 */
export function sanitizeBubble(input: string): string | null {
  const cleaned = input.replace(UNSAFE_TEXT, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return graphemes(cleaned).slice(0, BUBBLE_MAX).join('').trim() || null;
}
