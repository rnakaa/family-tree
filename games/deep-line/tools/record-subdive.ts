/**
 * 開発用：潜水艇モードを、サーバーと同じ決まり（packages/plaza の subdive.ts）で動かして、
 * 10分の1秒ごとの状態を JSON に書き出す。ending に broken と書くと、終わりに潜水艇が壊れる。Godot で `--mode=subdive --replay=そのファイル` で見られる。
 *   pnpm --filter @family-tree/api exec tsx ../../games/deep-line/tools/record-subdive.ts out.json [秒] [深さ] [broken] [場面]
 * 場面（絵を確かめる用）：
 * - rocks：いちばん近い岩の横（深さの下の岩）
 * - cave：洞窟のトンネルから中の部屋へ入り、鉱石に網を投げる
 * - emergency：酸素が少ない所から始まり、すぐ緊急浮上になる
 * - shark：サメを近くに出して、網で2回つかまえる
 */
import { writeFileSync } from 'node:fs';
import { SubdiveRun } from '../../../packages/plaza/src/games/subdive';

const [out = 'subdive-replay.json', secondsArg = '30', depthArg = '0', ending = '', scene = ''] =
  process.argv.slice(2).filter((a) => a !== '--');
const seconds = Number(secondsArg);
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const players = [
  { id: 'a', name: 'れん' },
  { id: 'b', name: 'みお' },
];
const run = new SubdiveRun({ players, random });
// はじめに強化を送る（a は酸素タンク Lv.2、b はそのまま）。
run.loadout('a', { hull: 1, tank: 1 });
const depth = Number(depthArg);
for (const sub of run.subs) {
  sub.y = depth + 1.5;
  sub.deepest = Math.max(sub.deepest, sub.y);
}
// 岩の中に置いてしまったら、近くの水の中へずらす。
for (const [i, sub] of run.subs.entries()) {
  for (let d = 0; d < 90 && run.blocked(sub.x, sub.y, 2); d += 1) {
    const x = sub.x + (d % 2 === 0 ? d : -d);
    if (
      x > 2 &&
      x < 88 &&
      !run.blocked(x, sub.y, 2) &&
      !run.blocked(x + (i === 0 ? 9 : 0), sub.y, 3)
    )
      sub.x = x;
  }
}
// 場面の岩：その深さより下の、いちばん近い（洞窟のある）岩。
const rock = run.rocks.find((r) => r.y + r.h > depth && (scene !== 'cave' || r.caves.length > 0));
const tunnel = rock?.caves[1];
if ((scene === 'rocks' || scene === 'cave') && rock && tunnel) {
  // トンネルの入口の前に2人を置く（岩の外）。
  const x = rock.open === 1 ? rock.x + rock.w + 4 : rock.x - 4;
  run.subs.forEach((sub, i) => {
    sub.x = x + rock.open * i * 3;
    sub.y = tunnel.y + tunnel.h / 2 + (i - 0.5) * 1.6;
    sub.face = rock.open === 1 ? -1 : 1;
  });
} else if (scene === 'rocks' && rock) {
  run.subs.forEach((sub, i) => {
    sub.x = rock.open === 1 ? rock.x + rock.w + 6 + i * 3 : rock.x - 6 - i * 3;
    sub.y = rock.y + 10;
  });
}
if (scene === 'emergency') {
  const a = run.subs[0]!;
  a.oxygen = 2.5;
}
const frames: { t: number; state: unknown }[] = [];
let now = 0;
for (let i = 0; i < seconds * 10; i++) {
  const t = i / 10;
  if (scene === 'cave' && rock) {
    // トンネルを通って部屋へ。中では止まって、鉱石へ網を投げる。
    const [a, b] = run.subs as [(typeof run.subs)[0], (typeof run.subs)[0]];
    const room = rock.caves[0]!;
    const goal = room.x + room.w / 2;
    // 網は向いている方へ（横に）飛ぶので、部屋に入ったら、鉱石と同じ高さへ動き、鉱石の方を向いて投げる。
    const ore = (sub: typeof a) =>
      run
        .view()
        .items.filter((item) => item[1].startsWith('ore-'))
        .sort((p, q) => Math.abs(p[3] - sub.y) - Math.abs(q[3] - sub.y))[0];
    for (const [sub, at] of [
      [a, 0],
      [b, 6],
    ] as const) {
      const target = t > 3 ? ore(sub) : undefined;
      const inRoom = sub.x > room.x && sub.x < room.x + room.w;
      const wantY = target
        ? Math.max(room.y + 1.3, Math.min(room.y + room.h - 1.3, target[3]))
        : sub.y;
      const into = inRoom ? 0 : (goal - sub.x) * 0.5;
      run.steer(
        sub.id,
        Math.max(-1, Math.min(1, into)),
        Math.max(-1, Math.min(1, (wantY - sub.y) * 0.6)),
      );
      if (target && inRoom && i % 12 === at && Math.abs(target[3] - sub.y) < 1.5) {
        sub.face = target[2] >= sub.x ? 1 : -1;
        run.throwNet(sub.id);
      }
    }
  } else if (scene === 'rocks') {
    run.steer('a', 0, 0);
    run.steer('b', 0, 0);
  } else if (scene === 'shark') {
    if (i === 10) {
      const a = run.subs[0]!;
      a.face = 1;
      run.place('shark', 'shark', a.x + 9, a.y);
    }
    run.steer('a', 0, 0);
    run.steer('b', 0, 0);
    if (i === 14) run.throwNet('a');
    if (i === 30) {
      const b = run.subs[1]!;
      b.face = 1;
      run.throwNet('b');
    }
  } else {
    // 2人とも、ゆらゆら左右に動きながら潜り、ときどき網を投げる。
    run.steer('a', Math.sin(t * 0.7), 0.6);
    run.steer('b', Math.cos(t * 0.5), 0.55);
    if (i % 12 === 0) run.throwNet('a');
    if (i % 15 === 5) run.throwNet('b');
  }
  // ending が broken なら、終わりの2秒前にクラゲへぶつけて、壊れて終わるところまで見せる。
  if (ending === 'broken' && i === seconds * 10 - 20) {
    const a = run.subs[0];
    if (a) {
      a.hull = 5;
      run.place('jelly', 'jelly', a.x, a.y);
    }
  } else if (ending !== 'broken' || i < seconds * 10 - 20) {
    for (const sub of run.subs) sub.hull = Math.max(sub.hull, 30);
  }
  // 絵を確かめる場面では、酸素で終わらないように（緊急浮上の場面はのぞく）。
  if (scene && scene !== 'emergency')
    for (const sub of run.subs) sub.oxygen = Math.max(sub.oxygen, 20);
  now += 100;
  run.tick(now);
  frames.push({ t, state: run.view() });
}
writeFileSync(out, JSON.stringify({ players, frames }));
console.log(`${frames.length} frames → ${out}`);
