import {
  type AmbiguousDate,
  type ChildRelation,
  dateSortKey,
  fromGedcomDate,
  toGedcomDate,
  type UnionType,
} from '@family-tree/shared';
import { asc, isNull } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';

/** GEDCOMの1行。 */
interface GedcomLine {
  level: number;
  xref?: string;
  tag: string;
  value?: string;
}

interface GedcomNode {
  tag: string;
  xref?: string;
  value: string;
  children: GedcomNode[];
}

const CRLF = '\r\n';

export interface ExportOptions {
  /** 生存者の詳細（生年月日・場所・連絡先）を伏せる（要件 12章）。 */
  privatizeLiving?: boolean;
  submitterName?: string;
}

/** 家系図をGEDCOM 5.5.1で書き出す。アプリが無くなってもデータが残るようにする。 */
export async function exportGedcom(db: Database, options: ExportOptions = {}): Promise<string> {
  const [persons, unions, children, places, facts] = await Promise.all([
    db
      .select()
      .from(schema.persons)
      .where(isNull(schema.persons.deletedAt))
      .orderBy(asc(schema.persons.id)),
    db
      .select()
      .from(schema.unions)
      .where(isNull(schema.unions.deletedAt))
      .orderBy(asc(schema.unions.id)),
    db
      .select()
      .from(schema.unionChildren)
      .orderBy(asc(schema.unionChildren.unionId), asc(schema.unionChildren.position)),
    db.select().from(schema.places),
    db.select().from(schema.personFacts).orderBy(asc(schema.personFacts.position)),
  ]);

  const personIndex = new Map(persons.map((p, i) => [p.id, `I${i + 1}`]));
  const unionIndex = new Map(unions.map((u, i) => [u.id, `F${i + 1}`]));
  const placeById = new Map(places.map((p) => [p.id, p]));
  const factsByPerson = new Map<string, typeof facts>();
  for (const fact of facts) {
    const list = factsByPerson.get(fact.personId);
    if (list) list.push(fact);
    else factsByPerson.set(fact.personId, [fact]);
  }
  const famcByChild = new Map<string, { unionId: string; relation: ChildRelation }[]>();
  const childrenByUnion = new Map<string, typeof children>();
  for (const row of children) {
    if (!personIndex.has(row.childId) || !unionIndex.has(row.unionId)) continue;
    const list = famcByChild.get(row.childId);
    const entry = { unionId: row.unionId, relation: row.relation };
    if (list) list.push(entry);
    else famcByChild.set(row.childId, [entry]);
    const siblings = childrenByUnion.get(row.unionId);
    if (siblings) siblings.push(row);
    else childrenByUnion.set(row.unionId, [row]);
  }
  const famsByPerson = new Map<string, string[]>();
  for (const union of unions) {
    for (const partnerId of [union.partnerAId, union.partnerBId]) {
      if (!partnerId) continue;
      const list = famsByPerson.get(partnerId);
      if (list) list.push(union.id);
      else famsByPerson.set(partnerId, [union.id]);
    }
  }

  const out: string[] = [];
  const line = (level: number, tag: string, value?: string) =>
    out.push(value ? `${level} ${tag} ${value}` : `${level} ${tag}`);

  line(0, 'HEAD');
  line(1, 'SOUR', 'FAMILY-TREE');
  line(2, 'NAME', 'Family Tree (self-hosted)');
  line(2, 'VERS', '0.1.0');
  line(1, 'GEDC');
  line(2, 'VERS', '5.5.1');
  line(2, 'FORM', 'LINEAGE-LINKED');
  line(1, 'CHAR', 'UTF-8');
  line(1, 'DATE', toGedcomDate(nowAmbiguous()));
  if (options.submitterName) {
    line(1, 'SUBM', '@SUBM1@');
  }

  for (const person of persons) {
    const hide = options.privatizeLiving === true && person.isLiving;
    line(0, `@${personIndex.get(person.id)}@`, 'INDI');
    const surname = person.familyName ?? person.familyRomaji ?? '';
    const given = person.givenName ?? person.givenRomaji ?? '';
    line(1, 'NAME', `${given} /${surname}/`.trim());
    if (given) line(2, 'GIVN', given);
    if (surname) line(2, 'SURN', surname);
    if (person.givenKana || person.familyKana) {
      line(2, 'FONE', `${person.givenKana ?? ''} /${person.familyKana ?? ''}/`.trim());
      line(3, 'TYPE', 'kana');
    }
    if (person.givenRomaji || person.familyRomaji) {
      line(2, 'ROMN', `${person.givenRomaji ?? ''} /${person.familyRomaji ?? ''}/`.trim());
      line(3, 'TYPE', 'romaji');
    }
    for (const former of person.formerFamilyNames) {
      line(1, 'NAME', `${given} /${former}/`.trim());
      line(2, 'TYPE', 'maiden');
    }
    for (const alias of person.aliases) line(1, 'ALIA', alias);
    const sex = toGedcomSex(person.gender);
    if (sex) line(1, 'SEX', sex);

    if (person.birthDate && !hide) {
      line(1, 'BIRT');
      line(2, 'DATE', toGedcomDate(person.birthDate));
      const place = person.birthPlaceId ? placeById.get(person.birthPlaceId) : null;
      if (place) line(2, 'PLAC', place.name);
    } else if (person.birthDate) {
      line(1, 'BIRT');
      line(2, 'DATE', `ABT ${person.birthDate.year}`);
    }
    if (!person.isLiving) {
      line(1, 'DEAT');
      if (person.deathDate) line(2, 'DATE', toGedcomDate(person.deathDate));
      const place = person.deathPlaceId ? placeById.get(person.deathPlaceId) : null;
      if (place) line(2, 'PLAC', place.name);
    }
    if (!hide) {
      for (const fact of factsByPerson.get(person.id) ?? []) {
        const tag =
          fact.kind === 'education'
            ? 'EDUC'
            : fact.kind === 'occupation'
              ? 'OCCU'
              : fact.kind === 'residence'
                ? 'RESI'
                : 'EVEN';
        line(1, tag, tag === 'EVEN' ? undefined : fact.title);
        if (tag === 'EVEN') line(2, 'TYPE', fact.title);
        if (fact.fromDate) line(2, 'DATE', toGedcomDate(fact.fromDate));
        const place = fact.placeId ? placeById.get(fact.placeId) : null;
        if (place) line(2, 'PLAC', place.name);
      }
    }
    for (const famc of famcByChild.get(person.id) ?? []) {
      line(1, 'FAMC', `@${unionIndex.get(famc.unionId)}@`);
      if (famc.relation !== 'biological') line(2, 'PEDI', toGedcomPedigree(famc.relation));
    }
    for (const unionId of famsByPerson.get(person.id) ?? []) {
      line(1, 'FAMS', `@${unionIndex.get(unionId)}@`);
    }
    if (person.note && !hide) writeText(out, 1, 'NOTE', person.note);
  }

  for (const union of unions) {
    line(0, `@${unionIndex.get(union.id)}@`, 'FAM');
    // 消された人は書き出さないので、その人を指す行も書かない（読み込めないファイルになる）。
    const husband = union.partnerAId && personIndex.get(union.partnerAId);
    const wife = union.partnerBId && personIndex.get(union.partnerBId);
    if (husband) line(1, 'HUSB', `@${husband}@`);
    if (wife) line(1, 'WIFE', `@${wife}@`);
    for (const child of childrenByUnion.get(union.id) ?? []) {
      line(1, 'CHIL', `@${personIndex.get(child.childId)}@`);
    }
    if (union.type === 'marriage' || union.startDate) {
      line(1, 'MARR');
      if (union.startDate) line(2, 'DATE', toGedcomDate(union.startDate));
    }
    if (union.type === 'partnership') {
      line(1, 'EVEN');
      line(2, 'TYPE', 'partnership');
    }
    if (union.endReason === 'divorce') {
      line(1, 'DIV');
      if (union.endDate) line(2, 'DATE', toGedcomDate(union.endDate));
    }
  }

  line(0, 'TRLR');
  return out.join(CRLF) + CRLF;
}

