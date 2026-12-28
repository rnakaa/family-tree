/**
 * 試作のための、架空の家族。実在の家族とは関係ない。
 * 人数を決めると、いつも同じ家族ができる。7世代で、再婚・連れ子・養子・いとこ・両家の親・
 * ひとり親・親の分からない人を、必ず含む。
 */
import type { ChildRelation, TreePayload, TreePerson, TreeUnion } from '@family-tree/shared/pure';

type Sex = 'male' | 'female';
/** 日本の名前：漢字・かな・ローマ字・ロシア語。 */
type Name = readonly [string, string, string, string];

const split = (text: string): Name[] =>
  text
    .trim()
    .split('\n')
    .map((line) => line.trim().split(' ') as unknown as Name);

const FAMILIES = split(`桐野 きりの Kirino Кирино
  水瀬 みなせ Minase Минасэ
  榊原 さかきばら Sakakibara Сакакибара
  早乙女 さおとめ Saotome Саотомэ
  霧島 きりしま Kirishima Кирисима
  朝比奈 あさひな Asahina Асахина
  橘 たちばな Tachibana Татибана
  葉山 はやま Hayama Хаяма
  深見 ふかみ Fukami Фуками
  雪村 ゆきむら Yukimura Юкимура
  風間 かざま Kazama Кадзама
  月岡 つきおか Tsukioka Цукиока
  藤代 ふじしろ Fujishiro Фудзисиро
  真鍋 まなべ Manabe Манабэ`);

const MALE = split(`宗一郎 そういちろう Soichiro Соитиро
  正蔵 しょうぞう Shozo Сёдзо
  清 きよし Kiyoshi Киёси
  茂 しげる Shigeru Сигэру
  勇 いさむ Isamu Исаму
  弘 ひろし Hiroshi Хироси
  修 おさむ Osamu Осаму
  誠 まこと Makoto Макото
  隆 たかし Takashi Такаси
  浩二 こうじ Koji Кодзи
  健一 けんいち Kenichi Кэнъити
  直樹 なおき Naoki Наоки
  亮 りょう Ryo Рё
  拓也 たくや Takuya Такуя
  大輔 だいすけ Daisuke Дайсукэ
  翔 しょう Sho Сё
  悠人 ゆうと Yuto Юто
  蓮 れん Ren Рэн
  湊 みなと Minato Минато
  律 りつ Ritsu Рицу`);

const FEMALE = split(`千代 ちよ Chiyo Тиё
  ハル はる Haru Хару
  静 しず Shizu Сидзу
  文 ふみ Fumi Фуми
  和子 かずこ Kazuko Кадзуко
  幸子 さちこ Sachiko Сатико
  節子 せつこ Setsuko Сэцуко
  京子 きょうこ Kyoko Кёко
  恵子 けいこ Keiko Кэйко
  由美 ゆみ Yumi Юми
  真理 まり Mari Мари
  香織 かおり Kaori Каори
  美穂 みほ Miho Михо
  彩 あや Aya Ая
  麻衣 まい Mai Маи
  美咲 みさき Misaki Мисаки
  結衣 ゆい Yui Юи
  葵 あおい Aoi Аой
  凛 りん Rin Рин
  紬 つむぎ Tsumugi Цумуги`);

/** ロシアの名前：キリル文字・ラテン文字・カタカナ。姓は、男性形と女性形。 */
const RU_MALE = split(`Николай Nikolai ニコライ -
  Пётр Pyotr ピョートル -
  Михаил Mikhail ミハイル -
  Андрей Andrei アンドレイ -
  Дмитрий Dmitry ドミトリー -
  Алексей Alexei アレクセイ -
  Илья Ilya イリヤ -
  Лев Lev レフ -`);
