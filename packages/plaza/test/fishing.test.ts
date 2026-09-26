import { describe, expect, it } from 'vitest';
import {
  FISHING,
  type FishingGear,
  FishingPond,
  fishSpecies,
  fishSpeciesById,
  reelGain,
  seabedDepth,
  starterGear,
} from '../src/games/fishing';

/** 時計を手で進める池。乱数は決めた順に返す。 */
function pond(options: { random?: () => number; gear?: FishingGear } = {}) {
  let now = 1_000_000;
  let seed = 0.37;
  const random =
    options.random ??
    (() => {
      // 決まった並びの乱数（テストで毎回同じになる）。
      seed = (seed * 9301 + 0.49297) % 1;
      return seed;
    });
  const game = new FishingPond({
    players: ['me'],
    now: () => now,
    random,
    gear: options.gear ? () => options.gear! : undefined,
  });
  const caught: string[] = [];
  game.onCatch = (_user, fish) => caught.push(fish.species);
  return {
    game,
    caught,
    advance(ms: number) {
      // 0.1秒ずつ進める（サーバーの tick と同じ）。
      for (let left = ms; left > 0; left -= 100) {
        now += Math.min(100, left);
        game.tick();
      }
    },
    angler: () => game.view().anglers[0]!,
  };
}

/** つつき始めるまで待つ（決まった乱数なので、いつも同じ時間で来る）。 */
function waitFor(run: ReturnType<typeof pond>, phase: string, limitMs = 60_000): boolean {
  for (let waited = 0; waited < limitMs; waited += 100) {
    if (run.angler().phase === phase) return true;
    run.advance(100);
  }
  return run.angler().phase === phase;
}