function writeText(out: string[], level: number, tag: string, text: string): void {
  const [first, ...rest] = text.split('\n');
  out.push(`${level} ${tag} ${first ?? ''}`);
  for (const part of rest) out.push(`${level + 1} CONT ${part}`);
}

function nowAmbiguous(): AmbiguousDate {
  const now = new Date();
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
    qualifier: 'exact',
    calendar: 'gregorian',
  };
}

function toGedcomSex(gender: string | null): 'M' | 'F' | 'U' | null {
  if (!gender) return null;
  const value = gender.toLowerCase();
  if (['男', '男性', 'm', 'male'].includes(value)) return 'M';
  if (['女', '女性', 'f', 'female'].includes(value)) return 'F';
  return 'U';
}

function fromGedcomSex(sex: string | undefined): string | null {
  if (sex === 'M') return '男性';
  if (sex === 'F') return '女性';
  return null;
}

function toGedcomPedigree(relation: ChildRelation): string {
  return relation === 'adopted' ? 'adopted' : relation === 'foster' ? 'foster' : 'step';
}

function fromGedcomPedigree(value: string | undefined): ChildRelation {
  switch (value?.toLowerCase()) {
    case 'adopted':
      return 'adopted';
    case 'foster':
      return 'foster';
    case 'step':
      return 'step';
    default:
      return 'biological';
  }
}

