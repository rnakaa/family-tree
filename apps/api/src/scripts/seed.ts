import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { type AmbiguousDate, dateSortKey, searchKeys } from '@family-tree/shared';
import sharp from 'sharp';
import { uuidv7 } from 'uuidv7';
import { closeDb, getDb, schema } from '../db/index.js';
import { env, isProduction } from '../env.js';
import { logger } from '../logger.js';
import { storageKeyFor } from '../services/storage.js';

/**
 * デモ用の架空の家系図（約200人）を作る（要件 11章 `make seed`）。
 * 配置アルゴリズムの確認用に、双子・再婚・養子・片親・子だくさんを混ぜてある。
 */

const surnames = ['山田', '佐藤', '高橋', '田中', '渡辺', '伊藤', '中村', '小林', '加藤', '吉田'];
const surnameKana = [
  'やまだ',
  'さとう',
  'たかはし',
  'たなか',
  'わたなべ',
  'いとう',
  'なかむら',
  'こばやし',
  'かとう',
  'よしだ',
];
const surnameRomaji = [
  'Yamada',
  'Sato',
  'Takahashi',
  'Tanaka',
  'Watanabe',
  'Ito',
  'Nakamura',
  'Kobayashi',
  'Kato',
  'Yoshida',
];
const maleNames = [
  '太郎',
  '一郎',
  '健一',
  '誠',
  '隆',
  '博',
  '清',
  '茂',
  '勇',
  '修',
  '大輔',
  '翔太',
  '拓真',
  '陽介',
  '直樹',
];
const maleKana = [
  'たろう',
  'いちろう',
  'けんいち',
  'まこと',
  'たかし',
  'ひろし',
  'きよし',
  'しげる',
  'いさむ',
  'おさむ',
  'だいすけ',
  'しょうた',
  'たくま',
  'ようすけ',
  'なおき',
];
const maleRomaji = [
  'Taro',
  'Ichiro',
  'Kenichi',
  'Makoto',
  'Takashi',
  'Hiroshi',
  'Kiyoshi',
  'Shigeru',
  'Isamu',
  'Osamu',
  'Daisuke',
  'Shota',
  'Takuma',
  'Yosuke',
  'Naoki',
];
const femaleNames = [
  '花子',
  '幸子',
  '美智子',
  '和子',
  '恵子',
  'さくら',
  '陽子',
  '由美',
  '千代',
  '静江',
  '結衣',
  '美咲',
  '愛',
  '楓',
  '莉子',
];
const femaleKana = [
  'はなこ',
  'さちこ',
  'みちこ',
  'かずこ',
  'けいこ',
  'さくら',
  'ようこ',
  'ゆみ',
  'ちよ',
  'しずえ',
  'ゆい',
  'みさき',
  'あい',
  'かえで',
  'りこ',
];
const femaleRomaji = [
  'Hanako',
  'Sachiko',
  'Michiko',
  'Kazuko',
  'Keiko',
  'Sakura',
  'Yoko',
  'Yumi',
  'Chiyo',
  'Shizue',
  'Yui',
  'Misaki',
  'Ai',
  'Kaede',
  'Riko',
];

/**
 * デモ用の地名。年表と地図で使う。緯度経度は各市の中心あたり。
 * 英語とロシア語の画面でも地名が出るよう、言語ごとの名前も入れる（#16）。
 */
