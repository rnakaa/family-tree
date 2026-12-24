import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { trolley } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { pickQuestions, QuestionMemory, questionBank } from '../src/realtime/trolley-questions';

const quizDir = new URL('../../web/public/quiz/', import.meta.url);
const locales = ['ja', 'en', 'ru'] as const;
const pictured = questionBank.filter((question) => question.image);

/** 決まった順のくじ。 */
function dice(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

describe('トロッコの問題集', () => {
  it('150問以上あり、絵を見て答える問題が50問以上ある', () => {
    expect(questionBank.length).toBeGreaterThanOrEqual(150);
    expect(pictured.length).toBeGreaterThanOrEqual(50);
    expect(new Set(questionBank.map((question) => question.id)).size).toBe(questionBank.length);
  });

  it('どの分野・どの難しさにも、続けて遊べるだけの問題がある', () => {
    for (const category of trolley.categories) {
      const count = questionBank.filter((question) => question.category === category).length;
      expect(count, category).toBeGreaterThanOrEqual(8);
    }
    for (const level of [1, 2, 3] as const) {
      const here = questionBank.filter((question) => question.level === level);
      expect(here.length, `難しさ${level}`).toBeGreaterThanOrEqual(40);
      expect(here.filter((question) => question.image).length).toBeGreaterThanOrEqual(10);
    }
  });

  it('問題・2つの答え・うんちくが、3つの言語でそろっている', () => {
    for (const question of questionBank) {
      for (const locale of locales) {
        const where = `${question.id} (${locale})`;
        for (const part of [question.text, question.correct, question.wrong, question.fact]) {
          expect(part[locale].trim(), where).toBe(part[locale]);
          expect(part[locale].length, where).toBeGreaterThan(0);
        }
        expect(question.correct[locale], where).not.toBe(question.wrong[locale]);
        // 札とカードに収まる長さ。
        expect(question.text[locale].length, where).toBeLessThanOrEqual(85);
        expect(question.correct[locale].length, where).toBeLessThanOrEqual(42);
        expect(question.wrong[locale].length, where).toBeLessThanOrEqual(42);
        expect(question.fact[locale].length, where).toBeLessThanOrEqual(170);
      }
      // 文字の取りちがえ（日本語の欄に英語、ロシア語の欄に日本語など）。
      expect(question.text.ja, question.id).toMatch(/[ぁ-んァ-ヶ一-龠]/);
      expect(question.fact.ja, question.id).toMatch(/[ぁ-ん]/);
      expect(question.text.en + question.fact.en, question.id).not.toMatch(
        /[ぁ-んァ-ヶ一-龠а-яё]/i,
      );
      expect(question.text.ru, question.id).toMatch(/[а-яё]/i);
      expect(question.text.ru + question.fact.ru, question.id).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
    }
  });

  it('同じ問題文が2つない', () => {
    // 絵だけがちがう短い問いは、絵とあわせて見分ける。
    for (const locale of locales) {
      const texts = questionBank.map((question) => question.text[locale]);
      expect(new Set(texts).size, locale).toBe(texts.length);
    }
  });

  it('1問ずつ、出典の URL を持つ', () => {
    for (const question of questionBank) {
      expect(question.source, question.id).toMatch(/^https:\/\/[a-z0-9.-]+\/\S+$/i);
    }
  });

  it('正解のほうがいつも長い（短い）といった、中身を読まずに当たるくせがない', () => {
    for (const locale of locales) {
      const longer = questionBank.filter((q) => q.correct[locale].length > q.wrong[locale].length);
      const shorter = questionBank.filter((q) => q.correct[locale].length < q.wrong[locale].length);
      expect(longer.length / questionBank.length, locale).toBeLessThan(0.62);
      expect(shorter.length / questionBank.length, locale).toBeLessThan(0.62);
    }
  });
});

describe('絵を見て答える問題', () => {
  const files = readdirSync(quizDir);

  it('絵のファイルがあり、使っていないファイルは置いていない', () => {
    expect(new Set(files)).toEqual(new Set(pictured.map((question) => `${question.image}.webp`)));
    expect(new Set(pictured.map((question) => question.image)).size).toBe(pictured.length);
  });

  it('ファイル名から答えが分からず、軽い', () => {
    for (const question of pictured) {
      expect(question.image, question.id).toMatch(/^[0-9a-f]{8}$/);
      const data = readFileSync(new URL(`${question.image}.webp`, quizDir));
      expect(data.subarray(8, 12).toString(), question.id).toBe('WEBP');
      expect(data.length, question.id).toBeLessThan(160_000);
    }
  });

  it('どの絵も docs/CREDITS.md に出典がある', () => {
    const path = new URL('../../../docs/CREDITS.md', import.meta.url);
    expect(existsSync(path)).toBe(true);
    const credits = readFileSync(path, 'utf8');
    for (const file of files) expect(credits, file).toContain(file);
  });
});

describe('問題の選び方', () => {
  it('だんだん難しくなり、同じ問題も同じ分野の続きもなく、絵の問題がまざる', () => {
    const random = dice(1);
    for (let i = 0; i < 50; i++) {
      const picked = pickQuestions(trolley.ROUNDS, random);
      expect(picked.map((question) => question.level)).toEqual(trolley.ROUND_LEVELS);
      expect(new Set(picked.map((question) => question.id)).size).toBe(trolley.ROUNDS);
      expect(picked.filter((question) => question.image).length).toBeGreaterThanOrEqual(3);
      for (let j = 1; j < picked.length; j++) {
        expect(picked[j]!.category).not.toBe(picked[j - 1]!.category);
      }
    }
  });

  it('同じ人が続けて遊んでも、12回は同じ問題に当たらない', () => {
    const memory = new QuestionMemory();
    const random = dice(7);
    const seen = new Set<string>();
    for (let ride = 0; ride < 12; ride++) {
      const picked = pickQuestions(trolley.ROUNDS, random, (id) => memory.lastSeen(['a', 'b'], id));
      for (const question of picked) {
        expect(seen.has(question.id), `${ride + 1}回目 ${question.id}`).toBe(false);
        seen.add(question.id);
      }
      memory.remember(
        ['a'],
        picked.map((question) => question.id),
      );
    }
    // 全部見たあとは、いちばん前に見たものから出る。
    for (let ride = 0; ride < 20; ride++) {
      const picked = pickQuestions(trolley.ROUNDS, random, (id) => memory.lastSeen(['a'], id));
      expect(picked).toHaveLength(trolley.ROUNDS);
      memory.remember(
        ['a'],
        picked.map((question) => question.id),
      );
    }
  });

  it('正解が左右のどちらかに片寄らない', () => {
    const random = dice(3);
    let left = 0;
    const rides = 100;
    for (let ride = 0; ride < rides; ride++) {
      let now = 0;
      const questions = pickQuestions(trolley.ROUNDS, random);
      const run = new trolley.TrolleyRun({ players: ['a'], questions, now: () => now, random });
      now += trolley.INTRO_MS;
      run.tick();
      while (run.view().status === 'playing') {
        const state = run.view();
        if (state.phase === 'question') {
          const { correct } = questions[state.round]!;
          const side = state.question!.left.ja === correct.ja ? 'left' : 'right';
          if (side === 'left') left += 1;
          run.move('a', side === 'left' ? -1 : 1, 0);
        }
        now = state.phaseEndsAt;
        run.tick();
      }
      expect(run.view().result).toBe('goal');
    }
    const share = left / (rides * trolley.ROUNDS);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });
});
