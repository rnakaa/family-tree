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

/**
 * 両親の代で両家がつながり、子の代でも、それぞれの相手の実家とつながる架空の家族。
 * 父方・母方に孫までいるので、妹の夫の実家は、どちらの家の外側にも置けない。
 */
export function familiesOnBothSides(init: Partial<TreePayload> = {}): TreePayload {
  const male = { gender: 'male' as const };
  const female = { gender: 'female' as const };
  return payload(
    [
      person('p01-gf', { ...male, birthYear: 1920 }),
      person('p02-gm', { ...female, birthYear: 1924 }),
      person('p03-uncle', { ...male, birthYear: 1946 }),
      person('p04-father', { ...male, birthYear: 1950 }),
      person('p05-cousin', { ...male, birthYear: 1972 }),
      person('p06-mgf', { ...male, birthYear: 1922 }),
      person('p07-mgm', { ...female, birthYear: 1926 }),
      person('p08-mother', { ...female, birthYear: 1952 }),
      person('p09-aunt', { ...female, birthYear: 1955 }),
      person('p10-cousin', { ...female, birthYear: 1978 }),
      person('p11-cousin-kid', { ...female, birthYear: 2004 }),
      person('p12-brother', { ...male, birthYear: 1975 }),
      person('p13-sister', { ...female, birthYear: 1979 }),
      person('p14-wife', { ...female, birthYear: 1977 }),
      person('p15-wf', { ...male, birthYear: 1948 }),
      person('p16-wm', { ...female, birthYear: 1950 }),
      person('p17-w-sis', { ...female, birthYear: 1973 }),
      person('p18-nephew', { ...male, birthYear: 2003 }),
      person('p19-husband', { ...male, birthYear: 1976 }),
      person('p20-hf', { ...male, birthYear: 1947 }),
      person('p21-hm', { ...female, birthYear: 1949 }),
      person('p22-h-bro', { ...male, birthYear: 1981 }),
      person('p23-kid', { ...female, birthYear: 2006 }),
      person('p24-kid', { ...male, birthYear: 2009 }),
    ],
    [
      union('u01', 'p01-gf', 'p02-gm', ['p03-uncle', 'p04-father']),
      union('u02', 'p03-uncle', null, ['p05-cousin']),
      union('u03', 'p06-mgf', 'p07-mgm', ['p08-mother', 'p09-aunt']),
      union('u04', 'p09-aunt', null, ['p10-cousin']),
      union('u05', 'p10-cousin', null, ['p11-cousin-kid']),
      union('u06', 'p04-father', 'p08-mother', ['p12-brother', 'p13-sister']),
      union('u07', 'p15-wf', 'p16-wm', ['p17-w-sis', 'p14-wife']),
      union('u08', 'p12-brother', 'p14-wife', ['p18-nephew']),
      union('u09', 'p20-hf', 'p21-hm', ['p19-husband', 'p22-h-bro']),
      union('u10', 'p19-husband', 'p13-sister', ['p23-kid', 'p24-kid']),
    ],
    { rootPersonId: null, ...init },
  );
}

/** 決まった乱数で、再婚・いとこ婚・養子・片親が入り混じった家系図を作る。 */
export function tangled(seed: number, size: number) {
  let state = seed * 7919 + 1;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  const persons = Array.from({ length: size }, (_, i) =>
    person(`p${String(i).padStart(3, '0')}`, {
      gender: random() < 0.5 ? 'male' : 'female',
      birthYear: random() < 0.6 ? 1900 + Math.floor(random() * 100) : null,
    }),
  );
  // 番号の小さい人だけが親になれるようにして、親子の輪ができないようにする。
  const unions = Array.from({ length: Math.floor(size * 0.6) }, (_, i) => {
    const a = Math.floor(random() * (size - 1));
    const b = random() < 0.8 ? Math.floor(random() * (size - 1)) : a;
    const later = persons.slice(Math.max(a, b) + 1).map((p) => p.id);
    const children = later.length
      ? [...new Set(Array.from({ length: Math.floor(random() * 4) }, () => pick(later)))]
      : [];
    return union(
      `u${String(i).padStart(3, '0')}`,
      persons[a]!.id,
      a === b ? null : persons[b]!.id,
      children.map((personId) => ({
        personId,
        relation: random() < 0.85 ? ('biological' as const) : ('adopted' as const),
      })),
      { endReason: random() < 0.2 ? 'divorce' : null },
    );
  });
  return payload(persons, unions, { rootPersonId: random() < 0.5 ? pick(persons).id : null });
}

/**
 * 家族が画面で足していくのと同じように育てた家系図：子・配偶者・配偶者の両親・きょうだいを、
 * 1人ずつ足していく。kin を上げると、すでに図にいる独り身どうしの結婚（いとこ婚や、
 * 世代の違う結婚）も混ざる。
 */
export function grownTree(seed: number, size: number, kin = 0): TreePayload {
  let state = seed * 7919 + 1;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  const persons: TreePerson[] = [];
  const unions: TreeUnion[] = [];
  const row = new Map<string, number>();
  const parented = new Set<string>();
  const married = new Set<string>();
  const add = (generation: number) => {
    const label = `p${String(persons.length).padStart(4, '0')}`;
    const birthYear = random() < 0.7 ? 1950 + generation * 27 + Math.floor(random() * 15) : null;
    persons.push(person(label, { birthYear, gender: random() < 0.5 ? 'male' : 'female' }));
    row.set(label, generation);
    return label;
  };
  const marry = (a: string, b: string, children: string[] = []) => {
    unions.push(union(`u${String(unions.length).padStart(4, '0')}`, a, b, children));
    married.add(a).add(b);
    for (const child of children) parented.add(child);
  };
  marry(add(0), add(0));
  while (persons.length < size) {
    const dice = random();
    const one = pick(persons).id;
    if (dice < 0.45) {
      const couple = pick(unions);
      const child = add(row.get(couple.partnerAId!)! + 1);
      couple.children.push({
        personId: child,
        relation: 'biological',
        position: couple.children.length,
      });
      parented.add(child);
    } else if (dice < 0.75) {
      if (!married.has(one)) marry(one, add(row.get(one)!));
    } else if (dice < 1 - kin) {
      if (!parented.has(one)) marry(add(row.get(one)! - 1), add(row.get(one)! - 1), [one]);
    } else {
      const other = pick(persons).id;
      if (one !== other && !married.has(one) && !married.has(other)) marry(one, other);
    }
  }
  return payload(persons, unions, { rootPersonId: random() < 0.5 ? pick(persons).id : null });
}
