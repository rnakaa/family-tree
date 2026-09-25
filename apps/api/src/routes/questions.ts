import {
  answerTypeSchema,
  calcAge,
  displayName,
  type Locale,
  localeSchema,
  questionSchema,
  questionTargetSchema,
  uuidSchema,
} from '@family-tree/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { notFound } from '../errors.js';
import { parseBody, parseParams, parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import { unnamed } from '../i18n/text.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';

export const questionRoutes = new Hono<{ Variables: AppVariables }>();

const todayQuery = z.object({
  /** 直前に出た質問を避けて別の質問をもらう。 */
  skip: z.coerce.boolean().default(false),
});

doc({
  method: 'get',
  path: '/api/v1/questions/today',
  summary: '今日の質問を1つ返す',
  tags: ['questions'],
  query: todayQuery,
});
questionRoutes.get('/questions/today', async (c) => {
  const user = currentUser(c);
  const locale = currentLocale(c);
  const { skip } = parseQuery(c, todayQuery);
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);

  const served = await db
    .select({
      questionId: schema.questionServes.questionId,
      subjectPersonId: schema.questionServes.subjectPersonId,
    })
    .from(schema.questionServes)
    .where(
      and(eq(schema.questionServes.userId, user.id), eq(schema.questionServes.servedOn, today)),
    );

  // スキップしていなければ、今日すでに出した質問をそのまま返す。
  if (!skip && served.length > 0) {
    const last = served.at(-1)!;
    const card = await loadCard(db, last.questionId, last.subjectPersonId, locale);
    if (card) return c.json(card);
  }

  // 「おじいちゃんに聞いてみる」で届いた質問を最優先で出す。
  const [request] = await db
    .select()
    .from(schema.questionRequests)
    .where(
      and(
        isNull(schema.questionRequests.answeredAt),
        eq(
          schema.questionRequests.subjectPersonId,
          user.personId ?? '00000000-0000-0000-0000-000000000000',
        ),
      ),
    )
    .limit(1);
  if (request) {
    const card = await loadCard(db, request.questionId, request.subjectPersonId, locale);
    if (card) {
      await recordServe(db, user.id, card.question.id, card.subject.personId, today, false);
      return c.json({ ...card, requested: true });
    }
  }

  const excluded = new Set(served.map((s) => `${s.questionId}:${s.subjectPersonId}`));
  const candidate = await pickQuestion(db, { ...user, locale }, excluded);
  if (!candidate) return c.json({ question: null, subject: null });
  await recordServe(db, user.id, candidate.question.id, candidate.subject.personId, today, skip);
  return c.json(candidate);
});

interface Card {
  question: { id: string; category: string; text: string; answerType: string; choices: string[] };
  subject: { personId: string; display: string; isLiving: boolean };
  answeredCount: number;
}

async function loadCard(
  db: ReturnType<typeof getDb>,
  questionId: string,
  subjectPersonId: string,
  locale: Locale,
): Promise<Card | null> {
  const [question] = await db
    .select()
    .from(schema.questions)
    .where(eq(schema.questions.id, questionId))
    .limit(1);
  const [person] = await db
    .select()
    .from(schema.persons)
    .where(eq(schema.persons.id, subjectPersonId))
    .limit(1);
  if (!question || !person) return null;
  const [counted] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.answers)
    .where(
      and(eq(schema.answers.subjectPersonId, subjectPersonId), isNull(schema.answers.deletedAt)),
    );
  return {
    question: {
      id: question.id,
      category: question.category,
      text: question.text[locale] ?? question.text.ja ?? '',
      answerType: question.answerType,
      choices: question.choices,
    },
    subject: {
      personId: person.id,
      display:
        displayName(
          {
            family: person.familyName,
            given: person.givenName,
            familyKana: person.familyKana,
            givenKana: person.givenKana,
            familyRomaji: person.familyRomaji,
            givenRomaji: person.givenRomaji,
            calledBy: person.calledBy,
            variants: person.nameVariants,
          },
          { locale },
        ) || unnamed(locale),
      isLiving: person.isLiving,
    },
    answeredCount: counted?.count ?? 0,
  };
}

async function recordServe(
  db: ReturnType<typeof getDb>,
  userId: string,
  questionId: string,
  subjectPersonId: string,
  servedOn: string,
  skipped: boolean,
): Promise<void> {
  await db
    .insert(schema.questionServes)
    .values({ id: uuidv7(), userId, questionId, subjectPersonId, servedOn, skipped });
}

/**
 * まだ答えのない質問を1つ選ぶ。自分について答える質問と、
 * 家族（とくに故人）について答える質問を混ぜる（要件 7章）。
 */
