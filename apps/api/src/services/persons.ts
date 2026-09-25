import {
  type AmbiguousDate,
  type CreatePersonInput,
  dateSortKey,
  type PersonNames,
  type RelationAnchor,
  type Role,
  roleAtLeast,
  searchKeys,
  type UpdatePersonInput,
  type Visibility,
} from '@family-tree/shared';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';
import { mediaUrl } from './storage.js';

type PersonRow = typeof schema.persons.$inferSelect;

function sortValue(date: AmbiguousDate | null | undefined): number | null {
  if (!date) return null;
  const key = dateSortKey(date);
  return Number.isFinite(key) ? key : null;
}

function namesOf(row: Partial<PersonRow>): Partial<PersonNames> {
  return {
    family: row.familyName,
    given: row.givenName,
    familyKana: row.familyKana,
    givenKana: row.givenKana,
    familyRomaji: row.familyRomaji,
    givenRomaji: row.givenRomaji,
    formerFamilyNames: row.formerFamilyNames ?? [],
    aliases: row.aliases ?? [],
    calledBy: row.calledBy,
    posthumousName: row.posthumousName,
    variants: row.nameVariants ?? [],
  };
}

/** 入力から、DBに入れる列の形へ。派生列（並べ替えキー・検索文字列）もここで作る。 */
function toColumns(input: Partial<CreatePersonInput & UpdatePersonInput>): Partial<PersonRow> {
  const columns: Partial<PersonRow> = {};
  const map = {
    family: 'familyName',
    given: 'givenName',
    familyKana: 'familyKana',
    givenKana: 'givenKana',
    familyRomaji: 'familyRomaji',
    givenRomaji: 'givenRomaji',
    formerFamilyNames: 'formerFamilyNames',
    aliases: 'aliases',
    calledBy: 'calledBy',
    posthumousName: 'posthumousName',
    variants: 'nameVariants',
    gender: 'gender',
    birthDate: 'birthDate',
    deathDate: 'deathDate',
    birthTime: 'birthTime',
    isLiving: 'isLiving',
    birthOrder: 'birthOrder',
    avatarPhotoId: 'avatarPhotoId',
    note: 'note',
    bloodType: 'bloodType',
    heightCm: 'heightCm',
    handedness: 'handedness',
    birthPlaceId: 'birthPlaceId',
    deathPlaceId: 'deathPlaceId',
    buddhistSect: 'buddhistSect',
    hobbies: 'hobbies',
    skills: 'skills',
    dialect: 'dialect',
    languages: 'languages',
    customFields: 'customFields',
  } as const satisfies Record<string, keyof PersonRow>;

  for (const [from, to] of Object.entries(map)) {
    const value = (input as Record<string, unknown>)[from];
    if (value !== undefined) (columns as Record<string, unknown>)[to] = value;
  }
  if (input.birthDate !== undefined) columns.birthSort = sortValue(input.birthDate);
  if (input.deathDate !== undefined) {
    columns.deathSort = sortValue(input.deathDate);
    // 命日が入ったら自動で故人にする。明示指定があればそちらを優先。
    if (input.isLiving === undefined && input.deathDate) columns.isLiving = false;
  }
  return columns;
}

function searchTextFor(row: Partial<PersonRow>): string {
  return searchKeys(namesOf(row)).join(' ');
}

export async function createPerson(
  db: Database,
  user: AuthUser,
  input: CreatePersonInput,
): Promise<PersonRow> {
  const columns = toColumns(input);
  const id = uuidv7();
  const values = { ...columns, id, searchText: searchTextFor(columns) };
  const [person] = await db.insert(schema.persons).values(values).returning();
  if (!person) throw badRequest(errorText.personCreateFailed);
  await recordAudit(db, user, {
    action: 'create',
    entityType: 'person',
    entityId: person.id,
    after: person,
  });
  if (input.anchor) await linkRelation(db, user, person.id, input.anchor);
  return person;
}

