import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EMERGENCY_SPEED,
  FLOOR,
  HULL,
  NET_COOLDOWN,
  OXYGEN,
  ROCK_PASS,
  SHARK_POINTS,
  SPREAD_X,
  SUB_RADIUS,
  SUB_UPGRADE_KINDS,
  SUB_UPGRADES,
  SubdiveRun,
  species,
  VIEW_H,
  WORLD_W,
} from '../src/games/subdive.js';

/** 決まった乱数（毎回同じ）。 */
function seeded(seed = 1): () => number {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function run(seed = 1): SubdiveRun {
  const game = new SubdiveRun({
    players: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
    random: seeded(seed),
  });
  game.quiet();
  return game;
}

function steps(game: SubdiveRun, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.05) game.step(0.05);
}

describe('潜水艇', () => {
  it('2人が海面の近くから始まる', () => {
    const game = run();
    const state = game.view();
    expect(state.status).toBe('playing');
    expect(state.subs.map((sub) => sub.id)).toEqual(['a', 'b']);
    expect(state.subs.every((sub) => sub.hull === HULL && sub.y < 3)).toBe(true);
    // 海の底に宝箱。
    expect(state.items.some((item) => item[1] === 'treasure' && item[3] > FLOOR - 5)).toBe(true);
  });

  it('操作の向きへ進み、海のはばと海面の外へは出ない', () => {
    const game = run();
    game.steer('a', 0, 1);
    steps(game, 2);
    expect(game.sub('a')!.y).toBeGreaterThan(8);
    game.steer('a', -1, -1);
    game.steer('b', -1, -1);
    steps(game, 10);
    expect(game.sub('a')!.x).toBeGreaterThan(0);
    expect(game.sub('a')!.y).toBeGreaterThan(0);
    // 大きすぎる値は、1 にそろえる。
    game.steer('a', 50, 0);
    expect(Math.hypot(game.sub('a')!.input.x, game.sub('a')!.input.y)).toBeLessThanOrEqual(1);
  });

  it('2人は画面の外まで離れられない', () => {
    const game = run();
    game.steer('a', -1, 0);
    game.steer('b', 1, 0);
    steps(game, 8);
    const gap = Math.abs(game.sub('a')!.x - game.sub('b')!.x);
    expect(gap).toBeLessThanOrEqual(SPREAD_X + 0.01);
    expect(WORLD_W).toBeGreaterThan(SPREAD_X);
    game.steer('a', 0, 1);
    game.steer('b', 0, 0);
    steps(game, 10);
    expect(Math.abs(game.sub('a')!.y - game.sub('b')!.y)).toBeLessThan(30);
  });

  it('網を投げて、小さな魚をとる。投げたあとは少し待つ', () => {
    const game = run();
    const a = game.sub('a')!;
    game.place('fish', 'goby', a.x + 5, a.y);
    expect(game.throwNet('a', 1, 0)).toBe(true);
    expect(game.throwNet('a', 1, 0)).toBe(false);
    steps(game, 1);
    const state = game.view();
    expect(state.fish).toHaveLength(0);
    expect(state.catches).toEqual([{ species: 'goby', by: ['a'], points: 10 }]);
    expect(state.score).toBe(10);
    expect(state.events.some((event) => event.k === 'catch')).toBe(true);
    steps(game, NET_COOLDOWN);
    expect(game.throwNet('a', 1, 0)).toBe(true);
  });

  it('大物は網2回、巨大なものは2人の網が要る', () => {
    const game = run();
    const a = game.sub('a')!;
    game.place('fish', 'tuna', a.x + 6, a.y + 1);
    game.throwNet('a', 1, 0);
    steps(game, 1);
    expect(game.view().fish).toHaveLength(1);
    game.throwNet('a', 1, 0);
    steps(game, 1);
    expect(game.view().catches.map((c) => c.species)).toEqual(['tuna']);

    const squid = game.place('fish', 'giant-squid', a.x + 7, a.y + 1);
    for (let i = 0; i < 3; i++) {
      game.throwNet('a', 1, 0);
      steps(game, 1);
    }
    expect(game.view().fish.some((f) => f[0] === squid)).toBe(true);
    // 網はいつも向いている方へ飛ぶので、b は右を向いてから投げる。
    const b = game.sub('b')!;
    b.x = a.x + 1;
    b.y = a.y + 1;
    b.face = 1;
    game.throwNet('b', 0, 0);
    steps(game, 1);
    const last = game.view().catches.at(-1)!;
    expect(last.species).toBe('giant-squid');
    expect(last.by.sort()).toEqual(['a', 'b']);
  });

  it('じゃまものに当たると船体が壊れ、少しのあいだ無敵になる', () => {
    const game = run();
    steps(game, 2.5);
    const a = game.sub('a')!;
    game.place('jelly', 'jelly', a.x, a.y);
    game.step(0.05);
    expect(a.hull).toBe(HULL - 8);
    game.step(0.05);
    expect(a.hull).toBe(HULL - 8);
    expect(game.view().events.some((event) => event.k === 'hit')).toBe(true);
  });

  it('サメは気づくと、ためてから突進してくる', () => {
    const game = run();
    steps(game, 2.5);
    const a = game.sub('a')!;
    game.place('shark', 'shark', a.x - 10, a.y);
    steps(game, 0.5);
    // ためている（まだ当たらない）。
    expect(game.view().hazards[0]?.[5]).toBe('windup');
    steps(game, 1.5);
    expect(a.hull).toBeLessThan(HULL);
  });

  it('電気クラゲは、ビリビリのときは遠くまでとどく', () => {
    const game = run();
    steps(game, 2.5);
    const a = game.sub('a')!;
    game.place('shock', 'shock', a.x + 3.5, a.y);
    game.steer('a', 0, 0);
    steps(game, 4);
    expect(a.hull).toBeLessThan(HULL);
  });

  it('どちらかの船体が壊れきると、2人とも終わり（ゲームオーバー）', () => {
    const game = run();
    let finished = false;
    game.onFinish = () => {
      finished = true;
    };
    steps(game, 2.5);
    const a = game.sub('a')!;
    a.hull = 5;
    game.place('jelly', 'jelly', a.x, a.y);
    game.step(0.05);
    const state = game.view();
    expect(state.status).toBe('over');
    expect(state.result).toBe('broken');
    expect(finished).toBe(true);
    // 終わったら、もう動かない。
    expect(game.tick(1000)).toBe(false);
  });

  it('2人そろって海面へ戻ると帰還で、点におまけがつく', () => {
    const game = run();
    const a = game.sub('a')!;
    game.place('fish', 'goby', a.x + 5, a.y);
    game.throwNet('a', 1, 0);
    steps(game, 1);
    game.steer('a', 0, 1);
    game.steer('b', 0, 1);
    steps(game, 4);
    game.steer('a', 0, -1);
    game.steer('b', 0, -1);
    steps(game, 6);
    const state = game.view();
    expect(state.result).toBe('returned');
    expect(state.finalScore).toBe(12);
  });

  it('遊んでいる人が出ていくと終わる', () => {
    const game = run();
    game.leave('b');
    expect(game.view().result).toBe('left');
  });

  it('出る魚の表：深さの幅が正しく、深いほど点が高い', () => {
    for (const entry of species) expect(entry.depth[0]).toBeLessThan(entry.depth[1]);
    const shallow = species.filter((entry) => entry.depth[1] <= 60);
    const deep = species.filter((entry) => entry.depth[0] >= 400);
    const mean = (list: typeof species) => list.reduce((sum, e) => sum + e.points, 0) / list.length;
    expect(mean(deep)).toBeGreaterThan(mean(shallow) * 10);
  });

  it('時間で進むと、まわりに魚とじゃまものが出てくる（深いほど、じゃまものが多い）', () => {
    const game = new SubdiveRun({
      players: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      random: seeded(3),
    });
    let now = 0;
    for (let i = 0; i < 100; i++) {
      now += 100;
      game.tick(now);
    }
    const shallow = game.view();
    expect(shallow.fish.length).toBeGreaterThan(3);
    for (const sub of game.subs) {
      sub.y = 600;
      sub.hull = 10000;
    }
    for (let i = 0; i < 200; i++) {
      now += 100;
      game.tick(now);
    }
    expect(game.view().hazards.length).toBeGreaterThan(shallow.hazards.length);
  });

  it('酸素：潜ると減り、ぶつかっても減り、海面でもどる。はじめは60秒', () => {
    const game = run();
    const a = game.sub('a')!;
    expect(a.oxygen).toBe(OXYGEN);
    expect(game.view().subs[0]!.oxygenMax).toBe(60);
    game.steer('a', 0, 1);
    game.steer('b', 0, 1);
    steps(game, 1.5);
    game.steer('a', 0, 0);
    game.steer('b', 0, 0);
    steps(game, 2);
    expect(a.oxygen).toBeLessThan(OXYGEN - 3);
    expect(a.oxygen).toBeGreaterThan(OXYGEN - 4);
    const before = a.oxygen;
    a.invulnerable = 0;
    game.place('jelly', 'jelly', a.x, a.y);
    game.step(0.05);
    expect(a.oxygen).toBeLessThan(before - 2);
    // 海面へもどると、すぐいっぱいになる。
    game.steer('a', 0, -1);
    game.steer('b', 0, -1);
    steps(game, 6);
    expect(game.view().status).toBe('playing');
    expect(a.oxygen).toBe(OXYGEN);
  });

  it('酸素がなくなると緊急浮上：操作と網がきかず、速く海面へ上がり、着いたら元にもどる', () => {
    const game = run();
    for (const sub of game.subs) {
      sub.y = 30;
      sub.deepest = 30;
    }
    const a = game.sub('a')!;
    a.oxygen = 0.04;
    game.step(0.05);
    expect(a.emergency).toBe(true);
    expect(game.view().subs[0]!.emergency).toBe(true);
    expect(game.view().events.some((e) => e.k === 'emergency' && e.who === 'a')).toBe(true);
    expect(game.throwNet('a', 1, 0)).toBe(false);
    game.steer('a', 0, 1);
    steps(game, 0.5);
    expect(a.y).toBeLessThan(30 - EMERGENCY_SPEED * 0.2);
    // ぶつかっても傷つかない。
    game.place('jelly', 'jelly', a.x, a.y);
    const hull = a.hull;
    a.invulnerable = 0;
    game.step(0.05);
    expect(a.hull).toBe(hull);
    steps(game, 3);
    expect(a.y).toBeLessThan(1.6);
    expect(a.emergency).toBe(false);
    expect(a.oxygen).toBeGreaterThan(10);
  });

  it('強化：段階は表の中にそろえ、潜る前だけ変えられる', () => {
    const game = run();
    expect(game.loadout('a', { hull: 99, armor: -3, tank: 2.7, engine: 'x', net: 1 })).toBe(true);
    const a = game.sub('a')!;
    expect(a.levels).toEqual({ hull: 4, armor: 0, tank: 2, engine: 0, net: 1 });
    expect(a.hullMax).toBe(250);
    expect(a.hull).toBe(250);
    expect(a.oxygenMax).toBe(120);
    expect(a.oxygen).toBe(120);
    const view = game.view().subs[0]!;
    expect(view.lv).toEqual([4, 0, 2, 0, 1]);
    expect(view.hullMax).toBe(250);
    expect(game.loadout('nobody', {})).toBe(false);
    // 強い装甲は、傷を小さくする。
    game.loadout('b', { armor: 3, engine: 3 });
    const b = game.sub('b')!;
    expect(b.speed).toBe(11.5);
    steps(game, 2.5);
    game.place('jelly', 'jelly', b.x, b.y);
    game.step(0.05);
    expect(b.hull).toBe(HULL - Math.round(8 * 0.55));
    // 潜ったあとは変えられない。
    game.steer('a', 0, 1);
    steps(game, 2);
    expect(game.loadout('a', { hull: 0, tank: 5 })).toBe(false);
    expect(a.oxygenMax).toBe(120);
  });

  it('強化の表は、釣りのお店（upgrades.json）と同じ', () => {
    const shop = JSON.parse(
      readFileSync(new URL('../../../games/deep-line/data/upgrades.json', import.meta.url), 'utf8'),
    ) as Record<string, { levels: number[]; prices: number[] }>;
    for (const kind of SUB_UPGRADE_KINDS) {
      expect(shop[`sub_${kind}`]?.levels).toEqual([...SUB_UPGRADES[kind]]);
      expect(shop[`sub_${kind}`]?.prices).toHaveLength(SUB_UPGRADES[kind].length);
    }
  });

  it('網は、いつも潜水艇の向いている方へ飛ぶ', () => {
    const game = run();
    const a = game.sub('a')!;
    a.face = 1;
    game.throwNet('a', -1, 1);
    game.step(0.1);
    const net = game.view().nets[0]!;
    expect(net[2]).toBeGreaterThan(a.x);
    expect(net[3]).toBeCloseTo(a.y, 1);
    a.face = -1;
    a.cooldown = 0;
    game.throwNet('a', 1, 0);
    game.step(0.1);
    expect(game.view().nets.at(-1)![2]).toBeLessThan(a.x);
  });

  it('岩：中層から下にあり、縦は画面の1.5倍以上。どの深さにも2人で通れる道がある', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const game = run(seed);
      expect(game.rocks.length).toBeGreaterThan(5);
      for (const rock of game.rocks) {
        expect(rock.h).toBeGreaterThanOrEqual(VIEW_H * 1.5);
        expect(rock.y).toBeGreaterThanOrEqual(55);
        expect(rock.y + rock.h).toBeLessThan(FLOOR - 10);
      }
      for (let y = 0; y < FLOOR; y += 0.5) {
        let best = 0;
        let run = 0;
        for (let x = 0; x <= WORLD_W; x += 0.25) {
          run = game.solidAt(x, y) ? 0 : run + 0.25;
          best = Math.max(best, run);
        }
        expect(best).toBeGreaterThanOrEqual(ROCK_PASS - 0.5);
      }
    }
    // 全部の場所を総当たりで調べるので、混んだ機械では5秒を超える。
  }, 30_000);

  it('潜水艇は岩を通りぬけられない。洞窟のトンネルからは中へ入れる', () => {
    const game = run(2);
    const rock = game.rocks.find((r) => r.caves.length > 0)!;
    expect(rock).toBeDefined();
    const a = game.sub('a')!;
    const b = game.sub('b')!;
    // 上から岩へ向かって潜る。
    const x = rock.x + (rock.open === 1 ? 2 : rock.w - 2);
    for (const sub of game.subs) {
      sub.x = x;
      sub.y = rock.y - 4;
      sub.deepest = sub.y;
      sub.oxygen = 999;
    }
    game.steer('a', 0, 1);
    game.steer('b', 0, 1);
    steps(game, 3);
    expect(a.y + SUB_RADIUS).toBeLessThanOrEqual(rock.y + 0.01);
    expect(game.blocked(a.x, a.y, SUB_RADIUS)).toBe(false);
    // トンネルの前から、入口の向きと反対へ進むと、部屋まで入れる。
    const [room, tunnel] = rock.caves as [(typeof rock.caves)[0], (typeof rock.caves)[0]];
    for (const sub of [a, b]) {
      sub.x = rock.open === 1 ? rock.x + rock.w + 3 : rock.x - 3;
      sub.y = tunnel.y + tunnel.h / 2;
    }
    game.steer('a', -rock.open, 0);
    game.steer('b', -rock.open, 0);
    steps(game, 6);
    expect(game.caveAt(a.x, a.y)).toBe(rock);
    expect(a.x).toBeGreaterThan(room.x - 0.1);
    expect(a.x).toBeLessThan(room.x + room.w + 0.1);
    for (const sub of [a, b]) expect(game.blocked(sub.x, sub.y, SUB_RADIUS)).toBe(false);
    const view = game.view();
    expect(view.rocks.some((r) => r[0] === rock.n && r.length === 13)).toBe(true);
  });

  it('洞窟の鉱石は、さわってもとれず、網でとる', () => {
    const game = run();
    const a = game.sub('a')!;
    a.face = 1;
    const ore = game.place('ore', 'ore-gold', a.x, a.y);
    steps(game, 0.5);
    expect(game.view().items.some((item) => item[0] === ore)).toBe(true);
    // うしろへどかして、前に置いた鉱石へ網を投げる。
    const behind = game.view().items.find((item) => item[0] === ore)!;
    expect(behind).toBeDefined();
    a.x = behind[2] + 4;
    game.place('ore', 'ore-gold', a.x + 6, a.y);
    game.throwNet('a', 0, 0);
    steps(game, 1);
    const state = game.view();
    expect(state.catches.map((c) => c.species)).toEqual(['ore-gold']);
    expect(state.score).toBe(400);
    expect(state.items.some((item) => item[0] === ore)).toBe(true);
  });

  it('近くへ来た洞窟には、鉱石が入る', () => {
    const game = new SubdiveRun({
      players: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      random: seeded(4),
    });
    const rock = game.rocks.find((r) => r.caves.length > 0)!;
    for (const sub of game.subs) {
      sub.x = rock.open === 1 ? WORLD_W - 4 : 4;
      sub.y = rock.y + rock.h / 2;
      sub.oxygen = 999;
    }
    let now = 0;
    for (let i = 0; i < 10; i++) {
      now += 100;
      game.tick(now);
    }
    const room = rock.caves[0]!;
    const inRoom = game
      .view()
      .items.filter(
        (item) =>
          item[1].startsWith('ore-') &&
          item[2] >= room.x &&
          item[2] <= room.x + room.w &&
          item[3] >= room.y &&
          item[3] <= room.y + room.h,
      );
    expect(inRoom.length).toBeGreaterThanOrEqual(2);
  });

  it('サメは網2回で捕まる（1回目でしびれる）', () => {
    const game = run();
    steps(game, 2.5);
    const a = game.sub('a')!;
    const b = game.sub('b')!;
    a.face = 1;
    const shark = game.place('shark', 'shark', a.x + 6, a.y);
    game.throwNet('a', 0, 0);
    steps(game, 0.5);
    let state = game.view();
    expect(state.hazards.find((h) => h[0] === shark)?.[5]).toBe('rest');
    expect(state.events.some((e) => e.k === 'struggle' && e.species === 'shark')).toBe(true);
    b.x = a.x;
    b.y = a.y + 1;
    b.face = 1;
    game.throwNet('b', 0, 0);
    steps(game, 1);
    state = game.view();
    expect(state.hazards.some((h) => h[0] === shark)).toBe(false);
    const last = state.catches.at(-1)!;
    expect(last.species).toBe('shark');
    expect(last.points).toBe(SHARK_POINTS);
    expect(last.by.sort()).toEqual(['a', 'b']);
    expect(a.hull).toBe(HULL);
  });
});
