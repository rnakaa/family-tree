import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  nextQuestionAt,
  questionDelay,
  questionIsDue,
  scheduleQuestion,
} from './question-schedule';

const DAY = 24 * 60 * 60 * 1000;

describe('質問を出す間隔', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
  });

  it('初めて開いたときは出さず、1〜3日あける', () => {
    expect(questionIsDue(1000)).toBe(false);
    expect(questionIsDue(1000 + DAY * 0.9)).toBe(false);
    expect(questionIsDue(1000 + DAY * 3)).toBe(true);
  });

  it('一度出したら、少なくとも3日は出さない', () => {
    scheduleQuestion('shown', 1000);
    expect(questionIsDue(1000 + DAY * 2.9)).toBe(false);
    expect(questionIsDue(1000 + DAY * 7)).toBe(true);
  });

  it('日数は毎回ばらつき、閉じられたあとは長くあける', () => {
    expect(nextQuestionAt('shown', 0, () => 0)).toBe(DAY * 3);
    expect(nextQuestionAt('shown', 0, () => 1)).toBe(DAY * 7);
    expect(nextQuestionAt('dismissed', 0, () => 0)).toBe(DAY * 6);
  });

  it('開いた直後には出さない', () => {
    expect(questionDelay(() => 0)).toBeGreaterThanOrEqual(20_000);
  });

  it('端末に覚えられないときは出さない', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(questionIsDue(DAY * 100)).toBe(false);
  });
});
