import type {
  ChildRelation,
  TreePayload,
  TreePerson,
  TreeUnion,
  UnionEndReason,
  UnionType,
} from '@family-tree/shared';

let seq = 0;
export function resetIds(): void {
  seq = 0;
}

/** テスト用のUUID風ID。長さと形だけ揃える。 */
export function id(label: string): string {
  seq++;
  return `${label}-${String(seq).padStart(4, '0')}`;
}

export function person(personId: string, init: Partial<TreePerson> = {}): TreePerson {
  return {
    id: personId,
    family: init.family ?? null,
    given: init.given ?? personId,
    familyKana: null,
    givenKana: null,
    familyRomaji: null,
    givenRomaji: null,
    calledBy: null,
    variants: [],
    gender: init.gender ?? null,
    birthYear: init.birthYear ?? null,
    deathYear: init.deathYear ?? null,
    isLiving: init.isLiving ?? true,
    birthSort: init.birthSort ?? (init.birthYear ? init.birthYear * 10000 : null),
    birthOrder: init.birthOrder ?? null,
    avatarUrl: null,
    blurhash: null,
    ...init,
  };
}

export function union(
  unionId: string,
  partnerAId: string | null,
  partnerBId: string | null,
  children: (string | { personId: string; relation?: ChildRelation; position?: number })[] = [],
  init: { type?: UnionType; endReason?: UnionEndReason | null; startSort?: number | null } = {},
): TreeUnion {
  return {
    id: unionId,
    partnerAId,
    partnerBId,
    type: init.type ?? 'marriage',
    endReason: init.endReason ?? null,
    startSort: init.startSort ?? null,
    children: children.map((child, index) =>
      typeof child === 'string'
        ? { personId: child, relation: 'biological' as const, position: index }
        : {
            personId: child.personId,
            relation: child.relation ?? 'biological',
            position: child.position ?? index,
          },
    ),
  };
}

export function payload(
  persons: TreePerson[],
  unions: TreeUnion[],
  init: Partial<TreePayload> = {},
): TreePayload {
  return {
    selfPersonId: null,
    rootPersonId: persons[0]?.id ?? null,
    persons,
    unions,
    generatedAt: '2026-09-21T00:00:00.000Z',
    ...init,
  };
}

/** 世代数 `depth`、各夫婦の子 `childrenPerCouple` 人の完全な家系図を作る。 */
export function generatedTree(
  depth: number,
  childrenPerCouple: number,
  limit = Number.POSITIVE_INFINITY,
) {
  const persons: TreePerson[] = [];
  const unions: TreeUnion[] = [];
  let counter = 0;
  const make = (generation: number): TreePerson => {
    const p = person(`p${String(counter).padStart(5, '0')}`, {
      given: `人物${counter}`,
      birthYear: 1800 + generation * 25 + (counter % 12),
      birthSort: (1800 + generation * 25) * 10000 + (counter % 12) * 100 + 1,
    });
    counter++;
    persons.push(p);
    return p;
  };

  const root = make(0);
  const rootSpouse = make(0);
  let frontier: [TreePerson, TreePerson][] = [[root, rootSpouse]];
  for (let generation = 0; generation < depth - 1; generation++) {
    const next: [TreePerson, TreePerson][] = [];
    for (const [a, b] of frontier) {
      if (persons.length >= limit) break;
      const children: TreePerson[] = [];
      for (let i = 0; i < childrenPerCouple; i++) {
        if (persons.length >= limit) break;
        const child = make(generation + 1);
        child.birthSort = (1800 + (generation + 1) * 25) * 10000 + (i + 1) * 100 + 1;
        children.push(child);
      }
      unions.push(
        union(
          `u${unions.length}`,
          a.id,
          b.id,
          children.map((c) => c.id),
        ),
      );
      for (const child of children) {
        if (persons.length >= limit) break;
        const spouse = make(generation + 1);
        next.push([child, spouse]);
      }
    }
    frontier = next;
  }
  // 末端の夫婦もUnionとして登録しておく（子なしの夫婦）。
  for (const [a, b] of frontier) unions.push(union(`u${unions.length}`, a.id, b.id, []));
  return payload(persons, unions, { rootPersonId: root.id });
}

/**
 * 両家の祖父母・曽祖父・おじ・いとこがいる13人の家族（誕生日なし）。
 * 祖父母や曽祖父母を足しても図に出ない、という困りごとのもとになった形。
 */
export function threeGenerationsUp(init: Partial<TreePayload> = {}): TreePayload {
  const male = { gender: 'male' as const };
  const female = { gender: 'female' as const };
  return payload(
    [
      person('p01-self', male),
      person('p02-father', male),
      person('p03-mother', female),
      person('p04-ff', male),
      person('p05-fm', female),
      person('p06-mf', male),
      person('p07-mm', female),
      person('p08-fff', male),
      person('p09-fmf', male),
      person('p10-mff', male),
      person('p11-uncle', male),
      person('p12-cousin'),
      person('p13-stranger'),
    ],
    [
      union('u1', 'p02-father', 'p03-mother', ['p01-self']),
      union('u2', 'p04-ff', 'p05-fm', ['p02-father', 'p11-uncle']),
      union('u3', 'p06-mf', 'p07-mm', ['p03-mother']),
      union('u4', 'p08-fff', null, ['p04-ff']),
      union('u5', 'p09-fmf', null, ['p05-fm']),
      union('u6', 'p10-mff', null, ['p06-mf']),
      union('u7', 'p11-uncle', null, ['p12-cousin']),
    ],
    { rootPersonId: null, ...init },
  );
}