const RU_FEMALE = split(`Мария Maria マリヤ -
  Анна Anna アンナ -
  Елена Elena エレーナ -
  Ольга Olga オリガ -
  Татьяна Tatiana タチヤーナ -
  Ирина Irina イリーナ -
  София Sofia ソフィヤ -
  Вера Vera ヴェーラ -`);
const RU_FAMILIES = [
  ['Берёзин', 'Берёзина', 'Berezin', 'Berezina', 'ベリョージン', 'ベリョージナ'],
  ['Озеров', 'Озерова', 'Ozerov', 'Ozerova', 'オゼロフ', 'オゼロワ'],
  ['Лесной', 'Лесная', 'Lesnoy', 'Lesnaya', 'レスノイ', 'レスナヤ'],
] as const;

/** 姓。ja は日本の家、ru はロシアの家。 */
type House = { kind: 'ja' | 'ru'; index: number };

const GENERATIONS = 7;
/** 世代ごとの人数の割合。 */
const SHAPE = [2, 5, 9, 13, 17, 15, 9];
/** いちばん上の世代の生まれた年と、1世代の年数。 */
const FIRST_YEAR = 1862;
const STEP = 26;
const THIS_YEAR = 2026;

function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Member {
  person: TreePerson;
  sex: Sex;
  house: House;
}
interface Couple {
  union: TreeUnion;
  /** 子が継ぐ姓。 */
  house: House;
}

export function demoFamily(count: number): TreePayload {
  return withLocalNames(generate(count));
}