/** GEDCOMのテキストを行に分解する。 */
export function parseGedcomLines(text: string): GedcomLine[] {
  const lines: GedcomLine[] = [];
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)\s+(?:@([^@]+)@\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/);
    if (!match) continue;
    lines.push({
      level: Number(match[1]),
      xref: match[2],
      tag: match[3]!.toUpperCase(),
      value: match[4],
    });
  }
  return lines;
}

/** 行を入れ子の木にする。 */
export function parseGedcom(text: string): GedcomNode[] {
  const roots: GedcomNode[] = [];
  const stack: GedcomNode[] = [];
  for (const line of parseGedcomLines(text)) {
    const node: GedcomNode = {
      tag: line.tag,
      xref: line.xref,
      value: line.value ?? '',
      children: [],
    };
    // CONT / CONC は直前のノードの本文の続き。
    if ((line.tag === 'CONT' || line.tag === 'CONC') && stack.length > 0) {
      const parent = stack[Math.min(line.level, stack.length) - 1];
      if (parent) {
        parent.value += line.tag === 'CONT' ? `\n${node.value}` : node.value;
        continue;
      }
    }
    stack.length = line.level;
    if (line.level === 0) roots.push(node);
    else stack[line.level - 1]?.children.push(node);
    stack[line.level] = node;
  }
  return roots;
}

function child(node: GedcomNode, tag: string): GedcomNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function childValue(node: GedcomNode, tag: string): string | undefined {
  return child(node, tag)?.value || undefined;
}

function deref(value: string | undefined): string | null {
  const match = value?.match(/^@(.+)@$/);
  return match ? match[1]! : null;
}

export interface ImportResult {
  persons: number;
  unions: number;
  children: number;
  warnings: string[];
}

