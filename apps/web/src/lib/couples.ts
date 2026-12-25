import type { TreePayload } from '@family-tree/shared';

export interface Couples {
  /** 相手の分かっている組。いま続いている相手が先。 */
  couples: { unionId: string; partner: string; ended: boolean }[];
  /** 片親だけで、子が登録してある組。 */
  single: { unionId: string; children: string[] } | null;
}

/** その人が親・配偶者として入っている組。子の相手を選ぶときと、配偶者を足すときに使う。 */
export function couplesOf(
  payload: TreePayload | undefined,
  personId: string | null,
  name: (id: string) => string,
): Couples {
  const couples: Couples['couples'] = [];
  let single: Couples['single'] = null;
  for (const union of payload?.unions ?? []) {
    if (!personId || ![union.partnerAId, union.partnerBId].includes(personId)) continue;
    const partnerId = union.partnerAId === personId ? union.partnerBId : union.partnerAId;
    const partner = partnerId ? name(partnerId) : '';
    if (partner) couples.push({ unionId: union.id, partner, ended: !!union.endReason });
    else if (union.children.length > 0)
      single = {
        unionId: union.id,
        children: union.children.map((child) => name(child.personId)).filter(Boolean),
      };
  }
  couples.sort((a, b) => Number(a.ended) - Number(b.ended));
  return { couples, single };
}
