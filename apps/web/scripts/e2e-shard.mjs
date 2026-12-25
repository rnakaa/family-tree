/**
 * 画面のテストを、CI の何台かに分ける（例: playwright test $(node scripts/e2e-shard.mjs 1 6)）。
 * Playwright の --shard は名前の順に切るので、3D を2人ぶん同時に描く重いテスト（bench・checkers・chess …）が
 * 同じ台に固まる。ここでは、2人用のものを先に1つずつ配り、残りは空いている台へ入れる。
 * どのファイルも、必ずどれか1台に入る（時間の表にないものは、3分とみなす）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [index, total] = process.argv.slice(2).map(Number);
if (!(total >= 1 && index >= 1 && index <= total)) {
  console.error('使い方: node scripts/e2e-shard.mjs <何台目> <全部で何台>');
  process.exit(1);
}

/** CI で1ファイルにかかった、だいたいの分数（スマホとPCの合計）。大きくずれてきたら直す。 */
const minutes = {
  plaza: 10.4,
  trolley: 8,
  duel: 7.4,
  gifts: 7.2,
  tournament: 7,
  subdive: 5.3,
  checkers: 4.4,
  chess: 4.3,
  pets: 3.9,
  onboarding: 3.8,
  rooms: 3.3,
  'profile-edit': 3.2,
  views: 3.1,
  'claim-self': 3,
  bench: 2.9,
  fireworks: 2.9,
  garden: 2.4,
  avatar: 2.3,
  photos: 2,
  tree: 1.6,
  decor: 1.5,
  i18n: 1.5,
  edit: 1.5,
  anonymous: 1.2,
  'stale-page': 2,
  notices: 0.8,
  achievements: 0.7,
  omikuji: 0.7,
  economy: 0.4,
};

const folder = fileURLToPath(new URL('../tests/e2e/', import.meta.url));
const specs = readdirSync(folder)
  .filter((name) => name.endsWith('.spec.ts'))
  .map((name) => ({
    name,
    time: minutes[name.replace('.spec.ts', '')] ?? 3,
    pair: readFileSync(folder + name, 'utf8').includes('secondStateFile'),
  }))
  .sort((a, b) => Number(b.pair) - Number(a.pair) || b.time - a.time || (a.name < b.name ? -1 : 1));

const machines = Array.from({ length: total }, () => ({ time: 0, pairs: 0, files: [] }));
for (const { name, time, pair } of specs) {
  const [machine] = [...machines].sort((a, b) => (pair ? a.pairs - b.pairs : 0) || a.time - b.time);
  machine.files.push(`tests/e2e/${name}`);
  machine.time += time;
  if (pair) machine.pairs++;
}

const mine = machines[index - 1];
if (mine.files.length === 0)
  throw new Error('この台に入るテストがありません（台の数を減らしてください）');
console.error(`${index}/${total}: 約${Math.round(mine.time)}分、2人用 ${mine.pairs} 本`);
console.log(mine.files.join(' '));