const demoPlaces = [
  {
    name: '長野県 諏訪市',
    names: { ja: '長野県 諏訪市', en: 'Suwa, Nagano', ru: 'Сува, Нагано' },
    address: '長野県諏訪市',
    lat: 36.0392,
    lng: 138.1146,
  },
  {
    name: '東京都 世田谷区',
    names: { ja: '東京都 世田谷区', en: 'Setagaya, Tokyo', ru: 'Сэтагая, Токио' },
    address: '東京都世田谷区',
    lat: 35.6464,
    lng: 139.6533,
  },
  {
    name: '大阪府 大阪市',
    names: { ja: '大阪府 大阪市', en: 'Osaka', ru: 'Осака' },
    address: '大阪府大阪市北区',
    lat: 34.6937,
    lng: 135.5023,
  },
  {
    name: '北海道 札幌市',
    names: { ja: '北海道 札幌市', en: 'Sapporo, Hokkaido', ru: 'Саппоро, Хоккайдо' },
    address: '北海道札幌市中央区',
    lat: 43.0618,
    lng: 141.3545,
  },
  {
    name: '福岡県 福岡市',
    names: { ja: '福岡県 福岡市', en: 'Fukuoka', ru: 'Фукуока' },
    address: '福岡県福岡市博多区',
    lat: 33.5904,
    lng: 130.4017,
  },
  {
    name: '愛知県 名古屋市',
    names: { ja: '愛知県 名古屋市', en: 'Nagoya, Aichi', ru: 'Нагоя, Айти' },
    address: '愛知県名古屋市中区',
    lat: 35.1815,
    lng: 136.9066,
  },
  {
    name: '京都府 京都市',
    names: { ja: '京都府 京都市', en: 'Kyoto', ru: 'Киото' },
    address: '京都府京都市中京区',
    lat: 35.0116,
    lng: 135.7681,
  },
  {
    name: '宮城県 仙台市',
    names: { ja: '宮城県 仙台市', en: 'Sendai, Miyagi', ru: 'Сендай, Мияги' },
    address: '宮城県仙台市青葉区',
    lat: 38.2682,
    lng: 140.8694,
  },
  {
    name: '広島県 広島市',
    names: { ja: '広島県 広島市', en: 'Hiroshima', ru: 'Хиросима' },
    address: '広島県広島市中区',
    lat: 34.3853,
    lng: 132.4553,
  },
  {
    name: '沖縄県 那覇市',
    names: { ja: '沖縄県 那覇市', en: 'Naha, Okinawa', ru: 'Наха, Окинава' },
    address: '沖縄県那覇市',
    lat: 26.2124,
    lng: 127.6809,
  },
  {
    name: '新潟県 長岡市',
    names: { ja: '新潟県 長岡市', en: 'Nagaoka, Niigata', ru: 'Нагаока, Ниигата' },
    address: '新潟県長岡市',
    lat: 37.4461,
    lng: 138.8512,
  },
  {
    name: '静岡県 浜松市',
    names: { ja: '静岡県 浜松市', en: 'Hamamatsu, Shizuoka', ru: 'Хамамацу, Сидзуока' },
    address: '静岡県浜松市中央区',
    lat: 34.7108,
    lng: 137.7261,
  },
] as const;

/** 海外で生まれた家族もいる。地球儀で一族の広がりが見えるように。 */
const overseasPlaces = [
  {
    name: 'ハワイ州 ホノルル',
    names: { ja: 'ハワイ州 ホノルル', en: 'Honolulu, Hawaii', ru: 'Гонолулу, Гавайи' },
    address: 'Honolulu, Hawaii, USA',
    lat: 21.3069,
    lng: -157.8583,
  },
  {
    name: 'サンパウロ',
    names: { ja: 'サンパウロ', en: 'São Paulo', ru: 'Сан-Паулу' },
    address: 'São Paulo, Brazil',
    lat: -23.5505,
    lng: -46.6333,
  },
  {
    name: 'ロサンゼルス',
    names: { ja: 'ロサンゼルス', en: 'Los Angeles', ru: 'Лос-Анджелес' },
    address: 'Los Angeles, California, USA',
    lat: 34.0522,
    lng: -118.2437,
  },
  {
    name: 'ロンドン',
    names: { ja: 'ロンドン', en: 'London', ru: 'Лондон' },
    address: 'London, United Kingdom',
    lat: 51.5074,
    lng: -0.1278,
  },
  {
    name: 'シドニー',
    names: { ja: 'シドニー', en: 'Sydney', ru: 'Сидней' },
    address: 'Sydney, Australia',
    lat: -33.8688,
    lng: 151.2093,
  },
  {
    name: 'バンクーバー',
    names: { ja: 'バンクーバー', en: 'Vancouver', ru: 'Ванкувер' },
    address: 'Vancouver, Canada',
    lat: 49.2827,
    lng: -123.1207,
  },
] as const;