/** 他の家系図ソフトから移ってこられるようにGEDCOMを読み込む。 */
export async function importGedcom(
  db: Database,
  user: AuthUser,
  text: string,
): Promise<ImportResult> {
  const roots = parseGedcom(text);
  const warnings: string[] = [];
  const personIdByXref = new Map<string, string>();
  const unionIdByXref = new Map<string, string>();

  const individuals = roots.filter((n) => n.tag === 'INDI' && n.xref);
  const families = roots.filter((n) => n.tag === 'FAM' && n.xref);
  for (const node of individuals) personIdByXref.set(node.xref!, uuidv7());
  for (const node of families) unionIdByXref.set(node.xref!, uuidv7());

  const personValues: (typeof schema.persons.$inferInsert)[] = [];
  const placeValues = new Map<string, typeof schema.places.$inferInsert>();
  const placeIdByName = new Map<string, string>();
  const ensurePlace = (name: string | undefined): string | null => {
    if (!name) return null;
    const key = name.trim();
    if (!key) return null;
    const existing = placeIdByName.get(key);
    if (existing) return existing;
    const id = uuidv7();
    placeIdByName.set(key, id);
    placeValues.set(key, { id, name: key });
    return id;
  };

  for (const node of individuals) {
    const id = personIdByXref.get(node.xref!)!;
    const nameNode = node.children.find((c) => c.tag === 'NAME');
    const parsedName = parseName(nameNode?.value ?? '');
    const kana = node.children
      .flatMap((c) => c.children.filter((g) => g.tag === 'FONE'))
      .concat(nameNode?.children.filter((c) => c.tag === 'FONE') ?? [])[0];
    const romn = nameNode?.children.find((c) => c.tag === 'ROMN');
    const birth = child(node, 'BIRT');
    const death = child(node, 'DEAT');
    const birthDate = birth ? fromGedcomDate(childValue(birth, 'DATE') ?? '') : null;
    const deathDate = death ? fromGedcomDate(childValue(death, 'DATE') ?? '') : null;
    const kanaName = kana ? parseName(kana.value) : null;
    const romajiName = romn ? parseName(romn.value) : null;

    personValues.push({
      id,
      familyName: childValue(nameNode ?? node, 'SURN') ?? parsedName.family,
      givenName: childValue(nameNode ?? node, 'GIVN') ?? parsedName.given,
      familyKana: kanaName?.family ?? null,
      givenKana: kanaName?.given ?? null,
      familyRomaji: romajiName?.family ?? null,
      givenRomaji: romajiName?.given ?? null,
      aliases: node.children
        .filter((c) => c.tag === 'ALIA')
        .map((c) => c.value)
        .filter(Boolean),
      formerFamilyNames: node.children
        .filter((c) => c.tag === 'NAME' && childValue(c, 'TYPE') === 'maiden')
        .map((c) => parseName(c.value).family)
        .filter((v): v is string => !!v),
      gender: fromGedcomSex(childValue(node, 'SEX')),
      birthDate,
      birthSort: birthDate ? finiteSort(birthDate) : null,
      deathDate,
      deathSort: deathDate ? finiteSort(deathDate) : null,
      isLiving: !death,
      birthPlaceId: birth ? ensurePlace(childValue(birth, 'PLAC')) : null,
      deathPlaceId: death ? ensurePlace(childValue(death, 'PLAC')) : null,
      note: childValue(node, 'NOTE') ?? null,
      searchText: '',
    });
  }

  const unionValues: (typeof schema.unions.$inferInsert)[] = [];
  const childValues: (typeof schema.unionChildren.$inferInsert)[] = [];
  for (const node of families) {
    const id = unionIdByXref.get(node.xref!)!;
    const husbandXref = deref(childValue(node, 'HUSB'));
    const wifeXref = deref(childValue(node, 'WIFE'));
    const marriage = child(node, 'MARR');
    const divorce = child(node, 'DIV');
    const startDate = marriage ? fromGedcomDate(childValue(marriage, 'DATE') ?? '') : null;
    const endDate = divorce ? fromGedcomDate(childValue(divorce, 'DATE') ?? '') : null;
    const partnership = node.children.some(
      (c) => c.tag === 'EVEN' && childValue(c, 'TYPE')?.toLowerCase() === 'partnership',
    );
    const type: UnionType = partnership ? 'partnership' : marriage ? 'marriage' : 'unknown';
    unionValues.push({
      id,
      partnerAId: husbandXref ? (personIdByXref.get(husbandXref) ?? null) : null,
      partnerBId: wifeXref ? (personIdByXref.get(wifeXref) ?? null) : null,
      type,
      startDate,
      startSort: startDate ? finiteSort(startDate) : null,
      endDate,
      endSort: endDate ? finiteSort(endDate) : null,
      endReason: divorce ? 'divorce' : null,
    });

    let position = 0;
    for (const chil of node.children.filter((c) => c.tag === 'CHIL')) {
      const childXref = deref(chil.value);
      const childId = childXref ? personIdByXref.get(childXref) : undefined;
      if (!childId) {
        warnings.push(`子 ${chil.value} が見つかりません`);
        continue;
      }
      const indi = individuals.find((n) => n.xref === childXref);
      const famc = indi?.children.find((c) => c.tag === 'FAMC' && deref(c.value) === node.xref);
      childValues.push({
        id: uuidv7(),
        unionId: id,
        childId,
        relation: fromGedcomPedigree(famc ? childValue(famc, 'PEDI') : undefined),
        position: position++,
      });
    }
  }

  await db.transaction(async (tx) => {
    if (placeValues.size > 0) await tx.insert(schema.places).values([...placeValues.values()]);
    for (const batch of chunk(personValues, 500)) await tx.insert(schema.persons).values(batch);
    for (const batch of chunk(unionValues, 500)) await tx.insert(schema.unions).values(batch);
    for (const batch of chunk(childValues, 500))
      await tx.insert(schema.unionChildren).values(batch);
    // 検索用の文字列を作り直す。
    await tx.execute(`
      update persons set search_text = lower(concat_ws(' ',
        family_name, given_name, family_kana, given_kana, family_romaji, given_romaji, called_by
      )) where search_text = ''
    `);
    await tx.insert(schema.auditLog).values({
      id: uuidv7(),
      userId: user.id,
      userName: user.name,
      action: 'create',
      entityType: 'gedcom_import',
      entityId: uuidv7(),
      after: {
        persons: personValues.length,
        unions: unionValues.length,
        children: childValues.length,
      },
    });
  });

  return {
    persons: personValues.length,
    unions: unionValues.length,
    children: childValues.length,
    warnings,
  };
}

function finiteSort(date: AmbiguousDate): number | null {
  const key = dateSortKey(date);
  return Number.isFinite(key) ? key : null;
}

function parseName(value: string): { given: string | null; family: string | null } {
  const match = value.match(/^(.*?)\s*\/(.*?)\/\s*(.*)$/);
  if (!match) return { given: value.trim() || null, family: null };
  const given = `${match[1] ?? ''} ${match[3] ?? ''}`.trim();
  return { given: given || null, family: (match[2] ?? '').trim() || null };
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 取り込み前の確認用。件数だけ数える。 */
export function previewGedcom(text: string): { persons: number; families: number } {
  const roots = parseGedcom(text);
  return {
    persons: roots.filter((n) => n.tag === 'INDI').length,
    families: roots.filter((n) => n.tag === 'FAM').length,
  };
}

export const gedcomInternals = { parseName, deref };
