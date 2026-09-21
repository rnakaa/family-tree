import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { type AmbiguousDate, dateSortKey, searchKeys } from '@family-tree/shared';
import sharp from 'sharp';
import { uuidv7 } from 'uuidv7';
import { closeDb, getDb, schema } from '../db/index.js';
import { env } from '../env.js';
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
          deathYear: dies ? birthYear + 70 + Math.floor(random() * 20) : undefined,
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
          deathYear: !kid.isLiving && chance(0.5) ? kid.deathDate!.year + 3 : undefined,
          generation,
        });
        persons.push(spouse);
        const marriageYear = kid.birthDate!.year + 24 + Math.floor(random() * 6);
        const divorced = chance(0.08);
        const unionId = uuidv7();
        unions.push({
          id: unionId,
          partnerAId: kid.gender === '男性' ? kid.id : spouse.id,
          partnerBId: kid.gender === '男性' ? spouse.id : kid.id,
          type: 'marriage',
          startDate: ambiguous(marriageYear, 5, 12),
          startSort: sortOf(ambiguous(marriageYear, 5, 12)),
          endDate: divorced ? ambiguous(marriageYear + 9) : null,
          endSort: divorced ? sortOf(ambiguous(marriageYear + 9)) : null,
          endReason: divorced ? 'divorce' : null,
        });
        next.push({ person: kid, spouse, unionId });

        // 離婚した人は再婚する。「元配偶者・本人・現配偶者」の並びを確かめられる。
        if (divorced && persons.length < target) {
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

  await db.transaction(async (tx) => {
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
    await tx
      .insert(schema.appSettings)
      .values({ id: 'singleton', rootPersonId: built.persons[0]!.id })
      .onConflictDoUpdate({
        target: schema.appSettings.id,
        set: { rootPersonId: built.persons[0]!.id },
      });
  });

  console.log(
    `デモの家系図を入れました：人物 ${built.persons.length}人、夫婦 ${built.unions.length}組、親子 ${built.children.length}件`,
  );
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, 'デモデータの投入に失敗しました');
  process.exit(1);
});
