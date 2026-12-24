import type { trolley } from '@family-tree/plaza';

/** 3つの言語の文（日本語・英語・ロシア語の順）。 */
type Three = readonly [ja: string, en: string, ru: string];

/** 出典つきの問題。出典は画面には出さず、あとから確かめ直すために持っておく。 */
export interface BankEntry extends trolley.TrolleyQuestion {
  /** 事実を確かめたページ。 */
  source: string;
}

const text = ([ja, en, ru]: Three) => ({ ja, en, ru });

/** 英語版ウィキペディアの項目（事実を確かめた版は 2026年12月）。 */
export const wiki = (title: string) => `https://en.wikipedia.org/wiki/${title}`;

/** 1問。難しさは 1 やさしい・2 ふつう・3 むずかしい。 */
export function ask(
  category: trolley.Category,
  level: trolley.Level,
  id: string,
  question: Three,
  correct: Three,
  wrong: Three,
  fact: Three,
  source: string,
  image?: string,
): BankEntry {
  return {
    id,
    category,
    level,
    text: text(question),
    correct: text(correct),
    wrong: text(wrong),
    fact: text(fact),
    source,
    ...(image ? { image } : {}),
  };
}
