/** 灯りと灯りを結ぶ光の筋。どの関係（養子・継子・事実婚など）も、同じ明るさ・同じ太さの筋にする。 */
import type { TreePayload } from '@family-tree/shared/pure';
import { bloodline } from '../tree/kin';
import type { Arrangement, Point } from './arrange';

/** 灯りの半径。筋は、灯りの縁から縁へ結ぶ。 */
export const LIGHT = 0.3;
/** 夫婦の筋の、真ん中のたわみ。 */
const SAG = 0.13;

export interface Link {
  id: string;
  unionId: string;
  kind: 'couple' | 'child';
  from: Point;
  to: Point;
  /** 上の端の世代（いちばん上を0とする）。現れる順を決める。 */
  row: number;
  /** この筋で結ばれる人。couple は夫婦、child は親と子。 */
  people: string[];
  /** 自分から先祖への道か。 */
  own: boolean;
}

/** 離婚した夫婦の印。夫婦の筋の真ん中（子への筋が下りる所）に置く。筋は切らない。 */
export interface Mark extends Point {
  linkId: string;
  row: number;
}

export interface Links {
  links: Link[];
  marks: Mark[];
  /** 自分と、その先祖。 */
  own: Set<string>;
}

export function linksOf(payload: TreePayload, made: Arrangement): Links {
  const at = new Map(made.seats.map((seat) => [seat.personId, seat]));
  const top = Math.min(...made.rings.map((ring) => ring.generation));
  const self = payload.selfPersonId;
  const own = self && at.has(self) ? bloodline(payload, self, 'ancestors') : new Set<string>();
  const links: Link[] = [];
  const marks: Mark[] = [];
  for (const union of payload.unions) {
    const partners = [union.partnerAId, union.partnerBId].flatMap((id) =>
      id && at.has(id) ? [at.get(id)!] : [],
    );
    const [a, b] = partners;
    if (!a) continue;
    const row = a.generation - top;
    const parents = partners.map((p) => p.personId);
    const children = union.children.filter((child) => at.has(child.personId));
    const ownChildren = children.some((child) => own.has(child.personId));
    let source: Point = { x: a.x, y: a.y - LIGHT, z: a.z };
    if (b) {
      const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
      const inset = Math.min(0.4, LIGHT / length);
      const along = (t: number): Point => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
      });
      const middle = along(0.5);
      source = { ...middle, y: middle.y - SAG };
      const id = `c-${union.id}`;
      links.push({
        id,
        unionId: union.id,
        kind: 'couple',
        from: along(inset),
        to: along(1 - inset),
        row,
        people: parents,
        own: ownChildren && parents.every((parent) => own.has(parent)),
      });
      if (union.endReason === 'divorce') marks.push({ ...source, linkId: id, row });
    }
    for (const child of children) {
      const seat = at.get(child.personId)!;
      links.push({
        id: `k-${union.id}-${child.personId}`,
        unionId: union.id,
        kind: 'child',
        from: source,
        to: { x: seat.x, y: seat.y + LIGHT, z: seat.z },
        row,
        people: [...parents, child.personId],
        own: own.has(child.personId) && parents.some((parent) => own.has(parent)),
      });
    }
  }
  return { links, marks, own };
}

/** 筋の上の点（t は0〜1）。描画（shaders.ts の alongLink）と同じ式。 */
export function pointOn(link: Pick<Link, 'kind' | 'from' | 'to'>, t: number): Point {
  const { from, to } = link;
  if (link.kind === 'couple') {
    const mix = (a: number, b: number) => a + (b - a) * t;
    return {
      x: mix(from.x, to.x),
      y: mix(from.y, to.y) - SAG * 4 * t * (1 - t),
      z: mix(from.z, to.z),
    };
  }
  // 親の下へまっすぐ出て、子の真上から下りる、なめらかな曲がり。
  const side = t * t * (3 - 2 * t);
  const fall = 1.5 * t * (1 - t) ** 2 + 1.5 * t * t * (1 - t) + t ** 3;
  return {
    x: from.x + (to.x - from.x) * side,
    y: from.y + (to.y - from.y) * fall,
    z: from.z + (to.z - from.z) * side,
  };
}

export const SAG_GLSL = SAG.toFixed(3);

export interface Relatives {
  parents: { id: string; relation: string }[];
  spouses: { id: string; type: string; endReason: string | null }[];
  children: { id: string; relation: string }[];
}

/** その人の、親・配偶者・子。 */
export function relativesOf(payload: TreePayload, personId: string): Relatives {
  const known = new Map(payload.persons.map((person) => [person.id, person]));
  const parents = new Map<string, string>();
  const children = new Map<string, string>();
  const spouses: Relatives['spouses'] = [];
  // 同じ人が、連れ子としても、もとの親の子としても出るときは、もとの関係を残す。
  const keep = (map: Map<string, string>, id: string, relation: string) => {
    if (!map.has(id) || relation === 'biological') map.set(id, relation);
  };
  for (const union of payload.unions) {
    const partners = [union.partnerAId, union.partnerBId].filter(
      (id): id is string => !!id && known.has(id),
    );
    const child = union.children.find((c) => c.personId === personId);
    if (child) for (const id of partners) keep(parents, id, child.relation);
    if (!partners.includes(personId)) continue;
    for (const id of partners)
      if (id !== personId)
        spouses.push({ id, type: union.type, endReason: union.endReason ?? null });
    for (const c of union.children)
      if (known.has(c.personId)) keep(children, c.personId, c.relation);
  }
  const list = (map: Map<string, string>) => [...map].map(([id, relation]) => ({ id, relation }));
  return {
    parents: list(parents),
    spouses,
    children: list(children).sort(
      (a, b) => (known.get(a.id)!.birthSort ?? 1e9) - (known.get(b.id)!.birthSort ?? 1e9),
    ),
  };
}
