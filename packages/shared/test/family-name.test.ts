import { describe, expect, it } from 'vitest';
import { DEFAULT_FAMILY_NAME, familyNameFor } from '../src/family-name.js';

describe('一族の名前（まだ決めていなければ、その言語の既定の名前）', () => {
  it('既定のままなら、言語ごとの名前にする', () => {
    expect(familyNameFor(DEFAULT_FAMILY_NAME, 'ja')).toBe('わたしたちの家系図');
    expect(familyNameFor(DEFAULT_FAMILY_NAME, 'en')).toBe('Our Family Tree');
    expect(familyNameFor(null, 'ru')).toBe('Наше семейное древо');
    expect(familyNameFor('  ', 'en')).toBe('Our Family Tree');
  });

  it('家族が決めた名前は、どの言語でもそのまま', () => {
    expect(familyNameFor('山田家', 'en')).toBe('山田家');
    expect(familyNameFor(' The Smiths ', 'ja')).toBe('The Smiths');
  });
});