function generate(count: number): TreePayload {
  const random = randomFrom(20 + count);
  const persons: TreePerson[] = [];
  const unions: TreeUnion[] = [];
  const used: Used = { given: new Set(), house: 1, ruHouse: 0 };

  const left = quotas(count);
  // 世代ごとに、次の世代の相手の実家（両親）のための席を取っておく。
  const reserved = left.map((n, g) => (g > 0 && g < GENERATIONS - 2 ? 2 * Math.round(n / 9) : 0));
  const room = (g: number) => left[g]! - reserved[g]!;
  const newHouse = (kind: House['kind'] = 'ja'): House =>
    kind === 'ru'
      ? { kind, index: used.ruHouse++ % RU_FAMILIES.length }
      : { kind, index: 1 + (used.house++ % (FAMILIES.length - 1)) };

  const add = (generation: number, sex: Sex, house: House, unknownYear = false): Member => {
    left[generation]!--;
    const birthYear = FIRST_YEAR + generation * STEP + Math.floor(random() * 7) - 3;
    const age = 62 + Math.floor(random() * 34);
    const isLiving = birthYear + age >= THIS_YEAR;
    const base = {
      id: `d${String(persons.length).padStart(4, '0')}`,
      gender: sex,
      birthYear: unknownYear ? null : birthYear,
      deathYear: isLiving || unknownYear ? null : birthYear + age,
      isLiving: isLiving && !unknownYear,
      birthSort: unknownYear ? null : birthYear * 10000 + 101 + persons.length,
      avatarUrl: null,
    };
    const person = { ...base, ...nameFor(sex, house, generation, used) } as TreePerson;
    persons.push(person);
    return { person, sex, house };
  };
  const marry = (a: Member, b: Member | null, init: Partial<TreeUnion> = {}): Couple => {
    const union: TreeUnion = {
      id: `u${String(unions.length).padStart(4, '0')}`,
      partnerAId: a.person.id,
      partnerBId: b?.person.id ?? null,
      type: 'marriage',
      endReason: null,
      startSort: null,
      children: [],
      ...init,
    };
    unions.push(union);
    // 日本の夫婦は、夫の姓にそろえる。
    const house = a.sex === 'male' || !b ? a.house : b.house;
    for (const member of [a, b])
      if (member && member.sex === 'female' && house.kind === member.house.kind)
        Object.assign(member.person, familyFor(house, 'female'));
    return { union, house };
  };
  const bear = (couple: Couple, child: Member, relation: ChildRelation = 'biological') =>
    couple.union.children.push({
      personId: child.person.id,
      relation,
      position: couple.union.children.length,
    });

  const founder = add(0, 'male', { kind: 'ja', index: 0 });
  let couples = [marry(founder, add(0, 'female', newHouse()))];
  let self: string | null = null;
  let divorces = 0;

  for (let g = 1; g < GENERATIONS; g++) {
    const last = g === GENERATIONS - 1;
    const next: Couple[] = [];
    // その世代の人数のうち、およそ6割が一族に生まれた人、残りが結ばれた相手。
    const born = last ? count - persons.length : Math.max(2, Math.round(room(g) * 0.56));
    const children: Member[] = [];
    // 子は、夫婦に1〜4人ずつ。子のない夫婦も残る。
    const parents = couples.filter((_, i) => couples.length < 4 || i % 6 !== 4);
    const wants = parents.map(() => 0);
    for (let i = 0; i < born; i++) {
      const open = wants.map((n, k) => ({ k, n })).filter(({ n }) => n < 4);
      const pool = open.length > 0 ? open : wants.map((n, k) => ({ k, n }));
      const least = Math.min(...pool.map(({ n }) => n));
      const near = pool.filter(({ n }) => n <= least + (random() < 0.35 ? 1 : 0));
      wants[near[Math.floor(random() * near.length)]!.k]!++;
    }
    parents.forEach((couple, k) => {
      for (let i = 0; i < wants[k]!; i++) {
        const child = add(g, (k + i) % 2 === 0 ? 'male' : 'female', couple.house);
        // 養子が、ときどきいる。
        bear(couple, child, g > 1 && children.length % 17 === 7 ? 'adopted' : 'biological');
        children.push(child);
      }
    });
    if (last) break;

    children.forEach((child, i) => {
      const other: Sex = child.sex === 'male' ? 'female' : 'male';
      if (room(g) <= 0) return;
      const pattern = (i + g) % 7;
      if (pattern === 5 && g > 1 && room(g) >= 2) {
        // 再婚：前の相手との子と、いまの相手との子。
        const former = marry(child, add(g, other, newHouse()), { endReason: 'divorce' });
        const now = marry(child, add(g, other, newHouse()));
        // 離婚した夫婦には、子のいる夫婦も、いない夫婦もいる。
        if (divorces++ % 2 === 0) next.push(former);
        next.push(now);
        return;
      }
      if (pattern === 6 && g > 1 && g < GENERATIONS - 2 && room(g + 1) > 3) {
        // 連れ子：相手が、前からの子を連れてきた。
        const partner = add(g, other, newHouse());
        const before = marry(partner, null);
        const step = add(g + 1, random() < 0.5 ? 'male' : 'female', partner.house);
        bear(before, step);
        const couple = marry(child, partner);
        bear(couple, step, 'step');
        next.push(couple);
        return;
      }
      if (pattern === 3 && g > 2) return; // 結婚していない人。
      const partner = add(g, other, newHouse(i % 6 === 2 ? 'ru' : 'ja'), i % 9 === 8);
      // 相手の実家ともつながる夫婦。
      if (reserved[g - 1]! > 0 && i % 2 === 0) {
        reserved[g - 1]! -= 2;
        const father = add(g - 1, 'male', partner.house);
        const mother = add(g - 1, 'female', newHouse(partner.house.kind));
        bear(marry(father, mother), partner);
      }
      // 籍を入れていない2人も、ときどきいる。
      next.push(marry(child, partner, unions.length % 7 === 3 ? { type: 'partnership' } : {}));
    });
    couples = next;
    if (g === GENERATIONS - 2)
      self = chooseSelf(
        children.map((child) => child.person.id),
        unions,
      );
  }

  return {
    selfPersonId: self ?? founder.person.id,
    rootPersonId: founder.person.id,
    persons,
    unions,
    generatedAt: '2026-12-28T00:00:00.000Z',
  };
}