async function pickQuestion(
  db: ReturnType<typeof getDb>,
  user: { id: string; personId: string | null; locale: Locale },
  excluded: Set<string>,
): Promise<Card | null> {
  const questions = await db
    .select()
    .from(schema.questions)
    .where(eq(schema.questions.enabled, true))
    .orderBy(schema.questions.position);
  if (questions.length === 0) return null;

  const selfPerson = user.personId
    ? (
        await db.select().from(schema.persons).where(eq(schema.persons.id, user.personId)).limit(1)
      )[0]
    : undefined;
  const deceased = await db
    .select()
    .from(schema.persons)
    .where(and(eq(schema.persons.isLiving, false), isNull(schema.persons.deletedAt)))
    .limit(60);

  const answered = new Set(
    (
      await db
        .select({
          questionId: schema.answers.questionId,
          subjectPersonId: schema.answers.subjectPersonId,
        })
        .from(schema.answers)
        .where(isNull(schema.answers.deletedAt))
    ).map((row) => `${row.questionId}:${row.subjectPersonId}`),
  );

  const age = selfPerson?.birthDate ? calcAge(selfPerson.birthDate)?.years : undefined;
  const candidates: { question: (typeof questions)[number]; subject: typeof selfPerson }[] = [];
  for (const question of questions) {
    if (question.target !== 'family' && selfPerson) {
      // 子どもには恋愛・仕事の質問を出さない（要件 7章）。
      if (!(question.minAge && age !== undefined && age < question.minAge)) {
        candidates.push({ question, subject: selfPerson });
      }
    }
    if (question.target !== 'self') {
      for (const person of deceased) candidates.push({ question, subject: person });
    }
  }

  const fresh = candidates.filter(({ question, subject }) => {
    if (!subject) return false;
    const key = `${question.id}:${subject.id}`;
    return !answered.has(key) && !excluded.has(key);
  });
  const pool = fresh.length > 0 ? fresh : candidates.filter((x) => !!x.subject);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  if (!chosen?.subject) return null;
  return loadCard(db, chosen.question.id, chosen.subject.id, user.locale);
}

doc({
  method: 'get',
  path: '/api/v1/questions',
  summary: '質問の一覧（管理画面用）',
  tags: ['questions'],
  response: z.array(questionSchema),
});
questionRoutes.get('/questions', async (c) => {
  const rows = await getDb().select().from(schema.questions).orderBy(schema.questions.position);
  return c.json(rows);
});

const questionInput = z.object({
  category: z.string().min(1).max(60),
  text: z.record(localeSchema, z.string().min(1).max(200)),
  answerType: answerTypeSchema.default('short'),
  target: questionTargetSchema.default('self'),
  choices: z.array(z.string().max(80)).max(12).default([]),
  minAge: z.int().min(0).max(120).nullish(),
  enabled: z.boolean().default(true),
  position: z.int().min(0).default(999),
});

doc({
  method: 'post',
  path: '/api/v1/questions',
  summary: '質問を追加する（管理者）',
  tags: ['questions'],
  body: questionInput,
  status: 201,
});
questionRoutes.post('/questions', requireRole('admin'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, questionInput);
  const [created] = await getDb()
    .insert(schema.questions)
    .values({ id: uuidv7(), ...input })
    .returning();
  await recordAudit(getDb(), user, {
    action: 'create',
    entityType: 'question',
    entityId: created!.id,
    after: created,
  });
  return c.json(created, 201);
});

doc({
  method: 'patch',
  path: '/api/v1/questions/:id',
  summary: '質問を編集・非表示にする（管理者）',
  tags: ['questions'],
  params: z.object({ id: uuidSchema }),
  body: questionInput.partial(),
});
questionRoutes.patch('/questions/:id', requireRole('admin'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const input = await parseBody(c, questionInput.partial());
  const [updated] = await getDb()
    .update(schema.questions)
    .set(input)
    .where(eq(schema.questions.id, id))
    .returning();
  if (!updated) throw notFound(errorText.questionNotFound);
  await recordAudit(getDb(), user, {
    action: 'update',
    entityType: 'question',
    entityId: id,
    after: updated,
  });
  return c.json(updated);
});

const askSchema = z.object({ subjectPersonId: uuidSchema });

doc({
  method: 'post',
  path: '/api/v1/questions/:id/ask',
  summary: '特定の人にこの質問を届ける（「おじいちゃんに聞いてみる」）',
  tags: ['questions'],
  params: z.object({ id: uuidSchema }),
  body: askSchema,
  status: 201,
});
questionRoutes.post('/questions/:id/ask', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const { subjectPersonId } = await parseBody(c, askSchema);
  await getDb()
    .insert(schema.questionRequests)
    .values({ id: uuidv7(), questionId: id, subjectPersonId, requestedByUserId: user.id });
  return c.json({ ok: true }, 201);
});
