import { normalizePassphrase, passphraseProblem } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import { examplePassphrase, exampleWords } from './example-passphrase';

describe('合言葉の例', () => {
  for (const locale of ['ja', 'en', 'ru'] as const) {
    it(`${locale}: 言葉は64語で重ならず、作った例はいつも合言葉として使える`, () => {
      const words = exampleWords[locale].split(/\s+/);
      expect(words).toHaveLength(64);
      expect(new Set(words.map(normalizePassphrase)).size).toBe(64);
      for (let index = 0; index < 500; index++) {
        const example = examplePassphrase(locale);
        expect(example.split(' ')).toHaveLength(5);
        expect(passphraseProblem(example), example).toBeNull();
      }
    });
  }
});
