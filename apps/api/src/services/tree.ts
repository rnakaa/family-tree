import { createHash } from 'node:crypto';
import type { TreePayload, TreePerson, TreeUnion } from '@family-tree/shared';
import { asc, isNull, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { mediaUrl } from './storage.js';

/**
 * 家系図の描画に必要な最小限のデータを一括で返す（要件 10章 `GET /tree`）。
 * 詳細プロフィールは人物を開いたときに取りに行く。
 */
export async function buildTreePayload(
  db: Database,
  options: { selfPersonId?: string | null } = {},
): Promise<TreePayload> {
  const [personRows, unionRows, childRows, settings] = await Promise.all([
    db
      .select({
        id: schema.persons.id,
        familyName: schema.persons.familyName,
        givenName: schema.persons.givenName,
        familyKana: schema.persons.familyKana,
        givenKana: schema.persons.givenKana,
        familyRomaji: schema.persons.familyRomaji,
        givenRomaji: schema.persons.givenRomaji,
        calledBy: schema.persons.calledBy,
        nameVariants: schema.persons.nameVariants,
        gender: schema.persons.gender,
        birthDate: schema.persons.birthDate,
        deathDate: schema.persons.deathDate,
        isLiving: schema.persons.isLiving,
        birthSort: schema.persons.birthSort,
        birthOrder: schema.persons.birthOrder,
        avatarStorageKey: schema.photos.storageKey,
        blurhash: schema.photos.blurhash,
        faceX: schema.photoPeople.faceX,
        faceY: schema.photoPeople.faceY,
        faceW: schema.photoPeople.faceW,
        faceH: schema.photoPeople.faceH,
      })
      .from(schema.persons)
      .leftJoin(schema.photos, sql`${schema.photos.id} = ${schema.persons.avatarPhotoId}`)
      // 代表写真の中で、その人の顔がどこにあるか。丸く切り出すのに使う。
      .leftJoin(
        schema.photoPeople,
        sql`${schema.photoPeople.photoId} = ${schema.persons.avatarPhotoId}
            and ${schema.photoPeople.personId} = ${schema.persons.id}`,
      )
      .where(isNull(schema.persons.deletedAt))
      .orderBy(asc(schema.persons.id)),
    db
      .select({
        id: schema.unions.id,
        partnerAId: schema.unions.partnerAId,
        partnerBId: schema.unions.partnerBId,
        type: schema.unions.type,
        endReason: schema.unions.endReason,
        startSort: schema.unions.startSort,
        startDate: schema.unions.startDate,
        endDate: schema.unions.endDate,
        version: schema.unions.version,
      })
      .from(schema.unions)
      .where(isNull(schema.unions.deletedAt))
      .orderBy(asc(schema.unions.id)),
    db
      .select({
        unionId: schema.unionChildren.unionId,
        personId: schema.unionChildren.childId,
        relation: schema.unionChildren.relation,
        position: schema.unionChildren.position,
      })
      .from(schema.unionChildren)
      .orderBy(asc(schema.unionChildren.unionId), asc(schema.unionChildren.position)),
    db.select({ rootPersonId: schema.appSettings.rootPersonId }).from(schema.appSettings).limit(1),
  ]);

  const childrenByUnion = new Map<string, TreeUnion['children']>();
  for (const row of childRows) {
    const list = childrenByUnion.get(row.unionId);
    const child = { personId: row.personId, relation: row.relation, position: row.position };
    if (list) list.push(child);
    else childrenByUnion.set(row.unionId, [child]);
  }

  const persons: TreePerson[] = personRows.map((row) => ({
    id: row.id,
    family: row.familyName,
    given: row.givenName,
    familyKana: row.familyKana,
    givenKana: row.givenKana,
    familyRomaji: row.familyRomaji,
    givenRomaji: row.givenRomaji,
    calledBy: row.calledBy,
    variants: row.nameVariants ?? [],
    gender: row.gender,
    birthYear: row.birthDate?.year ?? null,
    deathYear: row.deathDate?.year ?? null,
    isLiving: row.isLiving,
    birthSort: row.birthSort,
    birthOrder: row.birthOrder,
    avatarUrl: row.avatarStorageKey
      ? mediaUrl(row.avatarStorageKey, {
          width: 160,
          fill: true,
          desaturate: !row.isLiving,
          crop: faceCrop(row),
        })
      : null,
    blurhash: row.blurhash,
  }));

  const unions: TreeUnion[] = unionRows.map((row) => ({
    id: row.id,
    partnerAId: row.partnerAId,
    partnerBId: row.partnerBId,
    type: row.type,
    endReason: row.endReason,
    startSort: row.startSort,
    startYear: row.startDate?.year ?? null,
    endYear: row.endDate?.year ?? null,
    version: row.version,
    children: childrenByUnion.get(row.id) ?? [],
  }));

  return {
    selfPersonId: options.selfPersonId ?? null,
    rootPersonId: settings[0]?.rootPersonId ?? null,
    persons,
    unions,
    generatedAt: new Date().toISOString(),
  };
}

/** 顔の位置が入っていれば切り出しに使う。無ければ写真全体から丸く取る。 */
export function faceCrop(row: {
  faceX: number | null;
  faceY: number | null;
  faceW: number | null;
  faceH: number | null;
}): { x: number; y: number; w: number; h: number } | null {
  if (row.faceX === null || row.faceY === null || row.faceW === null || row.faceH === null)
    return null;
  return { x: row.faceX, y: row.faceY, w: row.faceW, h: row.faceH };
}

/**
 * 内容が変わったときだけ変わる短い文字列。ETagにして、差分がなければ304を返す。
 * ペイロードを組み立てずに済むよう、件数と最終更新日時で作る。
 * 親子のつながりには更新日時がないので、中身（だれの子か・種類・並び）から作る。
 * 自分（selfPersonId）も入っているので、選び直したら変わるようにする。
 */
export async function treeVersion(db: Database, selfPersonId: string | null): Promise<string> {
  const rows = await db.execute<{ signature: string | null }>(sql`
    select concat_ws(
      ':',
      (select concat(count(*), '-', coalesce(max(updated_at)::text, '')) from persons where deleted_at is null),
      (select concat(count(*), '-', coalesce(max(updated_at)::text, '')) from unions where deleted_at is null),
      (select md5(coalesce(string_agg(concat_ws(',', union_id, child_id, relation, position), ';' order by id), '')) from union_children),
      (select concat(count(*), '-', coalesce(max(created_at)::text, '')) from photo_people),
      (select coalesce(max(updated_at)::text, '') from app_settings)
    ) as signature
  `);
  const signature = `${rows[0]?.signature ?? 'empty'}|${selfPersonId ?? ''}`;
  return `W/"${createHash('sha1').update(signature).digest('base64url')}"`;
}