/** 墓所。寺社名と区画も入れて、地図のピンから行き方が分かるようにする。 */
const demoGraves = [
  {
    name: '法泉寺（諏訪）',
    names: { ja: '法泉寺（諏訪）', en: 'Hōsen-ji Temple (Suwa)', ru: 'Храм Хосэн-дзи (Сува)' },
    address: '長野県諏訪市湖南',
    lat: 36.047,
    lng: 138.103,
    temple: '法泉寺',
    section: '第3区 12番',
  },
  {
    name: '豪徳寺（世田谷）',
    names: {
      ja: '豪徳寺（世田谷）',
      en: 'Gōtoku-ji Temple (Setagaya)',
      ru: 'Храм Готоку-дзи (Сэтагая)',
    },
    address: '東京都世田谷区豪徳寺',
    lat: 35.6486,
    lng: 139.648,
    temple: '豪徳寺',
    section: '西側 A-7',
  },
  {
    name: '大徳寺（京都）',
    names: {
      ja: '大徳寺（京都）',
      en: 'Daitoku-ji Temple (Kyoto)',
      ru: 'Храм Дайтоку-дзи (Киото)',
    },
    address: '京都府京都市北区紫野',
    lat: 35.044,
    lng: 135.746,
    temple: '大徳寺',
    section: '本坊裏 4番',
  },
] as const;

/** 毎回同じデモデータになるよう、乱数は固定の種から作る。 */
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const random = makeRandom(20260921);
const chance = (p: number) => random() < p;

type PersonInsert = typeof schema.persons.$inferInsert;

interface Built {
  persons: PersonInsert[];
  unions: (typeof schema.unions.$inferInsert)[];
  children: (typeof schema.unionChildren.$inferInsert)[];
}

function ambiguous(year: number, month?: number, day?: number): AmbiguousDate {
  return { year, month, day, qualifier: month ? 'exact' : 'about', calendar: 'gregorian' };
}

function sortOf(date: AmbiguousDate | null): number | null {
  if (!date) return null;
  const key = dateSortKey(date);
  return Number.isFinite(key) ? key : null;
}

function makePerson(options: {
  surname: number;
  gender: '男性' | '女性';
  birthYear: number;
  birthMonth?: number;
  birthDay?: number;
  deathYear?: number;
  generation: number;
}): PersonInsert {
  const male = options.gender === '男性';
  const index = Math.floor(random() * maleNames.length);
  const given = male ? maleNames[index]! : femaleNames[index]!;
  const givenKana = male ? maleKana[index]! : femaleKana[index]!;
  const givenRomaji = male ? maleRomaji[index]! : femaleRomaji[index]!;
  const birthDate = ambiguous(
    options.birthYear,
    options.birthMonth ?? 1 + Math.floor(random() * 12),
    options.birthDay ?? 1 + Math.floor(random() * 28),
  );
  const deathDate = options.deathYear
    ? ambiguous(options.deathYear, 1 + Math.floor(random() * 12), 1 + Math.floor(random() * 28))
    : null;
  const names = {
    family: surnames[options.surname]!,
    given,
    familyKana: surnameKana[options.surname]!,
    givenKana,
    familyRomaji: surnameRomaji[options.surname]!,
    givenRomaji,
  };
  return {
    id: uuidv7(),
    familyName: names.family,
    givenName: names.given,
    familyKana: names.familyKana,
    givenKana: names.givenKana,
    familyRomaji: names.familyRomaji,
    givenRomaji: names.givenRomaji,
    gender: options.gender,
    birthDate,
    birthSort: sortOf(birthDate),
    deathDate,
    deathSort: sortOf(deathDate),
    isLiving: !deathDate,
    searchText: searchKeys(names).join(' '),
  };
}

