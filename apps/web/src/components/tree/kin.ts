import type { TreePayload } from '@family-tree/shared/pure';

/**
 * 選んだ人の祖先と子孫を集める（要件 6章「他は薄く」）。
 * 配偶者も一緒に明るくしておかないと、夫婦の片方だけが浮いて見える。
 */
export function bloodline(
  payload: TreePayload,
  personId: string,
  /** ancestors なら、本人と祖先だけ（配偶者も足さない）。 */
  scope: 'all' | 'ancestors' = 'all',
): Set<string> {
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  for (const union of payload.unions) {
    const partners = [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
    for (const partner of partners) {
      for (const other of partners) if (other !== partner) push(spousesOf, partner, other);
      for (const child of union.children) {
        push(childrenOf, partner, child.personId);
        push(parentsOf, child.personId, partner);
      }
    }
  }

  const result = new Set<string>([personId]);
  const walk = (map: Map<string, string[]>) => {
    const queue = [personId];
    for (let head = 0; head < queue.length; head++) {
      for (const next of map.get(queue[head]!) ?? []) {
        if (result.has(next)) continue;
        result.add(next);
        queue.push(next);
      }
    }
  };
  walk(parentsOf);
  if (scope === 'ancestors') return result;
  walk(childrenOf);

  for (const id of [...result]) {
    for (const spouse of spousesOf.get(id) ?? []) result.add(spouse);
  }
  return result;
}
