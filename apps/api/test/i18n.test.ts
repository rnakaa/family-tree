import { locales } from '@family-tree/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, badRequest, notFound } from '../src/errors.js';
import { errorText } from '../src/i18n/errors.js';
import { ruYears, unnamedText } from '../src/i18n/text.js';
import { type Anniversary, anniversaryLine } from '../src/services/anniversaries.js';
import { namesFrom } from '../src/services/geocode.js';
import { localizePlace, placeName } from '../src/services/places.js';

const japanese = /[぀-ヿ一-鿿]/;

describe('エラーの文は画面の言語で返す（#16）', () => {
  it('どのエラーにも3つの言語の文があり、英語とロシア語に日本語が混ざっていない', () => {
    for (const [key, text] of Object.entries({ ...errorText, unnamed: unnamedText })) {
      for (const locale of locales) {
        expect(text[locale], `${key}.${locale}`).toBeTruthy();
      }
      expect(text.en, `${key}.en`).not.toMatch(japanese);
      expect(text.ru, `${key}.ru`).not.toMatch(japanese);
    }
  });

  it('返すときに言語を選ぶ（ログ用の message は日本語のまま）', () => {
    const error = notFound(errorText.personNotFound);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('その人物は見つかりません');
    expect(error.toResponse('en').error.message).toBe('That person was not found.');
    expect(error.toResponse('ru').error.message).toBe('Этот человек не найден.');
    expect(error.toResponse().error.message).toBe('その人物は見つかりません');
    expect(badRequest(errorText.samePerson).toResponse('en').error.code).toBe('bad_request');
  });
});

describe('記念日のお知らせメールの1行', () => {
  const names = {
    family: '山田',
    given: '花子',
    familyRomaji: 'Yamada',
    givenRomaji: 'Hanako',
    variants: [],
  };
  const birthday: Anniversary = {
    personId: 'p',
    kind: 'birthday',
    names,
    years: 80,
    buddhistMemorial: null,
  };
  const memorial: Anniversary = {
    personId: 'p',
    kind: 'memorial',
    names,
    years: 2,
    buddhistMemorial: 3,
  };

  it('受け取る人の言語で書く', () => {
    expect(anniversaryLine(birthday, 'ja')).toBe('・山田 花子 さんの誕生日（80歳）');
    expect(anniversaryLine(birthday, 'en')).toBe("• Hanako Yamada's birthday (turns 80)");
    expect(anniversaryLine(birthday, 'ru')).toMatch(/^• День рождения: .+ \(80 лет\)$/);
    expect(anniversaryLine(memorial, 'ja')).toBe('・山田 花子 さんの命日（3回忌）');
    expect(anniversaryLine(memorial, 'en')).toBe('• Remembering Hanako Yamada (2 years ago)');
    expect(anniversaryLine(memorial, 'ru')).toMatch(/\(2 года назад\)$/);
  });

  it('生まれた年が分からなければ、年齢を書かない', () => {
    expect(anniversaryLine({ ...birthday, years: null }, 'ja')).toBe('・山田 花子 さんの誕生日');
    expect(anniversaryLine({ ...birthday, years: null }, 'en')).toBe("• Hanako Yamada's birthday");
  });

  it('名前がなければ、その言語の「名前未設定」', () => {
    const noName = { ...birthday, names: { variants: [] }, years: null };
    expect(anniversaryLine(noName, 'en')).toBe("• (No name yet)'s birthday");
  });
});

describe('ロシア語の「年」の形', () => {
  it.each([
    [1, 'год'],
    [2, 'года'],
    [4, 'года'],
    [5, 'лет'],
    [11, 'лет'],
    [12, 'лет'],
    [21, 'год'],
    [22, 'года'],
    [80, 'лет'],
    [101, 'год'],
    [111, 'лет'],
  ])('%i → %s', (count, form) => {
    expect(ruYears(count)).toBe(form);
  });
});

describe('地名（言語ごとの名前）', () => {
  it('画面の言語の名前があればそれ、なければ登録したときの名前', () => {
    const place = { name: '世田谷区', names: { ja: '世田谷区', en: 'Setagaya' } };
    expect(placeName(place, 'en')).toBe('Setagaya');
    expect(placeName(place, 'ru')).toBe('世田谷区');
    expect(placeName({ name: '世田谷区', names: null }, 'en')).toBe('世田谷区');
    expect(localizePlace({ id: 'x', ...place }, 'en')).toEqual({
      id: 'x',
      ...place,
      name: 'Setagaya',
    });
  });

  it('OpenStreetMap の name:xx を拾い、検索した言語の名前は足りなければ補う', () => {
    const details = {
      name: '世田谷区',
      'name:en': 'Setagaya',
      'name:ru': 'Сэтагая',
      'name:fr': 'x',
    };
    expect(namesFrom(details, { locale: 'ja', name: '世田谷区' })).toEqual({
      ja: '世田谷区',
      en: 'Setagaya',
      ru: 'Сэтагая',
    });
    expect(namesFrom(undefined, { locale: 'en', name: 'Setagaya' })).toEqual({ en: 'Setagaya' });
  });
});
