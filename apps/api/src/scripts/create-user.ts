import { catalog } from '@family-tree/plaza';
import { type Locale, locales, type Role, roles } from '@family-tree/shared';
import { and, asc, desc, eq, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { auth } from '../auth.js';
import { closeDb, getDb, schema } from '../db/index.js';
import { isProduction } from '../env.js';
import { logger } from '../logger.js';
import { grantFullGear } from '../services/deep-line.js';
import { grantItem } from '../services/inventory.js';

/**
 * 手元で試すためのアカウントを作る（`make demo` が2人分を作る）。
 * 本番で最初のオーナーを作るのは init-admin で、家族は招待で増やす。
 *
 * 環境変数で渡す：
 *   USER_EMAIL / USER_PASSWORD（8文字以上）/ USER_NAME
 *   USER_ROLE   owner / admin / editor / viewer（既定 viewer）
 *   USER_LOCALE ja / en / ru（既定 ja）
 *   USER_PERSON auto（まだ誰にもつながっていない、生きている人を選ぶ）/ 人物のID / none（既定 auto）
 *   USER_ALL_ITEMS 1 にすると、品物の表の品をすべて持たせる（ひろばを見せるデモ用。花の種などは99個）
 *   USER_DEEP_LINE_GEAR 1 にすると、ディープラインの道具をすべて、いちばん上の段階で持たせる（デモ用）
 *
 * 何度流しても同じ結果になる。すでにあれば、役割・名前・言語・人物を合わせ直す（パスワードは変えない）。
 */

const roleNames: Record<Role, string> = {
  owner: 'オーナー',
  admin: '管理者',
  editor: '編集者',
  viewer: '閲覧者',
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/**
 * まだ誰のアカウントにもつながっていない、生きている人を1人選ぶ。
 * 実際にアプリを使うのは働き盛りの世代なので、1975〜1995年生まれを先に選ぶ。
 * 同じ名前の人（双子など）が選ばれると画面で見分けにくいので、もう選ばれた人と同じ名前は避ける。
 * デモのデータは決まった乱数で作るので、選ばれる人は毎回同じになる。
 */
async function pickLivingPerson(email: string): Promise<string | null> {
  const db = getDb();
  const persons = schema.persons;
  const linked = db
    .select({ personId: sql<string>`${schema.user.personId}` })
    .from(schema.user)
    .where(and(isNotNull(schema.user.personId), ne(schema.user.email, email)));
  const [person] = await db
    .select({ id: persons.id })
    .from(persons)
    .where(
      and(
        isNull(persons.deletedAt),
        eq(persons.isLiving, true),
        isNull(persons.deathDate),
        notInArray(persons.id, linked),
        sql`not exists (
          select 1 from ${schema.user} u join ${persons} p on p.id = u."personId"
          where u.email <> ${email}
            and p.family_name is not distinct from ${persons.familyName}
            and p.given_name is not distinct from ${persons.givenName}
        )`,
      ),
    )
    .orderBy(
      sql`case when ${persons.birthSort} between 19750000 and 19959999 then 0 else 1 end`,
      desc(persons.birthSort),
      asc(persons.id),
    )
    .limit(1);
  return person?.id ?? null;
}

async function isLivingPerson(id: string | null | undefined): Promise<boolean> {
  if (!id) return false;
  const [person] = await getDb()
    .select({ id: schema.persons.id })
    .from(schema.persons)
    .where(
      and(
        eq(schema.persons.id, id),
        isNull(schema.persons.deletedAt),
        eq(schema.persons.isLiving, true),
        isNull(schema.persons.deathDate),
      ),
    )
    .limit(1);
  return !!person;
}

async function personName(id: string | null): Promise<string> {
  if (!id) return 'なし';
  const [person] = await getDb()
    .select({ family: schema.persons.familyName, given: schema.persons.givenName })
    .from(schema.persons)
    .where(eq(schema.persons.id, id))
    .limit(1);
  return person ? [person.family, person.given].filter(Boolean).join(' ') || id : id;
}

/** 品物の表の品を、すべて持たせる（数を持てる品は99個まで足す）。流し直しても増えすぎない。 */
async function grantAllItems(userId: string): Promise<void> {
  const db = getDb();
  const inventory = schema.plazaInventory;
  for (const item of catalog) {
    if (!item.stackable) {
      await grantItem(db, userId, item.id, 'admin');
      continue;
    }
    await db
      .insert(inventory)
      .values({ userId, itemId: item.id, quantity: 99, source: 'admin' })
      .onConflictDoUpdate({
        target: [inventory.userId, inventory.itemId],
        set: { quantity: sql`greatest(${inventory.quantity}, 99)`, expiresAt: null },
      });
  }
  console.log(`品物を${catalog.length}種類、すべて持たせました。`);
}

async function main(): Promise<void> {
  if (isProduction())
    fail('本番では使えません。家族は、画面の「招待リンクを作る」から招いてください。');
  const email = process.env.USER_EMAIL?.trim().toLowerCase();
  const password = process.env.USER_PASSWORD ?? '';
  const role = (process.env.USER_ROLE ?? 'viewer') as Role;
  const locale = (process.env.USER_LOCALE ?? 'ja') as Locale;
  const personOption = process.env.USER_PERSON ?? 'auto';
  if (!email) fail('USER_EMAIL を指定してください。');
  if (!roles.includes(role)) fail(`USER_ROLE は ${roles.join(' / ')} のどれかにしてください。`);
  if (!locales.includes(locale)) {
    fail(`USER_LOCALE は ${locales.join(' / ')} のどれかにしてください。`);
  }
  const name = process.env.USER_NAME?.trim() || email.split('@')[0] || 'user';

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.user.id, personId: schema.user.personId })
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);

  let userId = existing?.id;
  if (!userId) {
    if (password.length < 8) fail('USER_PASSWORD は8文字以上にしてください。');
    const created = await auth.api.signUpEmail({ body: { email, password, name, locale } });
    userId = created.user.id;
  }

  let personId: string | null;
  if (personOption === 'none') personId = null;
  else if (personOption !== 'auto') personId = personOption;
  // 生きている人にもうつながっているなら、そのまま（流し直しても人が入れ替わらない）。
  else if (existing?.personId && (await isLivingPerson(existing.personId))) {
    personId = existing.personId;
  } else personId = await pickLivingPerson(email);

  await db
    .update(schema.user)
    .set({ role, name, locale, personId })
    .where(eq(schema.user.id, userId));

  if (process.env.USER_ALL_ITEMS === '1') await grantAllItems(userId);
  if (process.env.USER_DEEP_LINE_GEAR === '1') {
    await grantFullGear(db, userId);
    console.log('ディープラインの道具を、すべて持たせました。');
  }

  const who = `${roleNames[role]}・${locale}・家系図の人物：${await personName(personId)}`;
  console.log(
    existing
      ? `${email} を合わせ直しました（${who}。パスワードは変えていません）。`
      : `${email} を作りました（${who}）。`,
  );
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, 'アカウントを作れませんでした');
  process.exit(1);
});