/** 「親を追加」「子を追加」「配偶者を追加」「兄弟姉妹を追加」を作る（要件 6章）。 */
export async function linkRelation(
  db: Database,
  user: AuthUser,
  personId: string,
  anchor: RelationAnchor,
): Promise<void> {
  const target = await loadPerson(db, anchor.personId);
  switch (anchor.kind) {
    case 'spouse': {
      await createUnionRow(db, user, {
        partnerAId: target.id,
        partnerBId: personId,
        type: anchor.unionType,
      });
      return;
    }
    case 'parent': {
      // 相手が空のUnionがあればそこに入り、なければ新しく作る（片親のUnion）。
      const existing = await findParentUnion(db, target.id);
      if (existing && (!existing.partnerAId || !existing.partnerBId)) {
        const patch = existing.partnerAId ? { partnerBId: personId } : { partnerAId: personId };
        await db.update(schema.unions).set(patch).where(eq(schema.unions.id, existing.id));
        return;
      }
      const union = await createUnionRow(db, user, {
        partnerAId: personId,
        partnerBId: null,
        type: 'unknown',
      });
      await addChild(db, user, union.id, target.id, anchor.relation);
      return;
    }
    case 'child': {
      const unionId = anchor.unionId ?? (await ensurePartnerUnion(db, user, target.id));
      await addChild(db, user, unionId, personId, anchor.relation);
      return;
    }
    case 'sibling': {
      const existing = await findParentUnion(db, target.id);
      const unionId =
        existing?.id ??
        (await createUnionRow(db, user, { partnerAId: null, partnerBId: null, type: 'unknown' }))
          .id;
      if (!existing) await addChild(db, user, unionId, target.id, 'biological');
      await addChild(db, user, unionId, personId, anchor.relation);
      return;
    }
  }
}

async function findParentUnion(db: Database, personId: string) {
  const [row] = await db
    .select({ union: schema.unions })
    .from(schema.unionChildren)
    .innerJoin(schema.unions, eq(schema.unions.id, schema.unionChildren.unionId))
    .where(and(eq(schema.unionChildren.childId, personId), isNull(schema.unions.deletedAt)))
    .orderBy(asc(schema.unions.id))
    .limit(1);
  return row?.union ?? null;
}

/** その人が配偶者として属するUnion。なければ片親のUnionを作る。 */
async function ensurePartnerUnion(db: Database, user: AuthUser, personId: string): Promise<string> {
  const [existing] = await db
    .select({ id: schema.unions.id })
    .from(schema.unions)
    .where(
      and(
        or(eq(schema.unions.partnerAId, personId), eq(schema.unions.partnerBId, personId)),
        isNull(schema.unions.deletedAt),
      ),
    )
    .orderBy(asc(schema.unions.id))
    .limit(1);
  if (existing) return existing.id;
  const union = await createUnionRow(db, user, {
    partnerAId: personId,
    partnerBId: null,
    type: 'unknown',
  });
  return union.id;
}

export async function createUnionRow(
  db: Database,
  user: AuthUser,
  input: Partial<typeof schema.unions.$inferInsert>,
) {
  const values = {
    ...input,
    id: uuidv7(),
    startSort: sortValue(input.startDate ?? null),
    endSort: sortValue(input.endDate ?? null),
  };
  const [union] = await db.insert(schema.unions).values(values).returning();
  if (!union) throw badRequest(errorText.unionCreateFailed);
  await recordAudit(db, user, {
    action: 'create',
    entityType: 'union',
    entityId: union.id,
    after: union,
  });
  return union;
}

export async function addChild(
  db: Database,
  user: AuthUser,
  unionId: string,
  childId: string,
  relation: 'biological' | 'adopted' | 'step' | 'foster' = 'biological',
  position?: number,
): Promise<void> {
  if (await isDescendantOrSelf(db, childId, unionId)) {
    throw badRequest(errorText.lineageCycle);
  }
  const [maxRow] = await db
    .select({ max: sql<number | null>`max(${schema.unionChildren.position})` })
    .from(schema.unionChildren)
    .where(eq(schema.unionChildren.unionId, unionId));
  const nextPosition = position ?? (maxRow?.max ?? -1) + 1;
  await db
    .insert(schema.unionChildren)
    .values({ id: uuidv7(), unionId, childId, relation, position: nextPosition })
    .onConflictDoNothing();
  await recordAudit(db, user, {
    action: 'create',
    entityType: 'union_child',
    entityId: `${unionId}:${childId}`,
    after: { unionId, childId, relation, position: nextPosition },
  });
}

/** 循環（自分が自分の先祖になる）を防ぐ。 */
async function isDescendantOrSelf(
  db: Database,
  personId: string,
  unionId: string,
): Promise<boolean> {
  const [union] = await db
    .select({ a: schema.unions.partnerAId, b: schema.unions.partnerBId })
    .from(schema.unions)
    .where(eq(schema.unions.id, unionId))
    .limit(1);
  if (!union) return false;
  const parents = [union.a, union.b].filter((x): x is string => !!x);
  if (parents.length === 0) return false;
  if (parents.includes(personId)) return true;
  const rows = await db.execute<{ id: string }>(sql`
    with recursive descendants(id) as (
      select ${personId}::uuid
      union
      select uc.child_id
      from union_children uc
      join unions u on u.id = uc.union_id
      join descendants d on d.id = u.partner_a_id or d.id = u.partner_b_id
    )
    select id from descendants
  `);
  const set = new Set(rows.map((r) => r.id));
  return parents.some((p) => set.has(p));
}

