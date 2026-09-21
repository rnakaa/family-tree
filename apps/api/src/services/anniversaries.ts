import { displayName, type Locale } from '@family-tree/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { env } from '../env.js';
import { mailTemplates } from './mail.js';
import { enqueue } from './queue.js';

export interface Anniversary {
  personId: string;
  kind: 'birthday' | 'memorial';
  display: string;
  years: number | null;
  /** 回忌（三回忌・七回忌など）。命日から自動計算する。 */
  buddhistMemorial: number | null;
}

const memorialYears = [1, 2, 6, 12, 16, 22, 32, 49];

/** 今日が誕生日・命日の人を集める（要件 12章）。 */
export async function findTodaysAnniversaries(today = new Date()): Promise<Anniversary[]> {
  const month = today.getUTCMonth() + 1;
  const day = today.getUTCDate();
  const rows = await getDb()
    .select()
    .from(schema.persons)
    .where(
      and(
        isNull(schema.persons.deletedAt),
        sql`(
          ((birth_date->>'month')::int = ${month} and (birth_date->>'day')::int = ${day})
          or ((death_date->>'month')::int = ${month} and (death_date->>'day')::int = ${day})
        )`,
      ),
    );

  const out: Anniversary[] = [];
  for (const person of rows) {
    const names = {
      family: person.familyName,
      given: person.givenName,
      familyRomaji: person.familyRomaji,
      givenRomaji: person.givenRomaji,
      calledBy: person.calledBy,
      variants: person.nameVariants,
    };
    const display = displayName(names, { locale: 'ja' }) || '（名前未設定）';
    if (person.isLiving && person.birthDate?.month === month && person.birthDate?.day === day) {
      out.push({
        personId: person.id,
        kind: 'birthday',
        display,
        years: today.getUTCFullYear() - person.birthDate.year,
        buddhistMemorial: null,
      });
    }
    if (person.deathDate?.month === month && person.deathDate?.day === day) {
      const elapsed = today.getUTCFullYear() - person.deathDate.year;
      out.push({
        personId: person.id,
        kind: 'memorial',
        display,
        years: elapsed,
        // 一周忌は満1年、以降は数え年（三回忌＝満2年）。
        buddhistMemorial: memorialYears.includes(elapsed)
          ? elapsed === 1
            ? 1
            : elapsed + 1
          : null,
      });
    }
  }
  return out;
}

/** 通知をONにしている人にだけ送る。 */
export async function notifyAnniversaries(today = new Date()): Promise<number> {
  const anniversaries = await findTodaysAnniversaries(today);
  if (anniversaries.length === 0) return 0;
  const recipients = await getDb()
    .select({ email: schema.user.email, locale: schema.user.locale })
    .from(schema.user)
    .where(and(eq(schema.user.notifyAnniversaries, true), isNull(schema.user.disabledAt)));

  for (const recipient of recipients) {
    const lines = anniversaries.map((item) =>
      item.kind === 'birthday'
        ? `・${item.display} さんの誕生日（${item.years}歳）`
        : `・${item.display} さんの命日${item.buddhistMemorial ? `（${item.buddhistMemorial}回忌）` : ''}`,
    );
    const template = mailTemplates(recipient.locale as Locale).anniversary(
      env().FAMILY_NAME,
      lines,
    );
    await enqueue('mail.send', { to: recipient.email, ...template });
  }
  return recipients.length;
}