function buildFamily(target = 200): Built {
  const persons: PersonInsert[] = [];
  const unions: Built['unions'] = [];
  const children: Built['children'] = [];
  const currentYear = 2026;

  const founder = makePerson({
    surname: 0,
    gender: '男性',
    birthYear: 1890,
    deathYear: 1968,
    generation: 0,
  });
  const founderWife = makePerson({
    surname: 1,
    gender: '女性',
    birthYear: 1894,
    deathYear: 1977,
    generation: 0,
  });
  persons.push(founder, founderWife);

  let frontier: { person: PersonInsert; spouse: PersonInsert | null; unionId: string }[] = [];
  const rootUnionId = uuidv7();
  unions.push({
    id: rootUnionId,
    partnerAId: founder.id,
    partnerBId: founderWife.id,
    type: 'marriage',
    startDate: ambiguous(1915, 4, 3),
    startSort: sortOf(ambiguous(1915, 4, 3)),
  });
  frontier.push({ person: founder, spouse: founderWife, unionId: rootUnionId });

  let generation = 1;
  while (persons.length < target && generation < 6) {
    const next: typeof frontier = [];
    for (const parent of frontier) {
      if (persons.length >= target) break;
      const birthBase = 1890 + generation * 26;
      const count = generation === 1 ? 4 : 1 + Math.floor(random() * 4);
      const kids: PersonInsert[] = [];
      for (let i = 0; i < count && persons.length < target; i++) {
        const twin = i > 0 && chance(0.06);
        const birthYear = twin
          ? kids[i - 1]!.birthDate!.year
          : birthBase + i * 2 + Math.floor(random() * 3);
        // まだ生まれていない人は作らない。
        if (birthYear > currentYear - 1) break;
        const dies = birthYear + 78 < currentYear && chance(0.55);
        const kid = makePerson({
          surname: 0,
          gender: chance(0.5) ? '男性' : '女性',
          birthYear,
          birthMonth: twin ? kids[i - 1]!.birthDate!.month : undefined,
          birthDay: twin ? kids[i - 1]!.birthDate!.day : undefined,
          // 「没年 = 生年+70〜89」が今年を超えないようにする。年表に未来が並ぶため。
          deathYear: dies
            ? Math.min(currentYear - 1, birthYear + 70 + Math.floor(random() * 20))
            : undefined,
          generation,
        });
        if (twin) kid.birthTime = `0${6 + i}:1${i}`;
        kids.push(kid);
        persons.push(kid);
        children.push({
          id: uuidv7(),
          unionId: parent.unionId,
          childId: kid.id!,
          // 数人に1人は養子として登録し、破線の表示を確かめられるようにする。
          relation: chance(0.05) ? 'adopted' : 'biological',
          position: i,
        });
      }

      for (const kid of kids) {
        if (persons.length >= target) break;
        if (kid.birthDate!.year > currentYear - 22) continue;
        if (chance(0.12)) continue; // 生涯独身
        const spouse = makePerson({
          surname: 1 + Math.floor(random() * (surnames.length - 1)),
          gender: kid.gender === '男性' ? '女性' : '男性',
          birthYear: kid.birthDate!.year + Math.floor(random() * 6) - 2,
          deathYear:
            !kid.isLiving && chance(0.5)
              ? Math.min(currentYear - 1, kid.deathDate!.year + 3)
              : undefined,
          generation,
        });
        persons.push(spouse);
        const marriageYear = kid.birthDate!.year + 24 + Math.floor(random() * 6);
        // まだ起きていない出来事は作らない（年表に未来が並んでしまうため）。
        if (marriageYear > currentYear) continue;
        const divorced = chance(0.08);
        const unionId = uuidv7();
        unions.push({
          id: unionId,
          partnerAId: kid.gender === '男性' ? kid.id : spouse.id,
          partnerBId: kid.gender === '男性' ? spouse.id : kid.id,
          type: 'marriage',
          startDate: ambiguous(marriageYear, 5, 12),
          startSort: sortOf(ambiguous(marriageYear, 5, 12)),
          endDate: divorced ? ambiguous(Math.min(currentYear, marriageYear + 9)) : null,
          endSort: divorced ? sortOf(ambiguous(Math.min(currentYear, marriageYear + 9))) : null,
          endReason: divorced ? 'divorce' : null,
        });
        next.push({ person: kid, spouse, unionId });

        // 離婚した人は再婚する。「元配偶者・本人・現配偶者」の並びを確かめられる。
        if (divorced && persons.length < target && marriageYear + 12 <= currentYear) {
          const second = makePerson({
            surname: 1 + Math.floor(random() * (surnames.length - 1)),
            gender: spouse.gender === '男性' ? '女性' : '男性',
            birthYear: kid.birthDate!.year + 4,
            generation,
          });
          persons.push(second);
          const remarryId = uuidv7();
          unions.push({
            id: remarryId,
            partnerAId: kid.gender === '男性' ? kid.id : second.id,
            partnerBId: kid.gender === '男性' ? second.id : kid.id,
            type: 'marriage',
            startDate: ambiguous(marriageYear + 12, 10, 1),
            startSort: sortOf(ambiguous(marriageYear + 12, 10, 1)),
          });
          next.push({ person: kid, spouse: second, unionId: remarryId });
        }
      }

      // 片親だけ分かっている家族を1つ混ぜる。
      if (generation === 2 && persons.length < target && chance(0.3)) {
        const single = makePerson({
          surname: 0,
          gender: '女性',
          birthYear: birthBase + 6,
          generation,
        });
        const onlyChild = makePerson({
          surname: 0,
          gender: '男性',
          birthYear: birthBase + 30,
          generation: generation + 1,
        });
        persons.push(single, onlyChild);
        const unionId = uuidv7();
        unions.push({ id: unionId, partnerAId: single.id, partnerBId: null, type: 'unknown' });
        children.push({
          id: uuidv7(),
          unionId,
          childId: onlyChild.id!,
          relation: 'biological',
          position: 0,
        });
        children.push({
          id: uuidv7(),
          unionId: parent.unionId,
          childId: single.id!,
          relation: 'biological',
          position: 9,
        });
      }
    }
    frontier = next;
    generation++;
  }

  return { persons, unions, children };
}

