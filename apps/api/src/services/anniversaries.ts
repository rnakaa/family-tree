import { displayName, type Locale } from '@family-tree/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { ruYears, unnamed } from '../i18n/text.js';
import { mailTemplates } from './mail.js';
import { enqueue } from './queue.js';
import { siteFamilyName } from './site.js';

export interface Anniversary {
  personId: string;
  kind: 'birthday' | 'memorial';
  /** 名前の元。表示名は、メールを受け取る人の言語で作る。 */
  names: Parameters<typeof displayName>[0];
  /** 何歳になるか・亡くなって何年か。生まれた年や亡くなった年が分からなければ null。 */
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
    if (person.isLiving && person.birthDate?.month === month && person.birthDate?.day === day) {
      out.push({
        personId: person.id,
        kind: 'birthday',
        names,
        years: person.birthDate.year ? today.getUTCFullYear() - person.birthDate.year : null,
        buddhistMemorial: null,
      });
    }
    if (person.deathDate?.month === month && person.deathDate?.day === day) {
      const elapsed = person.deathDate.year ? today.getUTCFullYear() - person.deathDate.year : null;
      out.push({
        personId: person.id,
        kind: 'memorial',
        names,
        years: elapsed,
        // 一周忌は満1年、以降は数え年（三回忌＝満2年）。
        buddhistMemorial:
          elapsed !== null && memorialYears.includes(elapsed)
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
    const locale = recipient.locale as Locale;
    const lines = anniversaries.map((item) => anniversaryLine(item, locale));
    const template = mailTemplates(locale).anniversary(await siteFamilyName(locale), lines);
    await enqueue('mail.send', { to: recipient.email, ...template });
  }
  return recipients.length;
}

/**
 * メールの1行（受け取る人の言語で）。回忌は日本の数え方なので、日本語のときだけ添える。
 */
export function anniversaryLine(item: Anniversary, locale: Locale): string {
  const name = displayName(item.names, { locale }) || unnamed(locale);
  const years = item.years;
  if (item.kind === 'birthday') {
    if (locale === 'en') return `• ${name}'s birthday${years !== null ? ` (turns ${years})` : ''}`;
    if (locale === 'ru') {
      return `• День рождения: ${name}${years !== null ? ` (${years} ${ruYears(years)})` : ''}`;
    }
    return `・${name} さんの誕生日${years !== null ? `（${years}歳）` : ''}`;
  }
  if (locale === 'en') {
    return `• Remembering ${name}${years !== null ? ` (${years} ${years === 1 ? 'year' : 'years'} ago)` : ''}`;
  }
  if (locale === 'ru') {
    return `• День памяти: ${name}${years !== null ? ` (${years} ${ruYears(years)} назад)` : ''}`;
  }
  return `・${name} さんの命日${item.buddhistMemorial ? `（${item.buddhistMemorial}回忌）` : ''}`;
}
