import { describe, expect, it } from 'vitest';
import { catalog, isTackle, priceOf, tankCapacity, tankExpansionPrice } from '../src/catalog';
import { defaultEconomyConfig, prices } from '../src/economy';
import {
  addCatch,
  baitIds,
  contestWinner,
  depthZoneOf,
  dexSpecies,
  distanceZoneOf,
  emptyScore,
  extraCatches,
  FISHING,
  type Fight,
  type FishingGear,
  FishingPond,
  type FishSpecies,
  fightLimit,
  fishSpecies,
  fishSpeciesById,
  livesAt,
  pickSpecies,
  pullBack,
  reelGain,
  runRate,
  type SeaClock,
  seabedDepth,
  seaClock,
  sizeOf,
  starterGear,
  tackleFrom,
} from '../src/games/fishing';
import { seededRandom } from '../src/random';

/** 時計を手で進める池。乱数は決めた並びで返す。 */
function pond(options: { random?: () => number; gear?: FishingGear; treasure?: boolean } = {}) {
  let now = 1_000_000;
  const game = new FishingPond({
    players: ['me'],
    now: () => now,
    random: options.random ?? seededRandom(37),
    tackle: options.gear ? () => ({ gear: options.gear! }) : undefined,
    treasure: options.treasure === undefined ? undefined : () => options.treasure!,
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

/** その場面になるまで待つ（決まった乱数なので、いつも同じ時間で来る）。 */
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
    // 竿のぶれのぶんだけ前後するが、とどく距離は超えない。
    const far = run.angler().bait!;
    expect(far.x).toBeGreaterThan(starterGear.castDistance * (1 - starterGear.scatter) - 0.01);
    expect(far.x).toBeLessThanOrEqual(starterGear.castDistance);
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
    expect(run.angler().fightEndsAt).toBeGreaterThan(run.game.view().now);
    // 1秒に12回ずつ巻く。
    for (let second = 0; second < 15 && run.angler().phase === 'fight'; second++) {
      run.game.act('me', { type: 'reel', count: 12 });
      run.advance(1000);
    }
    expect(run.angler().phase).toBe('caught');
    expect(run.caught).toHaveLength(1);
    const fish = run.angler().catch!;
    expect(fish.kind).toBe('fish');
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
      run.advance(fightLimit(fish.length) + 1000);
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
});

describe('魚の種類と、出る場所（#34）', () => {
  const summerDay: SeaClock = { time: 'day', season: 'summer' };

  it('魚は40種類以上。名前は3つの言語、大きさ・深さ・距離の幅は正しく、どれもどこかで釣れる', () => {
    expect(dexSpecies.length).toBeGreaterThanOrEqual(40);
    const ids = fishSpecies.map((species) => species.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const species of fishSpecies) {
      expect(species.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      for (const text of [species.name.ja, species.name.en, species.name.ru]) {
        expect(text.trim()).not.toBe('');
      }
      expect(species.length[0]).toBeLessThan(species.length[1]);
      expect(species.depth[0]).toBeLessThan(species.depth[1]);
      expect(species.distance[0]).toBeLessThan(species.distance[1]);
      for (const bait of species.baits) expect(baitIds).toContain(bait);
    }
    for (const species of dexSpecies) {
      // すむ距離のどこかで、底がすむ深さより深い（その魚がいられる水がある）。
      let reachable = false;
      for (let x = species.distance[0]; x <= species.distance[1]; x += 1) {
        if (seabedDepth(x) > species.depth[0]) reachable = true;
      }
      expect(reachable, species.id).toBe(true);
    }
    // どのレア度の魚もいる。はずれ（長靴・空き缶・流木）と宝箱は、図鑑とは別。
    for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const) {
      expect(dexSpecies.some((species) => species.rarity === rarity)).toBe(true);
    }
    expect(extraCatches.map((species) => species.id).sort()).toEqual([
      'boot',
      'can',
      'driftwood',
      'treasure-chest',
    ]);
  });

  it('場所の分け方：近場・中くらい・沖、水面・中層・深場・深海。遠いほど、海の底は深い', () => {
    expect([0, 19, 20, 59, 60].map(distanceZoneOf)).toEqual([
      'near',
      'near',
      'mid',
      'mid',
      'offshore',
    ]);
    expect([0, 2.9, 3, 9.9, 10, 29, 30].map(depthZoneOf)).toEqual([
      'surface',
      'surface',
      'middle',
      'middle',
      'deep',
      'deep',
      'abyss',
    ]);
    expect(seabedDepth(0)).toBeLessThan(3);
    expect(seabedDepth(20)).toBeGreaterThan(8);
    expect(seabedDepth(60)).toBeGreaterThan(25);
    expect(seabedDepth(200)).toBeGreaterThan(100);
  });

  it('近くて浅い所ではふつうの魚が多く、遠い所・深い所ではレアが出やすい（乱数を固定）', () => {
    const random = seededRandom(34);
    const shares = (x: number, y: number) => {
      const counts = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
      const total = 4000;
      for (let index = 0; index < total; index++) {
        const species = pickSpecies({ x, y, clock: summerDay, bait: 'worm' }, random)!;
        counts[species.rarity] += 1;
      }
      return {
        common: counts.common / total,
        rarer: (counts.rare + counts.epic + counts.legendary) / total,
        epic: (counts.epic + counts.legendary) / total,
      };
    };
    const shallow = shares(5, 2);
    const deep = shares(45, 20);
    const abyss = shares(150, 60);
    expect(shallow.common).toBeGreaterThan(0.6);
    expect(shallow.rarer).toBeLessThan(0.1);
    expect(deep.common).toBeLessThan(0.1);
    expect(deep.rarer).toBeGreaterThan(0.4);
    expect(deep.rarer).toBeGreaterThan(shallow.rarer * 5);
    // 沖の深海では、エピックや伝説にも会える。
    expect(abyss.epic).toBeGreaterThan(shallow.epic);
    expect(abyss.epic).toBeGreaterThan(0.2);
  });

  it('時間帯と季節で、出る魚が変わる', () => {
    const rockfish = fishSpeciesById('rockfish')!;
    expect(livesAt(rockfish, 5, 3, { time: 'night', season: 'winter' })).toBe(true);
    expect(livesAt(rockfish, 5, 3, { time: 'day', season: 'winter' })).toBe(false);
    const grunt = fishSpeciesById('grunt')!;
    expect(livesAt(grunt, 30, 10, summerDay)).toBe(true);
    expect(livesAt(grunt, 30, 10, { time: 'day', season: 'winter' })).toBe(false);
    // はずれは、泳いで寄ってくる魚としては出ない（海の底に落ちている）。
    expect(livesAt(fishSpeciesById('boot')!, 5, 2, summerDay)).toBe(false);
    // 日本時間で、7月1日の21時は、夏の夜。
    expect(seaClock(Date.UTC(2026, 6, 1, 12))).toEqual({ time: 'night', season: 'summer' });
    expect(seaClock(Date.UTC(2026, 0, 10, 21))).toEqual({ time: 'morning', season: 'winter' });
  });

  it('好きなエサを付けていると、その魚が寄ってきやすい', () => {
    const count = (bait: 'worm' | 'shrimp') => {
      const random = seededRandom(5);
      let sardines = 0;
      for (let index = 0; index < 3000; index++) {
        const species = pickSpecies({ x: 5, y: 2, clock: summerDay, bait }, random);
        if (species?.id === 'sardine') sardines += 1;
      }
      return sardines;
    };
    // イワシはオキアミ（shrimp）が好き。
    expect(count('shrimp')).toBeGreaterThan(count('worm') * 1.4);
  });

  it('大きさは種類ごとの幅の中で、小さめが多く、大物はまれ', () => {
    const random = seededRandom(11);
    const species = fishSpeciesById('red-seabream')!;
    const [min, max] = species.length;
    const sizes = Array.from({ length: 2000 }, () => sizeOf(species, random));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(min);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(max);
    const big = sizes.filter((size) => size >= min + (max - min) * 0.9).length / sizes.length;
    expect(big).toBeGreaterThan(0.01);
    expect(big).toBeLessThan(0.1);
  });

  /** 1秒に clicks 回巻く人と、ひっぱり合いをする。にげられたら true。 */
  function fightOnce(
    species: FishSpecies,
    length: number,
    clicks: number,
    random: () => number,
  ): { escaped: boolean; ms: number } {
    const fight: Fight = { progress: FISHING.fightStart, elapsed: 0, runUntil: 0 };
    const gain = reelGain(starterGear, species, length);
    let owed = 0;
    while (fight.progress > 0 && fight.progress < 1 && fight.elapsed <= fightLimit(length)) {
      pullBack(fight, species, length, 100, random);
      owed += clicks / 10;
      while (owed >= 1) {
        fight.progress += gain;
        owed -= 1;
      }
    }
    return { escaped: fight.progress < 1, ms: fight.elapsed };
  }

  it('速い魚ほど、ひっぱり合いで急に走って、にげやすい', () => {
    const base = fishSpeciesById('horse-mackerel')!;
    const slow = { ...base, speed: 0.8 };
    const fast = { ...base, speed: 2.4 };
    expect(runRate(slow)).toBe(0);
    expect(runRate(fast)).toBeGreaterThan(0);
    const escapes = (species: FishSpecies) => {
      const random = seededRandom(7);
      let lost = 0;
      for (let trial = 0; trial < 200; trial++) {
        // 1秒に2〜3回しか巻かない、のんびりした人。
        if (fightOnce(species, 30, 2.5, random).escaped) lost += 1;
      }
      return lost;
    };
    expect(escapes(fast)).toBeGreaterThan(escapes(slow) + 40);
  });

  it('大きい魚ほど、巻き上げるのに時間がかかる', () => {
    const species = fishSpeciesById('black-seabream')!;
    const small = fightOnce(species, 25, 12, seededRandom(1));
    const large = fightOnce(species, 55, 12, seededRandom(1));
    expect(small.escaped).toBe(false);
    expect(large.escaped).toBe(false);
    expect(large.ms).toBeGreaterThan(small.ms * 1.3);
    // 種類をまたいでも、長いほど1回で巻ける量は少ない。
    const goby = fishSpeciesById('goby')!;
    const tuna = fishSpeciesById('bluefin-tuna')!;
    expect(reelGain(starterGear, tuna, 200)).toBeLessThan(reelGain(starterGear, goby, 10) / 2);
  });
});

describe('海の底の物（#34）', () => {
  /** 最初に物を落とす乱数（いつも小さい値を返す）。 */
  const low = () => 0.01;

  function steerTo(run: ReturnType<typeof pond>, target: { x: number; y: number }): void {
    for (let step = 0; step < 100 && run.angler().phase !== 'fight'; step++) {
      const bait = run.angler().bait!;
      const dx = Math.sign(target.x - bait.x);
      const dy = Math.sign(target.y - bait.y);
      run.game.act('me', { type: 'move', dx, dy });
      run.advance(100);
    }
    run.game.act('me', { type: 'move', dx: 0, dy: 0 });
  }

  it('エサを海の底の長靴に引きずると引っかかり、巻き上げると「はずれ」が釣れる', () => {
    const run = pond({ random: low, treasure: false });
    run.game.act('me', { type: 'cast', power: 0.3 });
    run.advance(200);
    const boot = run.game.view().fish.find((fish) => fish.species === 'boot');
    expect(boot).toBeDefined();
    expect(run.game.view().fish.some((fish) => fish.species === 'treasure-chest')).toBe(false);
    steerTo(run, boot!);
    expect(run.angler().phase).toBe('fight');
    for (let second = 0; second < 15 && run.angler().phase === 'fight'; second++) {
      run.game.act('me', { type: 'reel', count: 12 });
      run.advance(1000);
    }
    expect(run.angler().phase).toBe('caught');
    expect(run.angler().catch).toMatchObject({ species: 'boot', kind: 'junk' });
    // はずれは、とっておくか選べない。
    run.game.setCatch('me', { id: 'c1', first: true, coins: 0 });
    expect(run.game.act('me', { type: 'decide', keep: true })).toBe(false);
    expect(run.game.act('me', { type: 'again' })).toBe(true);
  });

  it('宝箱は、その日まだ見つけていない人にだけ出る', () => {
    const lucky = pond({ random: low, treasure: true });
    lucky.game.act('me', { type: 'cast', power: 0.3 });
    lucky.advance(200);
    expect(lucky.game.view().fish.some((fish) => fish.species === 'treasure-chest')).toBe(true);
    // 宝箱を見つける係がない（または今日はもう見つけた）ときは、出ない。
    const plain = pond({ random: low });
    plain.game.act('me', { type: 'cast', power: 0.3 });
    plain.advance(200);
    expect(plain.game.view().fish.some((fish) => fish.species === 'treasure-chest')).toBe(false);
  });
});

describe('サーバーの係の性質', () => {
  it('釣果の記録（初めて・家族の記録・宝箱の中身）を、あとから画面に届ける', () => {
    const run = pond();
    run.game.act('me', { type: 'cast', power: 0.3 });
    waitFor(run, 'bite');
    run.game.act('me', { type: 'hook' });
    for (let second = 0; second < 15 && run.angler().phase === 'fight'; second++) {
      run.game.act('me', { type: 'reel', count: 12 });
      run.advance(1000);
    }
    expect(run.angler().catch?.id).toBeNull();
    run.game.setCatch('me', { id: 'c9', first: true, coins: 10, record: true });
    expect(run.angler().catch).toMatchObject({ id: 'c9', first: true, coins: 10, record: true });
    expect(run.game.act('me', { type: 'decide', keep: true })).toBe(true);
    expect(run.angler().catch?.kept).toBe(true);
  });
});

describe('釣り道具とエサ（#35）', () => {
  /** 力いっぱい投げて、底（または糸の長さ）まで沈める。 */
  function castAndSink(gear: FishingGear): { x: number; y: number } {
    const run = pond({ gear });
    run.game.act('me', { type: 'cast', power: 1 });
    let deepest = { x: 0, y: 0 };
    for (let step = 0; step < 300; step++) {
      const bait = run.angler().bait;
      if (!bait || !['sinking', 'search'].includes(run.angler().phase)) break;
      if (bait.y >= deepest.y) deepest = { ...bait };
      run.advance(100);
    }
    return deepest;
  }

  it('最初の道具では深場や遠くへとどかず、道具を良くするととどく', () => {
    const starter = castAndSink(starterGear);
    expect(distanceZoneOf(starter.x)).toBe('near');
    expect(depthZoneOf(starter.y)).not.toBe('deep');
    expect(starter.y).toBeLessThanOrEqual(starterGear.maxDepth);

    const best = tackleFrom({
      rod: 'rod-pro',
      line: 'line-deep',
      sinker: 'sinker-deep',
      reel: 'reel-pro',
    }).gear;
    const far = castAndSink(best);
    expect(distanceZoneOf(far.x)).toBe('mid');
    expect(far.x).toBeGreaterThan(50);
    expect(['deep', 'abyss']).toContain(depthZoneOf(far.y));
    // 沖（60m〜）は、ボート（#36）か、景品の金の竿で。
    const gold = tackleFrom({ rod: 'rod-gold', line: 'line-deep' }).gear;
    expect(distanceZoneOf(castAndSink(gold).x)).toBe('offshore');
    for (const item of catalog) {
      if (isTackle(item) && !item.prizeOnly && item.tackle.stats.castDistance) {
        expect(item.tackle.stats.castDistance).toBeLessThan(60);
      }
    }
  });

  it('リールを変えると、エサの速さと1クリックの強さが変わる', () => {
    const reel = tackleFrom({ reel: 'reel-power' }).gear;
    expect(reel.reelSpeed).toBeGreaterThan(starterGear.reelSpeed);
    expect(reel.clickPower).toBe(1.5);
    const species = fishSpeciesById('horse-mackerel')!;
    expect(reelGain(reel, species, 30)).toBeCloseTo(reelGain(starterGear, species, 30) * 1.5, 8);
    // 同じ1秒でも、エサが遠くまで動く。
    const moved = (gear: FishingGear) => {
      const run = pond({ gear });
      run.game.act('me', { type: 'cast', power: 0.5 });
      run.advance(300);
      const before = run.angler().bait!.x;
      run.game.act('me', { type: 'move', dx: -1, dy: 0 });
      run.advance(1000);
      return before - run.angler().bait!.x;
    };
    expect(moved(reel)).toBeGreaterThan(moved(starterGear) * 1.5);
  });

  it('糸がじょうぶなほど、魚に走られても引かれにくい', () => {
    const species = { ...fishSpeciesById('mackerel')!, speed: 2.5 };
    const running = (lineStrength: number) => {
      const fight: Fight = { progress: 0.5, elapsed: 0, runUntil: 5000 };
      return pullBack(fight, species, 40, 100, () => 0.5, lineStrength);
    };
    expect(running(1.7)).toBeLessThan(running(1));
  });

  it('エサ：持っていなければ、ただのミミズ（寄りにくい）。寄りやすいエサほど、めずらしい魚が来る', () => {
    expect(tackleFrom({})).toMatchObject({ bait: 'worm', lure: 0.8 });
    expect(tackleFrom({ bait: 'bait-squid' })).toMatchObject({ bait: 'squid', lure: 1.6 });
    expect(tackleFrom({ bait: 'bait-sakura-shrimp' })).toMatchObject({
      bait: 'shrimp',
      season: 'spring',
    });
    // 場所に合わない品（竿の場所にエサなど）は、使わない。
    expect(tackleFrom({ rod: 'bait-worm' }).gear).toEqual(starterGear);
    const rare = (lure: number) => {
      const random = seededRandom(3);
      let count = 0;
      for (let index = 0; index < 3000; index++) {
        const species = pickSpecies(
          { x: 30, y: 12, clock: { time: 'day', season: 'summer' }, bait: 'shrimp', lure },
          random,
        );
        if (species && species.rarity !== 'common' && species.rarity !== 'uncommon') count += 1;
      }
      return count;
    };
    expect(rare(1.8)).toBeGreaterThan(rare(0.8));
  });

  it('道具は段階ごとの値段でお店に並び、値段の倍率は釣り道具の倍率を使う', () => {
    const tackle = catalog.filter(isTackle);
    expect(tackle.length).toBeGreaterThanOrEqual(16);
    const doubled = {
      ...defaultEconomyConfig,
      priceScale: { ...defaultEconomyConfig.priceScale, tackle: 200 },
    };
    for (const item of tackle) {
      if (item.prizeOnly) {
        expect(item.price).toBeNull();
        continue;
      }
      expect(item.price).toBe(prices.tackleTiers[item.tackle.tier - 1]);
      expect(priceOf(item, doubled)).toBe(item.price! * 2);
    }
  });
});

describe('みんなで沖へ（#36）', () => {
  /** 2人（a と b）の池。道具は2人とも同じ。 */
  function crew(gear: FishingGear = starterGear, seed = 36) {
    let now = 1_000_000;
    const game = new FishingPond({
      players: ['a'],
      now: () => now,
      random: seededRandom(seed),
      tackle: () => ({ gear }),
    });
    const caught: { user: string; helpers: string[] }[] = [];
    game.onCatch = (user, fish) => caught.push({ user, helpers: fish.helpers });
    return {
      game,
      caught,
      advance(ms: number) {
        for (let left = ms; left > 0; left -= 100) {
          now += Math.min(100, left);
          game.tick();
        }
      },
      angler: (id: string) => game.view().anglers.find((entry) => entry.id === id)!,
    };
  }

  it('あとから入った人も釣る人になり、1人のときはボートを出せない', () => {
    const run = crew();
    expect(run.game.launchBoat()).toBe(false);
    expect(run.game.addAngler('b', { gear: starterGear })).toBe(true);
    expect(run.game.addAngler('b')).toBe(false);
    expect(run.game.view().anglers.map((angler) => angler.id)).toEqual(['a', 'b']);
    expect(run.game.launchBoat()).toBe(true);
    const boat = run.game.view().boat!;
    expect(distanceZoneOf(boat.x)).toBe('offshore');
  });

  it('ボートからは、岸からとどかない沖にエサを垂らせる。1人になったら岸に戻る', () => {
    const run = crew();
    run.game.addAngler('b');
    run.game.launchBoat();
    const boat = run.game.view().boat!;
    run.game.act('a', { type: 'cast', power: 1 });
    const bait = run.angler('a').bait!;
    expect(bait.x).toBeCloseTo(boat.x + FISHING.boatDrop, 5);
    expect(distanceZoneOf(bait.x)).toBe('offshore');
    // ボートのまわりより遠くへは動かせない。
    run.game.act('a', { type: 'move', dx: 1, dy: 0 });
    run.advance(20_000);
    const moved = run.angler('a').bait;
    if (moved) expect(moved.x).toBeLessThanOrEqual(boat.x + FISHING.boatRange);
    // b が出ていくと、1人になるので岸に戻り、みんな投げる前にもどる。
    run.game.removeAngler('b');
    expect(run.game.view().boat).toBeNull();
    expect(run.angler('a')).toMatchObject({ phase: 'ready', bait: null });
  });

  /** 大物がかかるまで、投げてアワセる（決まった乱数なので、毎回同じ魚）。 */
  function hookBig(run: ReturnType<typeof crew>): boolean {
    for (let attempt = 0; attempt < 30; attempt++) {
      if (run.angler('a').phase !== 'ready') run.game.act('a', { type: 'again' });
      run.game.act('a', { type: 'cast', power: 0.5 });
      for (let waited = 0; waited < 60_000 && run.angler('a').phase !== 'bite'; waited += 100) {
        run.advance(100);
        if (['missed', 'ready'].includes(run.angler('a').phase)) break;
      }
      if (run.angler('a').phase !== 'bite') {
        run.advance(FISHING.restMs + 200);
        continue;
      }
      run.game.act('a', { type: 'hook' });
      if (run.angler('a').big) return true;
      // 大物でなければ、にがして、もう一度。
      run.advance(fightLimit(200) + 1000);
    }
    return false;
  }

  /** a だけで巻く（help なら b も手伝う）。釣れるまでの時間と、釣れたか。 */
  function reel(run: ReturnType<typeof crew>, help: boolean): { landed: boolean; ms: number } {
    let ms = 0;
    while (run.angler('a').phase === 'fight' && ms < 60_000) {
      run.game.act('a', { type: 'reel', count: 12 });
      if (help) run.game.act('b', { type: 'help', target: 'a', count: 12 });
      run.advance(1000);
      ms += 1000;
    }
    return { landed: run.angler('a').phase === 'caught', ms };
  }

  it('大物がかかると、ほかの人が手伝える。手伝うと1人のときより早く釣れ、魚は針にかけた人のもの', () => {
    const deep = tackleFrom({ line: 'line-deep', sinker: 'sinker-deep' }).gear;
    const make = () => {
      const run = crew(deep);
      run.game.addAngler('b', { gear: deep });
      run.game.launchBoat();
      return run;
    };
    const alone = make();
    const together = make();
    expect(hookBig(alone)).toBe(true);
    expect(hookBig(together)).toBe(true);
    // 同じ乱数・同じ操作なので、2つの池で同じ大物がかかっている。
    expect(together.angler('a').progress).toBeCloseTo(alone.angler('a').progress, 8);
    // 大物でなければ、手伝えない（自分を手伝うこともできない）。
    expect(together.game.act('a', { type: 'help', target: 'a', count: 5 })).toBe(false);

    const solo = reel(alone, false);
    const helped = reel(together, true);
    expect(helped.landed).toBe(true);
    if (solo.landed) expect(helped.ms).toBeLessThan(solo.ms);
    expect(together.caught.at(-1)).toEqual({ user: 'a', helpers: ['b'] });
  });

  it('手伝えるのは、大物とひっぱり合っている人だけ', () => {
    const run = crew();
    run.game.addAngler('b');
    run.game.act('a', { type: 'cast', power: 0.3 });
    expect(run.game.act('b', { type: 'help', target: 'a', count: 5 })).toBe(false);
    expect(run.game.act('b', { type: 'help', target: 'nobody', count: 5 })).toBe(false);
  });
});

describe('みんなの水槽（#37）', () => {
  it('飾れるのは最初5匹、拡張1つで1匹ふえて最大10匹。拡張は買うたびに値段が上がる', () => {
    expect(tankCapacity(0)).toBe(5);
    expect(tankCapacity(1)).toBe(6);
    expect(tankCapacity(99)).toBe(10);
    const steps = [0, 1, 2, 3, 4].map(tankExpansionPrice);
    expect(steps).toEqual([...prices.tankExpansions]);
    expect([...steps].sort((a, b) => a! - b!)).toEqual(steps);
    expect(tankExpansionPrice(5)).toBeNull();
    expect(catalog.find((item) => item.id === 'aquarium-slot')).toMatchObject({
      kind: 'aquarium-slot',
      stackable: true,
      giftable: false,
    });
  });
});

describe('釣りの勝負（#41）', () => {
  it('重さの合計で勝ち負けを決め、同じなら、いちばん長い魚で決める。それも同じなら引き分け', () => {
    const light = addCatch(emptyScore(), { weight: 300, length: 20 });
    const heavy = addCatch(addCatch(emptyScore(), { weight: 200, length: 18 }), {
      weight: 250,
      length: 22,
    });
    expect(heavy).toEqual({ weight: 450, count: 2, biggest: 22 });
    expect(contestWinner({ a: light, b: heavy })).toBe('b');
    const longer = addCatch(emptyScore(), { weight: 450, length: 40 });
    expect(contestWinner({ a: longer, b: heavy })).toBe('a');
    expect(contestWinner({ a: heavy, b: { ...heavy } })).toBeNull();
    expect(contestWinner({ a: emptyScore(), b: emptyScore() })).toBeNull();
    expect(contestWinner({})).toBeNull();
  });
});
