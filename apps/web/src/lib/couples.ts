import type { TreePayload } from '@family-tree/shared';

export interface Couples {
  /** 相手の分かっている組。いま続いている相手が先。 */
  couples: { unionId: string; partnerId: string; partner: string; endReason: string | null }[];
  /** 片親だけで、子が登録してある組。 */
  single: { unionId: string; childIds: string[]; children: string[] } | null;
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
    if (partnerId && partner)
      couples.push({
        unionId: union.id,
        partnerId,
        partner,
        endReason: union.endReason ?? null,
      });
    else {
      const children = union.children.filter((child) => name(child.personId));
      if (children.length > 0)
        single = {
          unionId: union.id,
          childIds: children.map((child) => child.personId),
          children: children.map((child) => name(child.personId)),
        };
    }
  }
  couples.sort((a, b) => Number(!!a.endReason) - Number(!!b.endReason));
  return { couples, single };
}