describe('釣り（#33）', () => {
  it('投げると、エサが力に応じた遠さに落ちて沈み、底より下へは行かない', () => {
    const run = pond();
    expect(run.game.act('me', { type: 'cast', power: 1 })).toBe(true);
    const far = run.angler().bait!;
    expect(far.x).toBeGreaterThan(starterGear.castDistance - 1);
    expect(run.angler().phase).toBe('sinking');
    // もう投げてあるので、投げ直せない。
    expect(run.game.act('me', { type: 'cast', power: 0.2 })).toBe(false);
    // 魚が来るまで、沈んでいくエサを見る。
    let deepest = 0;
    for (let step = 0; step < 100; step++) {
      run.advance(100);
      const angler = run.angler();
      if (!angler.bait || !['sinking', 'search'].includes(angler.phase)) break;
      deepest = Math.max(deepest, angler.bait.y);
      expect(angler.bait.y).toBeLessThanOrEqual(
        Math.min(starterGear.maxDepth, seabedDepth(angler.bait.x)),
      );
    }
    expect(deepest).toBeGreaterThan(0.5);
  });

  it('魚が寄ってきてつつき、食いついたときにアワセるとかかり、巻けば釣れる', () => {
    const run = pond();
    run.game.act('me', { type: 'cast', power: 0.3 });
    expect(waitFor(run, 'bite')).toBe(true);
    expect(run.game.act('me', { type: 'hook' })).toBe(true);
    expect(run.angler().phase).toBe('fight');
    expect(run.angler().progress).toBeCloseTo(FISHING.fightStart, 5);
    // 1秒に12回ずつ巻く。
    for (let second = 0; second < 10 && run.angler().phase === 'fight'; second++) {
      run.game.act('me', { type: 'reel', count: 12 });
      run.advance(1000);
    }
    expect(run.angler().phase).toBe('caught');
    expect(run.caught).toHaveLength(1);
    const fish = run.angler().catch!;
    expect(fishSpeciesById(fish.species)).toBeDefined();
    expect(fish.weight).toBeGreaterThan(0);
  });

  it('食いついてから0.6秒のうちに押さないと、エサだけ取られる（通信の遅れのぶんだけ、少し待つ）', () => {
    const run = pond();
    run.game.act('me', { type: 'cast', power: 0.3 });
    expect(waitFor(run, 'bite')).toBe(true);
    // 0.6秒を少し過ぎても、通信の遅れのぶんは、まだ間に合う。
    run.advance(FISHING.hookWindowMs + 100);
    expect(run.angler().phase).toBe('bite');
    run.advance(FISHING.hookGraceMs);
    expect(run.angler().phase).toBe('missed');
    expect(run.game.act('me', { type: 'hook' })).toBe(false);
    // 少しすると、また投げられる。
    run.advance(FISHING.restMs + 100);
    expect(run.angler().phase).toBe('ready');
  });

  it('つついているうちに押すと早すぎて、魚がにげる', () => {
    const run = pond();
    run.game.act('me', { type: 'cast', power: 0.3 });
    expect(waitFor(run, 'nibble')).toBe(true);
    expect(run.game.act('me', { type: 'hook' })).toBe(true);
    expect(run.angler().phase).toBe('search');
    expect(run.game.view().fish.some((fish) => fish.mode === 'flee')).toBe(true);
  });

  it('巻くのは1秒に12回までしか数えない。巻かずにいると、魚に引きかえされて、にげられる', () => {
    const run = pond();
    run.game.act('me', { type: 'cast', power: 0.3 });
    waitFor(run, 'bite');
    run.game.act('me', { type: 'hook' });
    const before = run.angler().progress;
    // 一度に1000回と送っても、12回ぶんしか進まない。
    run.game.act('me', { type: 'reel', count: 1000 });
    const fish = run.game.view().fish.find((entry) => entry.mode === 'hooked')!;
    const species = fishSpeciesById(fish.species)!;
    expect(run.angler().progress - before).toBeCloseTo(
      Math.min(1 - before, 12 * reelGain(starterGear, species, fish.length)),
      5,
    );
    // 同じ1秒のうちに、もう巻いても数えない。
    expect(run.game.act('me', { type: 'reel', count: 5 })).toBe(false);
    if (run.angler().phase === 'fight') {
      run.advance(FISHING.fightMs + 1000);
      expect(run.angler().phase).toBe('escaped');
      expect(run.caught).toHaveLength(0);
    }
  });

  it('リールが強いほど、1回で多く巻ける（×1.0・×1.2・×1.5）', () => {
    const species = fishSpecies[0]!;
    const base = reelGain(starterGear, species, species.length[0]);
    expect(reelGain({ ...starterGear, clickPower: 1.2 }, species, species.length[0])).toBeCloseTo(
      base * 1.2,
      8,
    );
    expect(reelGain({ ...starterGear, clickPower: 1.5 }, species, species.length[0])).toBeCloseTo(
      base * 1.5,
      8,
    );
    // 大きい魚ほど、1回で進む量は少ない。
    expect(reelGain(starterGear, species, species.length[1])).toBeLessThan(base);
  });

  it('画面から「釣れた」とは言えない：かかっていないときに巻いても、何も起きない', () => {
    const run = pond();
    expect(run.game.act('me', { type: 'reel', count: 12 })).toBe(false);
    run.game.act('me', { type: 'cast', power: 0.5 });
    expect(run.game.act('me', { type: 'reel', count: 12 })).toBe(false);
    expect(run.game.act('me', { type: 'caught' })).toBe(false);
    expect(run.game.act('me', { type: 'decide', keep: true })).toBe(false);
    expect(run.caught).toHaveLength(0);
    // ほかの人の操作は受けない。
    expect(run.game.act('stranger', { type: 'cast', power: 1 })).toBe(false);
  });

  it('魚は、すむ深さと遠さに合う種類から出る（浅い所や近い所は小物）', () => {
    for (const species of fishSpecies) {
      expect(species.depth[0]).toBeLessThan(species.depth[1]);
      expect(species.length[0]).toBeLessThan(species.length[1]);
      for (const text of [species.name.ja, species.name.en, species.name.ru]) {
        expect(text.trim()).not.toBe('');
      }
    }
    const shallow = fishSpecies.filter((species) => species.depth[0] < 1);
    expect(shallow.every((species) => species.rarity === 'common')).toBe(true);
    expect(seabedDepth(0)).toBeLessThan(seabedDepth(10));
  });
});
