import type { TreePayload, TreeUnion } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import {
  familyOf,
  type Grip,
  type Outcome,
  outcomeOf,
  type Plan,
  stillThere,
  type Target,
  targetsFor,
} from './links';

const union = (id: string, a: string | null, b: string | null, children: string[] = []) =>
  ({
    id,
    partnerAId: a,
    partnerBId: b,
    type: 'marriage',
    version: 3,
    children: children.map((personId, position) => ({
      personId,
      position,
      relation: 'biological',
    })),
  }) satisfies TreeUnion;

/** 祖父・祖母の子が夫。夫は、前の妻（子：前の子）、今の妻（子：今の子）。今の妻には連れ子がいる。 */
const unions = [
  union('u-elders', '祖父', '祖母', ['夫']),
  { ...union('u-first', '夫', '前の妻', ['前の子']), endReason: 'divorce' as const },
  union('u-now', '夫', '今の妻', ['今の子']),
  union('u-step', '今の妻', null, ['連れ子']),
  union('u-child', '前の子', null, ['孫']),
  union('u-friends', '友', '友の妻'),
];
const names = ['祖父', '祖母', '夫', '前の妻', '今の妻', '前の子', '今の子', '連れ子', '孫'];
const payload = {
  persons: [...names, '友', '友の妻', 'ひとり'].map((id) => ({ id })),
  unions,
} as unknown as TreePayload;
const family = familyOf(payload);

const link = (childId: string, unionId: string): Grip => ({ kind: 'link', childId, unionId });
const person = (personId: string) => ({ kind: 'person' as const, personId });
const couple = (unionId: string): Target => ({ kind: 'union', unionId });
/** 「前の子:u-first>夫+今の妻」の形で比べる。 */
const words = (plan: Plan) =>
  plan.kind === 'couple'
    ? `${plan.aId}=${plan.bId}`
    : `${plan.childId}:${plan.from ?? 'なし'}>${plan.to.parentIds.join('+')}`;
const read = (outcome: Outcome): unknown => {
  if (outcome.kind === 'no') return outcome.reason;
  if (outcome.kind === 'plan') return words(outcome.plan);
  const { ask } = outcome;
  if (ask.kind === 'which-kind')
    return Object.fromEntries(ask.options.map((option) => [option.kind, read(option.next)]));
  return [ask.kind, ...ask.options.map(words)];
};
const drop = (grip: Grip, target: Target) => read(outcomeOf(family, grip, target));

describe('子の線を引く', () => {
  it('夫婦の線に落とすと、その2人の子になる。見ていた版も持っていく', () => {
    const outcome = outcomeOf(family, link('前の子', 'u-first'), couple('u-now'));
    expect(read(outcome)).toBe('前の子:u-first>夫+今の妻');
    expect(outcome).toMatchObject({ plan: { to: { unionId: 'u-now', version: 3 } } });
  });

  it('相手が1人の人に落とすと、その夫婦の子。相手のいない人なら、その人だけの子', () => {
    expect(drop(link('前の子', 'u-first'), person('友'))).toBe('前の子:u-first>友+友の妻');
    expect(drop(link('前の子', 'u-first'), person('ひとり'))).toBe('前の子:u-first>ひとり');
  });

  it('相手が2人以上いる人に落とすと、どの相手との子かを聞く。続いている相手を先に出す', () => {
    expect(drop(link('連れ子', 'u-step'), person('夫'))).toEqual([
      'which-parents',
      '連れ子:u-step>夫+今の妻',
      '連れ子:u-step>夫+前の妻',
      '連れ子:u-step>夫',
    ]);
  });

  it('今の親に落としたときは、黙って片親にしないで聞く', () => {
    expect(drop(link('前の子', 'u-first'), person('前の妻'))).toEqual([
      'which-parents',
      '前の子:u-first>前の妻',
    ]);
    // 今の組は、選べる中に入れない。
    expect(drop(link('前の子', 'u-first'), person('夫'))).toEqual([
      'which-parents',
      '前の子:u-first>夫+今の妻',
      '前の子:u-first>夫',
    ]);
  });

  it('自分・自分の子孫・今と同じ親には落とせない', () => {
    expect(drop(link('前の子', 'u-first'), person('前の子'))).toBe('loop');
    expect(drop(link('前の子', 'u-first'), person('孫'))).toBe('loop');
    expect(drop(link('夫', 'u-elders'), couple('u-now'))).toBe('loop');
    expect(drop(link('前の子', 'u-first'), couple('u-first'))).toBe('already');
    expect(drop(link('連れ子', 'u-step'), couple('u-gone'))).toBe('already');
  });

  it('つなげる先だけが光る', () => {
    const { persons, unions: lit } = targetsFor(family, link('夫', 'u-elders'));
    expect([...lit]).toEqual(['u-friends']);
    // 自分の子孫と、自分の相手は出ない。
    expect([...persons].sort()).toEqual(
      ['祖父', '祖母', '友', '友の妻', 'ひとり', '連れ子'].sort(),
    );
  });
});

describe('人から引く', () => {
  it('何としてつなぐかを聞く', () => {
    expect(drop(person('ひとり'), person('友'))).toEqual({
      parent: 'ひとり:なし>友+友の妻',
      child: '友:なし>ひとり',
      couple: 'ひとり=友',
    });
  });

  it('もう親のいる子には、移すのか、もう1組足すのかを聞く', () => {
    expect(drop(person('前の子'), couple('u-friends'))).toEqual([
      'has-parents',
      '前の子:u-first>友+友の妻',
      '前の子:なし>友+友の妻',
    ]);
  });

  it('片親だけの子には、2人の子にすることを先にすすめる', () => {
    expect(drop(person('連れ子'), person('夫'))).toMatchObject({
      // もう夫婦なので、その夫婦の子にする。
      parent: [
        'has-parents',
        '連れ子:u-step>夫+今の妻',
        '連れ子:u-step>夫+前の妻',
        '連れ子:u-step>夫',
        '連れ子:なし>夫+前の妻',
        '連れ子:なし>夫',
      ],
    });
    expect(drop(person('ひとり'), person('連れ子'))).toMatchObject({
      child: [
        'has-parents',
        '連れ子:u-step>今の妻+ひとり',
        '連れ子:u-step>ひとり',
        '連れ子:なし>ひとり',
      ],
    });
  });

  it('続いている夫婦や、親子どうしは、夫婦としてつなげない。別れた2人はまたつなげる', () => {
    expect(drop(person('夫'), person('今の妻'))).not.toHaveProperty('couple');
    expect(drop(person('夫'), person('前の子'))).not.toHaveProperty('couple');
    expect(drop(person('夫'), person('前の妻'))).toHaveProperty('couple', '夫=前の妻');
    expect(drop(person('夫'), person('夫'))).toBe('loop');
  });
});

it('ほかの人が先に外した線は、もうつかめない', () => {
  expect(stillThere(family, link('前の子', 'u-first'))).toBe(true);
  expect(stillThere(family, link('前の子', 'u-now'))).toBe(false);
  expect(stillThere(family, person('いない人'))).toBe(false);
});
