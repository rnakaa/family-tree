import { answerSchema, createAnswerSchema, displayName, uuidSchema } from '@family-tree/shared';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { forbidden, notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { publishChange } from '../services/events.js';
import { mediaUrl } from '../services/storage.js';

export const answerRoutes = new Hono<{ Variables: AppVariables }>();
const personParams = z.object({ id: uuidSchema });

doc({
  method: 'get',
  path: '/api/v1/persons/:id/answers',
  summary: 'その人についての回答と思い出の一覧',
  tags: ['answers'],
  params: personParams,
  response: z.array(answerSchema),
});
answerRoutes.get('/persons/:id/answers', async (c) => {
  currentUser(c);
  const locale = currentLocale(c);
  const { id } = parseParams(c, personParams);
  const rows = await getDb()
    .select({
      answer: schema.answers,
      questionText: schema.questions.text,
      questionCategory: schema.questions.category,
    })
    .from(schema.answers)
    .leftJoin(schema.questions, eq(schema.questions.id, schema.answers.questionId))
    .where(and(eq(schema.answers.subjectPersonId, id), isNull(schema.answers.deletedAt)))
    .orderBy(desc(schema.answers.createdAt));

  const photoIds = [...new Set(rows.flatMap((row) => row.answer.photoIds))];
  const photos = photoIds.length
    ? await getDb().select().from(schema.photos).where(inArray(schema.photos.id, photoIds))
    : [];
  const photoById = new Map(photos.map((p) => [p.id, p]));

  return c.json(
    rows.map(({ answer, questionText, questionCategory }) => ({
      ...answer,
      question: questionText
        ? { text: questionText[locale] ?? questionText.ja ?? '', category: questionCategory }
        : null,
      photos: answer.photoIds
        .map((photoId) => photoById.get(photoId))
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((photo) => ({
          id: photo.id,
          url: mediaUrl(photo.storageKey, { width: 1200, height: 1200 }),
          thumbUrl: mediaUrl(photo.storageKey, { width: 320, fill: true }),
          blurhash: photo.blurhash,
        })),
    })),
  );
});

doc({
  method: 'post',
  path: '/api/v1/persons/:id/answers',
  summary: '回答や思い出を投稿する（他の人について書ける）',
  tags: ['answers'],
  params: personParams,
  body: createAnswerSchema,
  status: 201,
});
answerRoutes.post('/persons/:id/answers', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, personParams);
  const input = await parseBody(c, createAnswerSchema);
  const db = getDb();
  const [person] = await db.select().from(schema.persons).where(eq(schema.persons.id, id)).limit(1);
  if (!person) throw notFound('その人物は見つかりません');

  const [created] = await db
    .insert(schema.answers)
    .values({
      id: uuidv7(),
      questionId: input.questionId ?? null,
      subjectPersonId: id,
      authorUserId: user.id,
      authorName: user.name,
      body: input.body,
      photoIds: input.photoIds,
    })
    .returning();

  if (input.questionId && user.personId === id) {
    await db
      .update(schema.questionRequests)
      .set({ answeredAt: new Date() })
      .where(
        and(
          eq(schema.questionRequests.questionId, input.questionId),
          eq(schema.questionRequests.subjectPersonId, id),
          isNull(schema.questionRequests.answeredAt),
        ),
      );
  }
  await recordAudit(db, user, {
    action: 'create',
    entityType: 'answer',
    entityId: created!.id,
    after: created,
  });
  publishChange({ type: 'answer', entityId: id, actorUserId: user.id });
  return c.json(
    { ...created, authorDisplay: user.name ?? displayName({}, { locale: user.locale }) },
    201,
  );
});

doc({
  method: 'delete',
  path: '/api/v1/answers/:id',
  summary: '自分の投稿を消す（管理者は誰の投稿でも消せる）',
  tags: ['answers'],
  params: z.object({ id: uuidSchema }),
});
answerRoutes.delete('/answers/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const db = getDb();
  const [answer] = await db.select().from(schema.answers).where(eq(schema.answers.id, id)).limit(1);
  if (!answer) throw notFound();
  if (answer.authorUserId !== user.id && user.role !== 'admin' && user.role !== 'owner')
    throw forbidden();
  await db.update(schema.answers).set({ deletedAt: new Date() }).where(eq(schema.answers.id, id));
  await recordAudit(db, user, {
    action: 'delete',
    entityType: 'answer',
    entityId: id,
    before: answer,
  });
  return c.json({ ok: true });
});

doc({
  method: 'get',
  path: '/api/v1/questions/:id/answers',
  summary: '同じ質問への家族みんなの答えを並べる',
  tags: ['answers'],
  params: z.object({ id: uuidSchema }),
});
answerRoutes.get('/questions/:id/answers', async (c) => {
  currentUser(c);
  const locale = currentLocale(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const rows = await getDb()
    .select({ answer: schema.answers, person: schema.persons })
    .from(schema.answers)
    .innerJoin(schema.persons, eq(schema.persons.id, schema.answers.subjectPersonId))
    .where(and(eq(schema.answers.questionId, id), isNull(schema.answers.deletedAt)))
    .orderBy(desc(schema.answers.createdAt));
  return c.json(
    rows.map(({ answer, person }) => ({
      answerId: answer.id,
      body: answer.body,
      authorName: answer.authorName,
      createdAt: answer.createdAt,
      person: {
        id: person.id,
        display:
          displayName(
            {
              family: person.familyName,
              given: person.givenName,
              familyRomaji: person.familyRomaji,
              givenRomaji: person.givenRomaji,
              variants: person.nameVariants,
            },
            { locale },
          ) || '（名前未設定）',
      },
    })),
  );
});
