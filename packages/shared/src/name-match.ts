import { normalizeForSearch, type PersonNames } from './name-core.js';

/**
 * 「この方ではありませんか？」のための、名前の近さ。zodに依存しない。
 * 家族は日本語とロシア語で名前を書くので、かな・キリル文字・ローマ字を同じ音にそろえて比べる
 * （ナタリヤ・Наталья・Natalia を、同じ名前とみなす）。漢字は、そのまま比べる。
 */

type Names = Partial<PersonNames>;

const kanaRows: Record<string, string> = {
  a: 'あいうえお',
  k: 'かきくけこ',
  s: 'さしすせそ',
  t: 'たちつてと',
  n: 'なにぬねの',
  h: 'はひふへほ',
  m: 'まみむめも',
  r: 'らりるれろ',
  g: 'がぎぐげご',
  z: 'ざじずぜぞ',
  d: 'だぢづでど',
  b: 'ばびぶべぼ',
  p: 'ぱぴぷぺぽ',
};
const kana = new Map<string, string>([
  ...Object.entries(kanaRows).flatMap(([consonant, row]) =>
    [...row].map(
      (letter, index) =>
        [letter, (consonant === 'a' ? '' : consonant) + 'aiueo'[index]] as [string, string],
    ),
  ),
  ['や', 'ya'],
  ['ゆ', 'yu'],
  ['よ', 'yo'],
  ['わ', 'wa'],
  ['を', 'o'],
  ['ん', 'n'],
  ['ゔ', 'bu'],
]);
const small: Record<string, string> = {
  ゃ: 'ya',
  ゅ: 'yu',
  ょ: 'yo',
  ぁ: 'a',
  ぃ: 'i',
  ぅ: 'u',
  ぇ: 'e',
  ぉ: 'o',
};
const cyrillic: Record<string, string> = Object.fromEntries(
  'а:a б:b в:v г:g д:d е:e ё:yo ж:zh з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:h ц:ts ч:ch ш:sh щ:sh ъ: ы:y ь: э:e ю:yu я:ya'
    .split(' ')
    .map((pair) => pair.split(':') as [string, string]),
);

/** 音にそろえる。つづりの癖（l と r、v と b と w、長音、重ねた文字）の違いも、ならす。 */
export function soundOf(value: string | null | undefined): string {
  let out = '';
  for (const letter of normalizeForSearch(value)) {
    const glide = small[letter];
    // 小さい字は、前の母音と置きかえる（きょ → kyo、ヴァ → ba）。
    if (glide) out = out.replace(/[iueo]$/, '') + glide;
    else if (letter !== 'っ' && letter !== 'ー')
      out += kana.get(letter) ?? cyrillic[letter] ?? letter;
  }
  return out
    .replace(/sh|sch/g, 's')
    .replace(/ch|ts/g, 't')
    .replace(/zh|j/g, 'z')
    .replace(/l/g, 'r')
    .replace(/[vw]/g, 'b')
    .replace(/f/g, 'h')
    .replace(/y/g, 'i')
    .replace(/ou/g, 'o')
    .replace(/([a-z])\1+/g, '$1');
}

/** 1文字の足し引き・置きかえを1として、何文字ちがうか。 */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length]!;
}

/** 同じ名前とみてよいか。長い名前だけ、少しのつづり違いを許す（短い名前は、1文字で別人になる）。 */
function alike(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const longer = Math.max(a.length, b.length);
  return longer >= 5 && distance(a, b) <= (longer >= 9 ? 2 : 1);
}

function soundsOf(names: Names) {
  const list = (values: (string | null | undefined)[]) => [
    ...new Set(values.map(soundOf).filter(Boolean)),
  ];
  const variants = names.variants ?? [];
  return {
    families: list([
      names.family,
      names.familyKana,
      names.familyRomaji,
      ...variants.map((variant) => variant.family),
    ]),
    givens: list([
      names.given,
      names.givenKana,
      names.givenRomaji,
      ...variants.map((variant) => variant.given),
    ]),
  };
}

/**
 * 打った名前と、登録済みの人の名前の近さ。0 は別人。
 * 3：姓も名も同じ ／ 2：名が同じで、片方に姓がない ／ 1：名だけが同じ（結婚で姓が変わった人もいる）
 */
export function nameCloseness(input: { family?: string; given?: string }, person: Names): number {
  const family = soundOf(input.family);
  const given = soundOf(input.given);
  const { families, givens } = soundsOf(person);
  const some = (list: string[], value: string) => list.some((item) => alike(item, value));
  if (family && given) {
    if (some(families, family) && some(givens, given)) return 3;
    // 姓と名を、逆の欄に入れた人。
    if (some(families, given) && some(givens, family)) return 3;
    if (some(givens, given)) return families.length === 0 ? 2 : 1;
    return 0;
  }
  // 1つの言葉だけのとき。姓だけが同じ人は、家族のほとんどなので数えない。
  const only = given || family;
  if (!only) return 0;
  const whole = families.flatMap((a) => givens.flatMap((b) => [soundOf(a + b), soundOf(b + a)]));
  if (some(whole, only)) return 3;
  return some(givens, only) ? 2 : 0;
}

/** よく似た名前の人を、近い順に。 */
export function similarPeople<T extends Names>(
  input: { family?: string; given?: string },
  people: T[],
  limit = 5,
): T[] {
  return people
    .map((person) => ({ person, score: nameCloseness(input, person) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ person }) => person);
}

/** 名前の一部で探す。文字の種類が違っても、音が合えば見つかる。 */
export function matchesName(query: string, person: Names): boolean {
  const needle = normalizeForSearch(query);
  if (!needle) return true;
  const values = [
    person.family,
    person.given,
    person.familyKana,
    person.givenKana,
    person.familyRomaji,
    person.givenRomaji,
    person.calledBy,
    `${person.family ?? ''}${person.given ?? ''}`,
    `${person.familyKana ?? ''}${person.givenKana ?? ''}`,
    `${person.givenRomaji ?? ''}${person.familyRomaji ?? ''}`,
    `${person.familyRomaji ?? ''}${person.givenRomaji ?? ''}`,
    ...(person.variants ?? []).flatMap(({ family = '', given = '' }) => [
      family + given,
      given + family,
    ]),
  ];
  const sound = soundOf(query);
  return values.some(
    (value) =>
      normalizeForSearch(value).includes(needle) ||
      (sound.length >= 3 && soundOf(value).includes(sound)),
  );
}

/**
 * アカウントの名前を、姓と名に分ける（あとで直せる、はじめの値）。
 * 漢字やかなの名前は姓が先、ほかの文字の名前は姓があと。分けられなければ、名に入れる。
 */
export function splitName(name: string | null | undefined): { family: string; given: string } {
  const parts = (name ?? '')
    .trim()
    .split(/[\s　]+/)
    .filter(Boolean);
  if (parts.length < 2) return { family: '', given: parts[0] ?? '' };
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(name!))
    return { family: parts[0]!, given: parts.slice(1).join(' ') };
  return { family: parts.at(-1)!, given: parts.slice(0, -1).join(' ') };
}