/** 顔写真の代わりに、頭文字を置いた落ち着いた色の画像を作る。 */
async function makeAvatar(initial: string, hue: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="512" height="512" fill="hsl(${hue}, 18%, 72%)"/>
    <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle"
      font-family="serif" font-size="230" fill="hsl(${hue}, 24%, 28%)">${initial}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

async function uploadAvatars(
  persons: PersonInsert[],
): Promise<Map<string, { photoId: string; key: string; bytes: number }>> {
  const out = new Map<string, { photoId: string; key: string; bytes: number }>();
  const config = env();
  if (!config.S3_ACCESS_KEY_ID) {
    logger.warn('S3の設定がないため、写真なしで投入します');
    return out;
  }
  const client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    },
  });
  for (const [index, person] of persons.entries()) {
    const photoId = uuidv7();
    const key = storageKeyFor(photoId, 'image/jpeg');
    const body = await makeAvatar(person.givenName?.slice(0, 1) ?? '・', (index * 37) % 360);
    await client.send(
      new PutObjectCommand({
        Bucket: config.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: 'image/jpeg',
      }),
    );
    out.set(person.id!, { photoId, key, bytes: body.byteLength });
  }
  return out;
}

async function main(): Promise<void> {
  // 本番に架空の家族を混ぜない。SEED_FORCE でも通さない。
  if (isProduction()) {
    console.error('本番（NODE_ENV=production）には、デモ用のデータを入れられません。');
    process.exit(1);
  }
  const db = getDb();
  const existing = await db.select({ id: schema.persons.id }).from(schema.persons).limit(1);
  if (existing.length > 0 && process.env.SEED_FORCE !== '1') {
    console.log('すでにデータがあります。入れ直すときは SEED_FORCE=1 を付けてください。');
    await closeDb();
    return;
  }

  const built = buildFamily(Number(process.env.SEED_SIZE ?? 200));
  const avatars = await uploadAvatars(built.persons).catch((error) => {
    logger.warn({ err: error }, '写真を置けませんでした。写真なしで続けます');
    return new Map<string, { photoId: string; key: string; bytes: number }>();
  });

  // 年表と地図のために、出身地・住まい・墓所も入れる。
  // 登録する場所は出身地と墓地だけ（住まいは経歴として文字で残す）。
  const placeRows = demoPlaces.map((place) => ({ id: uuidv7(), ...place }));
  const overseasRows = overseasPlaces.map((place) => ({ id: uuidv7(), ...place }));
  const graveRows = demoGraves.map((grave) => ({
    id: uuidv7(),
    name: grave.name,
    names: grave.names,
    address: grave.address,
    lat: grave.lat,
    lng: grave.lng,
  }));
  const factRows: (typeof schema.personFacts.$inferInsert)[] = [];
  const burialRows: (typeof schema.burials.$inferInsert)[] = [];

  built.persons.forEach((person, index) => {
    const bornIn = person.birthDate?.year ?? 1950;
    // 戦後生まれの5人に1人くらいは海外で生まれている。
    const birthPlace =
      bornIn >= 1955 && index % 5 === 0
        ? overseasRows[index % overseasRows.length]!
        : placeRows[index % placeRows.length]!;
    person.birthPlaceId = birthPlace.id;

    // 3人に2人くらいは、引っ越した先を1〜2件持たせる。
    const moves = index % 3 === 0 ? 0 : 1 + (index % 2);
    for (let i = 0; i < moves; i++) {
      const place = placeRows[(index * 5 + i * 3 + 1) % placeRows.length]!;
      const from = ambiguous(Math.min(2024, bornIn + 20 + i * 15));
      const to = i === moves - 1 ? null : ambiguous(Math.min(2025, bornIn + 34 + i * 15));
      factRows.push({
        id: uuidv7(),
        personId: person.id!,
        kind: 'residence',
        title: place.name,
        fromDate: from,
        fromSort: sortOf(from),
        toDate: to,
        toSort: sortOf(to),
        position: i,
      });
    }

    if (!person.isLiving) {
      const grave = graveRows[index % graveRows.length]!;
      const source = demoGraves[index % demoGraves.length]!;
      burialRows.push({
        id: uuidv7(),
        personId: person.id!,
        placeId: grave.id,
        templeName: source.temple,
        section: source.section,
        directions: '最寄り駅からバス10分、山門を入って右手の道を進みます。',
      });
    }
  });

  await db.transaction(async (tx) => {
    await tx.insert(schema.places).values([...placeRows, ...overseasRows, ...graveRows]);
    if (avatars.size > 0) {
      await tx.insert(schema.photos).values(
        [...avatars.values()].map((avatar) => ({
          id: avatar.photoId,
          storageKey: avatar.key,
          contentType: 'image/jpeg',
          width: 512,
          height: 512,
          byteSize: avatar.bytes,
          processed: true,
        })),
      );
    }
    for (const person of built.persons) {
      person.avatarPhotoId = avatars.get(person.id!)?.photoId ?? null;
    }
    for (let i = 0; i < built.persons.length; i += 200) {
      await tx.insert(schema.persons).values(built.persons.slice(i, i + 200));
    }
    for (let i = 0; i < built.unions.length; i += 200) {
      await tx.insert(schema.unions).values(built.unions.slice(i, i + 200));
    }
    for (let i = 0; i < built.children.length; i += 200) {
      await tx.insert(schema.unionChildren).values(built.children.slice(i, i + 200));
    }
    if (avatars.size > 0) {
      await tx.insert(schema.personPhotos).values(
        built.persons
          .filter((person) => avatars.has(person.id!))
          .map((person) => ({
            id: uuidv7(),
            personId: person.id!,
            photoId: avatars.get(person.id!)!.photoId,
            position: 0,
          })),
      );
    }
    for (let i = 0; i < factRows.length; i += 200) {
      await tx.insert(schema.personFacts).values(factRows.slice(i, i + 200));
    }
    if (burialRows.length > 0) {
      for (let i = 0; i < burialRows.length; i += 200) {
        await tx.insert(schema.burials).values(burialRows.slice(i, i + 200));
      }
    }
    await tx
      .insert(schema.appSettings)
      .values({ id: 'singleton', rootPersonId: built.persons[0]!.id })
      .onConflictDoUpdate({
        target: schema.appSettings.id,
        set: { rootPersonId: built.persons[0]!.id },
      });
  });

  console.log(
    `デモの家系図を入れました：人物 ${built.persons.length}人、夫婦 ${built.unions.length}組、` +
      `親子 ${built.children.length}件、場所 ${placeRows.length + overseasRows.length + graveRows.length}件、` +
      `住まい ${factRows.length}件、墓所 ${burialRows.length}件`,
  );
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, 'デモデータの投入に失敗しました');
  process.exit(1);
});
