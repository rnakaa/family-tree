import type { ChildRelation, UnionEndReason, UnionType } from './enums-core.js';
import type { NameVariant } from './name-core.js';

/**
 * 家系図キャンバスが必要とする最小限のデータ（要件 10章 `GET /tree`）。
 * 詳細プロフィールは人物を開いたときに別途取得する。zodに依存しない。
 */
export interface TreePerson {
  id: string;
  family?: string | null;
  given?: string | null;
  familyKana?: string | null;
  givenKana?: string | null;
  familyRomaji?: string | null;
  givenRomaji?: string | null;
  calledBy?: string | null;
  variants: NameVariant[];
  gender?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  isLiving: boolean;
  /** 生年月日の並べ替えキー（YYYYMMDD）。不明なら null。 */
  birthSort?: number | null;
  birthOrder?: number | null;
  /** 署名付きサムネイルURL。数時間で失効する。 */
  avatarUrl?: string | null;
  blurhash?: string | null;
}

export interface TreeUnionChild {
  personId: string;
  relation: ChildRelation;
  position: number;
}

export interface TreeUnion {
  id: string;
  partnerAId?: string | null;
  partnerBId?: string | null;
  type: UnionType;
  endReason?: UnionEndReason | null;
  startSort?: number | null;
  /** 始まった年と終わった年（分かっていれば）。 */
  startYear?: number | null;
  endYear?: number | null;
  /** 記録の版。直すときに送り、ほかの人の変更とぶつかっていないかを確かめる。 */
  version?: number;
  children: TreeUnionChild[];
}

export interface TreePayload {
  /** ログイン中のユーザーに紐づく人物（「自分」ボタンの移動先）。 */
  selfPersonId?: string | null;
  /** 一族の始祖として扱う既定の起点。 */
  rootPersonId?: string | null;
  persons: TreePerson[];
  unions: TreeUnion[];
  generatedAt: string;
}

/** 人物IDから、その人が子として属するUnionのIDを引く索引。 */
export function buildChildIndex(unions: readonly TreeUnion[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const union of unions) {
    for (const child of union.children) {
      const list = index.get(child.personId);
      if (list) list.push(union.id);
      else index.set(child.personId, [union.id]);
    }
  }
  return index;
}

/** 人物IDから、その人が配偶者として属するUnionのIDを引く索引。 */
export function buildPartnerIndex(unions: readonly TreeUnion[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const add = (personId: string | null | undefined, unionId: string) => {
    if (!personId) return;
    const list = index.get(personId);
    if (list) list.push(unionId);
    else index.set(personId, [unionId]);
  };
  for (const union of unions) {
    add(union.partnerAId, union.id);
    add(union.partnerBId, union.id);
  }
  return index;
}