export async function loadPerson(db: Database, id: string): Promise<PersonRow> {
  const [person] = await db
    .select()
    .from(schema.persons)
    .where(and(eq(schema.persons.id, id), isNull(schema.persons.deletedAt)))
    .limit(1);
  if (!person) throw notFound(errorText.personNotFound);
  return person;
}

export async function updatePerson(
  db: Database,
  user: AuthUser,
  id: string,
  input: UpdatePersonInput,
): Promise<PersonRow> {
  const before = await loadPerson(db, id);
  // 楽観ロック（要件 10章）。他の人が先に更新していたら409。
  if (before.version !== input.version) throw conflict();
  const columns = toColumns(input);
  const merged = { ...before, ...columns };
  const [updated] = await db
    .update(schema.persons)
    .set({ ...columns, searchText: searchTextFor(merged), version: before.version + 1 })
    .where(and(eq(schema.persons.id, id), eq(schema.persons.version, input.version)))
    .returning();
  if (!updated) throw conflict();
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'person',
    entityId: id,
    before,
    after: updated,
  });
  return updated;
}

export async function softDeletePerson(db: Database, user: AuthUser, id: string): Promise<void> {
  const before = await loadPerson(db, id);
  await db.update(schema.persons).set({ deletedAt: new Date() }).where(eq(schema.persons.id, id));
  await recordAudit(db, user, { action: 'delete', entityType: 'person', entityId: id, before });
}

export async function restorePerson(db: Database, user: AuthUser, id: string): Promise<void> {
  await db.update(schema.persons).set({ deletedAt: null }).where(eq(schema.persons.id, id));
  await recordAudit(db, user, { action: 'restore', entityType: 'person', entityId: id });
}

/** 公開範囲（要件 5章）。自分のことは自分に見える。 */
export function canSee(
  visibility: Visibility,
  viewer: { role: Role; personId: string | null },
  subjectPersonId: string,
): boolean {
  if (visibility === 'family') return true;
  if (visibility === 'editors') return roleAtLeast(viewer.role, 'editor');
  return viewer.personId === subjectPersonId || roleAtLeast(viewer.role, 'admin');
}

export interface PersonDetail {
  person: PersonRow;
  contacts: (typeof schema.contacts.$inferSelect)[];
  facts: (typeof schema.personFacts.$inferSelect)[];
  burial: typeof schema.burials.$inferSelect | null;
  places: (typeof schema.places.$inferSelect)[];
  photos: {
    id: string;
    url: string;
    thumbUrl: string;
    caption: string | null;
    takenYear: number | null;
    blurhash: string | null;
  }[];
  /** 代表写真。顔の位置で丸く切り出した版も返す。 */
  avatar: {
    photoId: string;
    url: string;
    roundUrl: string;
    face: { x: number; y: number; size: number } | null;
  } | null;
  parents: { unionId: string; personId: string; relation: string }[];
  spouses: {
    unionId: string;
    personId: string | null;
    type: string;
    endReason: string | null;
    /** 経歴書に婚姻の日を出すために返す。 */
    startDate: AmbiguousDate | null;
    endDate: AmbiguousDate | null;
    /** 婚姻の記録を直すときの楽観ロック用。 */
    version: number;
  }[];
  children: { unionId: string; personId: string; relation: string; position: number }[];
  answerCount: number;
}