/** 世代ごとの人数。合わせると count になる。 */
function quotas(count: number): number[] {
  const whole = SHAPE.reduce((sum, n) => sum + n, 0);
  // 人数が増えても、いちばん上は1組の夫婦のまま。
  const rows = SHAPE.map((n, g) => (g === 0 ? 2 : Math.max(2, Math.round((n * count) / whole))));
  rows[4]! += count - rows.reduce((sum, n) => sum + n, 0);
  return rows;
}

/** 「自分」は、下から2つ目の世代で、いちばん多くの先祖が分かっている人。 */
function chooseSelf(ids: string[], unions: TreeUnion[]): string | null {
  const ancestors = (id: string): number =>
    unions
      .filter((u) => u.children.some((c) => c.personId === id && c.relation === 'biological'))
      .flatMap((u) => [u.partnerAId, u.partnerBId])
      .reduce((sum, parent) => (parent ? sum + 1 + ancestors(parent) : sum), 0);
  let best: { id: string; count: number } | null = null;
  for (const id of ids) {
    const n = ancestors(id);
    if (!best || n > best.count) best = { id, count: n };
  }
  return best?.id ?? null;
}

function familyFor(house: House, sex: Sex): Partial<TreePerson> {
  if (house.kind === 'ru') {
    const names = RU_FAMILIES[house.index]!;
    const at = sex === 'female' ? 1 : 0;
    return { family: names[at], familyRomaji: names[2 + at], familyKana: names[4 + at] };
  }
  const [kanji, kana, romaji] = FAMILIES[house.index]!;
  return { family: kanji, familyKana: kana, familyRomaji: romaji };
}

interface Used {
  /** もう使った名前。ひととおり使ったら、また初めから。 */
  given: Set<string>;
  house: number;
  ruHouse: number;
}

function nameFor(sex: Sex, house: House, generation: number, used: Used): Partial<TreePerson> {
  const russian = house.kind === 'ru';
  const list = russian ? (sex === 'male' ? RU_MALE : RU_FEMALE) : sex === 'male' ? MALE : FEMALE;
  // 名前の並びは古い順なので、世代に合ったあたりの、まだ使っていない名前を選ぶ。
  const age = (generation / (GENERATIONS - 1)) * (list.length - 1);
  if (list.every(([name]) => used.given.has(name)))
    for (const [name] of list) used.given.delete(name);
  const free = list.filter(([name]) => !used.given.has(name));
  const far = (name: Name) => Math.abs(list.indexOf(name) - age);
  const name = free.reduce((best, each) => (far(each) < far(best) ? each : best));
  used.given.add(name[0]);
  const [given, second, third] = name;
  return {
    given,
    givenKana: russian ? third : second,
    givenRomaji: russian ? second : third,
    ...familyFor(house, sex),
  };
}

/** 画面の言語に合わせた表記を足す（日本語ではロシアの名前をカタカナで、ロシア語ではキリル文字で）。 */
function withLocalNames(payload: TreePayload): TreePayload {
  const cyrillic = new Map<string, string>();
  for (const [kanji, , , ru] of [...FAMILIES, ...MALE, ...FEMALE]) cyrillic.set(kanji, ru);
  return {
    ...payload,
    persons: payload.persons.map((person) => {
      const russian = /[а-яё]/i.test(person.given ?? '');
      if (russian)
        return {
          ...person,
          family: person.familyKana,
          given: person.givenKana,
          variants: [
            { script: 'ru', family: person.family ?? '', given: person.given ?? '' },
            { script: 'en', family: person.familyRomaji ?? '', given: person.givenRomaji ?? '' },
          ],
        };
      return {
        ...person,
        variants: [
          {
            script: 'ru',
            family: cyrillic.get(person.family ?? '') ?? '',
            given: cyrillic.get(person.given ?? '') ?? '',
          },
        ],
      };
    }),
  };
}
