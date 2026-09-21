import { describe, expect, it } from 'vitest';
import { detectContactKind } from '../src/enums-core.js';
import { displayName, normalizeForSearch, personNamesSchema, searchKeys } from '../src/name.js';

const base = personNamesSchema.parse({
  family: '山田',
  given: '太郎',
  familyKana: 'やまだ',
  givenKana: 'たろう',
  familyRomaji: 'Yamada',
  givenRomaji: 'Taro',
  formerFamilyNames: ['佐藤'],
  calledBy: 'キヨおじいちゃん',
});

describe('氏名の表示', () => {
  it('日本語は姓→名、英語は名→姓で並べる', () => {
    expect(displayName(base, { locale: 'ja' })).toBe('山田 太郎');
    expect(displayName(base, { locale: 'en' })).toBe('Taro Yamada');
  });

  it('言語別の表記があればそれを優先する', () => {
    const withVariant = personNamesSchema.parse({
      ...base,
      variants: [{ script: 'en', family: 'Yamada', given: 'Thomas' }],
    });
    expect(displayName(withVariant, { locale: 'en' })).toBe('Thomas Yamada');
  });

  it('名前が部分的にしかなくても落ちない', () => {
    expect(displayName({ given: '花子' }, { locale: 'ja' })).toBe('花子');
    expect(displayName({ familyKana: 'やまだ' }, { locale: 'ja' })).toBe('やまだ');
    expect(displayName({}, { locale: 'ja' })).toBe('');
  });
});

describe('検索キー', () => {
  it('カタカナ・全角・記号の違いを吸収する', () => {
    expect(normalizeForSearch('ヤマダ　タロウ')).toBe('やまだたろう');
    expect(normalizeForSearch('Ｙａｍａｄａ')).toBe('yamada');
  });

  it('ひらがな・ローマ字・旧姓・呼ばれ方でヒットする', () => {
    const keys = searchKeys(base);
    expect(keys).toContain('やまだたろう');
    expect(keys).toContain('yamadataro');
    expect(keys).toContain('佐藤');
    expect(keys).toContain('きよおじいちゃん');
  });
});

describe('SNSの自動判定', () => {
  it('URLからサービスを当てる', () => {
    expect(detectContactKind('https://www.instagram.com/someone')).toBe('instagram');
    expect(detectContactKind('x.com/someone')).toBe('x');
    expect(detectContactKind('https://twitter.com/someone')).toBe('x');
    expect(detectContactKind('https://example.com')).toBe('website');
    expect(detectContactKind('これはURLではない')).toBe('website');
  });
});