export async function loadPersonDetail(
  db: Database,
  viewer: { role: Role; personId: string | null },
  id: string,
): Promise<PersonDetail> {
  const person = await loadPerson(db, id);
  const [contacts, facts, burialRows, photoRows, parentRows, spouseRows, childRows, answerRows] =
    await Promise.all([
      db.select().from(schema.contacts).where(eq(schema.contacts.personId, id)),
      db
        .select()
        .from(schema.personFacts)
        .where(eq(schema.personFacts.personId, id))
        .orderBy(asc(schema.personFacts.kind), asc(schema.personFacts.position)),
      db.select().from(schema.burials).where(eq(schema.burials.personId, id)).limit(1),
      db
        .select({ photo: schema.photos, position: schema.personPhotos.position })
        .from(schema.personPhotos)
        .innerJoin(schema.photos, eq(schema.photos.id, schema.personPhotos.photoId))
        .where(and(eq(schema.personPhotos.personId, id), isNull(schema.photos.deletedAt)))
        .orderBy(asc(schema.personPhotos.position)),
      db
        .select({
          unionId: schema.unions.id,
          relation: schema.unionChildren.relation,
          partnerAId: schema.unions.partnerAId,
          partnerBId: schema.unions.partnerBId,
        })
        .from(schema.unionChildren)
        .innerJoin(schema.unions, eq(schema.unions.id, schema.unionChildren.unionId))
        .where(and(eq(schema.unionChildren.childId, id), isNull(schema.unions.deletedAt))),
      db
        .select()
        .from(schema.unions)
        .where(
          and(
            or(eq(schema.unions.partnerAId, id), eq(schema.unions.partnerBId, id)),
            isNull(schema.unions.deletedAt),
          ),
        )
        .orderBy(asc(schema.unions.startSort)),
      db
        .select({
          unionId: schema.unionChildren.unionId,
          personId: schema.unionChildren.childId,
          relation: schema.unionChildren.relation,
          position: schema.unionChildren.position,
        })
        .from(schema.unionChildren)
        .innerJoin(schema.unions, eq(schema.unions.id, schema.unionChildren.unionId))
        .where(
          and(
            or(eq(schema.unions.partnerAId, id), eq(schema.unions.partnerBId, id)),
            isNull(schema.unions.deletedAt),
          ),
        )
        .orderBy(asc(schema.unionChildren.position)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.answers)
        .where(and(eq(schema.answers.subjectPersonId, id), isNull(schema.answers.deletedAt))),
    ]);

  const placeIds = new Set(
    [
      person.birthPlaceId,
      person.deathPlaceId,
      ...facts.map((f) => f.placeId),
      burialRows[0]?.placeId ?? null,
    ].filter((x): x is string => !!x),
  );
  const places =
    placeIds.size > 0
      ? await db
          .select()
          .from(schema.places)
          .where(inArray(schema.places.id, [...placeIds]))
      : [];

  const parents: PersonDetail['parents'] = [];
  for (const row of parentRows) {
    for (const parentId of [row.partnerAId, row.partnerBId]) {
      if (parentId)
        parents.push({ unionId: row.unionId, personId: parentId, relation: row.relation });
    }
  }

  const avatarPhoto =
    photoRows.find(({ photo }) => photo.id === person.avatarPhotoId)?.photo ?? null;
  const [faceRow] = person.avatarPhotoId
    ? await db
        .select()
        .from(schema.photoPeople)
        .where(
          and(
            eq(schema.photoPeople.photoId, person.avatarPhotoId),
            eq(schema.photoPeople.personId, id),
          ),
        )
        .limit(1)
    : [];
  const crop =
    faceRow &&
    faceRow.faceX !== null &&
    faceRow.faceY !== null &&
    faceRow.faceW !== null &&
    faceRow.faceH !== null
      ? { x: faceRow.faceX, y: faceRow.faceY, w: faceRow.faceW, h: faceRow.faceH }
      : null;

  return {
    person,
    avatar: avatarPhoto
      ? {
          photoId: avatarPhoto.id,
          url: mediaUrl(avatarPhoto.storageKey, { width: 1200, height: 900 }),
          roundUrl: mediaUrl(avatarPhoto.storageKey, { width: 320, fill: true, crop }),
          face: crop ? { x: crop.x, y: crop.y, size: crop.w } : null,
        }
      : null,
    contacts: contacts.filter((contact) => canSee(contact.visibility, viewer, id)),
    facts,
    burial: burialRows[0] ?? null,
    places,
    photos: photoRows.map(({ photo }) => ({
      id: photo.id,
      url: mediaUrl(photo.storageKey, { width: 1600, height: 1600 }),
      thumbUrl: mediaUrl(photo.storageKey, { width: 320, fill: true }),
      caption: photo.caption,
      takenYear: photo.takenYear,
      blurhash: photo.blurhash,
    })),
    parents,
    spouses: spouseRows.map((row) => ({
      unionId: row.id,
      personId: row.partnerAId === id ? row.partnerBId : row.partnerAId,
      type: row.type,
      endReason: row.endReason,
      startDate: row.startDate ?? null,
      endDate: row.endDate ?? null,
      version: row.version,
    })),
    children: childRows,
    answerCount: answerRows[0]?.count ?? 0,
  };
}

export async function listRecentPersons(db: Database, limit: number) {
  return db
    .select()
    .from(schema.persons)
    .where(isNull(schema.persons.deletedAt))
    .orderBy(desc(schema.persons.updatedAt))
    .limit(limit);
}
