/** Local-only playable/debug host. Uses exactly the same simulator as plaza rooms. */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FLOOR, SubdiveRun, species } from '../../../packages/plaza/src/games/subdive';

const toolsDir = dirname(fileURLToPath(import.meta.url));
const exported = resolve(toolsDir, '../../../apps/web/public/games/deep-line');
const players = [
  { id: 'a', name: 'プレイヤー1' },
  { id: 'b', name: 'プレイヤー2' },
];
type Mode = 'practice' | 'duo';
type Run = {
  game: SubdiveRun;
  mode: Mode;
  paused: boolean;
  touched: number;
  inputAt: Map<string, number>;
};
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
  '.png': 'image/png',
  '.json': 'application/json',
};
const number = (value: unknown, min: number, max: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new Error('数値が範囲外です');
  return value;
};

export function createDebugServer() {
  const runs = new Map<string, Run>();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [id, run] of runs) {
      if (now - run.touched > 10 * 60_000) {
        runs.delete(id);
        continue;
      }
      if (run.paused || now - run.touched > 2000) continue;
      for (const sub of run.game.subs) {
        if (now - (run.inputAt.get(sub.id) ?? 0) > 800) run.game.steer(sub.id, 0, 0);
      }
      if (run.mode === 'practice') {
        const a = run.game.sub('a')!;
        const b = run.game.sub('b')!;
        run.game.steer(
          'b',
          Math.max(-1, Math.min(1, (a.x + 5 - b.x) * 0.4)),
          Math.max(-1, Math.min(1, (a.y - b.y) * 0.4)),
        );
        const target = run.game
          .view()
          .fish.find((fish) => Math.hypot(fish[2] - b.x, fish[3] - b.y) < 8);
        if (target) {
          b.face = target[2] >= b.x ? 1 : -1;
          run.game.throwNet('b');
        }
      }
      // Fixed steps also keep pause/resume deterministic and avoid a catch-up jump.
      run.game.step(0.05);
    }
  }, 50);
  timer.unref();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    response.setHeader('Cache-Control', 'no-store');
    const json = (status: number, data: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(data));
    };
    try {
      if (url.pathname.startsWith('/api/')) {
        // This is a development endpoint on loopback, not a new production API.
        const origin = request.headers.origin;
        if (origin && new URL(origin).host !== request.headers.host)
          return json(403, { error: '別のサイトからの操作は受け付けません' });
        let text = '';
        for await (const chunk of request) {
          text += chunk;
          if (text.length > 16_384) throw new Error('リクエストが大きすぎます');
        }
        const body = text ? JSON.parse(text) : {};
        if (url.pathname === '/api/runs' && request.method === 'POST') {
          if (!['practice', 'duo'].includes(body.mode)) throw new Error('モードを選んでください');
          if (runs.size >= 32) throw new Error('開いているゲームが多すぎます');
          const id = randomUUID();
          const game = new SubdiveRun({ players });
          runs.set(id, {
            game,
            mode: body.mode,
            paused: false,
            touched: Date.now(),
            inputAt: new Map(),
          });
          return json(201, { id, players, state: game.view(), mode: body.mode });
        }
        const match = /^\/api\/runs\/([a-f0-9-]+)(?:\/(frame|debug))?$/.exec(url.pathname);
        const run = match ? runs.get(match[1]!) : undefined;
        if (!run || !match)
          return json(404, { error: 'ゲームが見つかりません。もう一度始めてください' });
        run.touched = Date.now();
        if (request.method === 'POST' && match[2] === 'frame') {
          if (!Array.isArray(body.actions) || body.actions.length > 16)
            throw new Error('操作の形式が違います');
          for (const action of body.actions) {
            if (
              !['a', 'b'].includes(action.player) ||
              !['steer', 'net', 'loadout'].includes(action.type)
            )
              throw new Error('操作の形式が違います');
            if (!run.paused) {
              if (action.type === 'loadout') run.game.loadout(action.player, action);
              else if (action.type === 'steer') {
                run.game.steer(action.player, number(action.x, -1, 1), number(action.y, -1, 1));
                run.inputAt.set(action.player, Date.now());
              } else run.game.throwNet(action.player);
            }
          }
        } else if (request.method === 'POST' && match[2] === 'debug') {
          if (body.type === 'pause') {
            if (typeof body.value !== 'boolean') throw new Error('一時停止の形式が違います');
            run.paused = body.value;
          } else if (body.type === 'step') {
            if (!run.paused) throw new Error('先に一時停止してください');
            run.game.step(0.05);
          } else if (body.type === 'depth') {
            const depth = number(body.value, 2, FLOOR - 2);
            for (const sub of run.game.subs) {
              sub.y = depth;
              sub.vx = 0;
              sub.vy = 0;
              sub.input = { x: 0, y: 0 };
              sub.deepest = Math.max(sub.deepest, depth);
            }
          } else if (body.type === 'repair') {
            for (const sub of run.game.subs) {
              sub.hull = sub.hullMax;
              sub.oxygen = sub.oxygenMax;
            }
          } else if (body.type === 'broken') {
            const a = run.game.sub('a')!;
            a.hull = 1;
            a.invulnerable = 0;
            run.game.place('jelly', 'jelly', a.x, a.y);
            run.game.step(0.05);
          } else if (body.type === 'return') {
            for (const sub of run.game.subs) {
              sub.deepest = Math.max(16, sub.deepest);
              sub.y = 0.6;
              sub.input = { x: 0, y: 0 };
              sub.vx = 0;
              sub.vy = 0;
            }
            run.game.step(0.05);
          } else if (body.type === 'spawn') {
            const a = run.game.sub('a')!;
            if (['jelly', 'shock', 'shark'].includes(body.kind))
              run.game.place(body.kind, body.kind, a.x + 5, a.y);
            else if (
              body.kind === 'ore' &&
              ['ore-copper', 'ore-silver', 'ore-gold', 'ore-crystal'].includes(body.id)
            )
              run.game.place('ore', body.id, a.x + 4, a.y);
            else if (body.kind === 'fish' && species.some((s) => s.id === body.id))
              run.game.place('fish', body.id, a.x + 4, a.y);
            else throw new Error('生きものを選んでください');
          } else throw new Error('デバッグ操作が違います');
        } else if (request.method !== 'GET' || match[2])
          return json(405, { error: 'メソッドが違います' });
        return json(200, {
          id: match[1],
          players,
          mode: run.mode,
          paused: run.paused,
          state: run.game.view(),
        });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405);
        return response.end();
      }
      if (url.pathname === '/data/fish.json')
        return json(
          200,
          JSON.parse(await readFile(resolve(toolsDir, '../data/fish.json'), 'utf8')),
        );
      if (url.pathname === '/data/sub-species.json')
        return json(
          200,
          species.map((s) => s.id),
        );
      const path =
        url.pathname === '/'
          ? resolve(toolsDir, 'debug.html')
          : resolve(exported, `.${decodeURIComponent(url.pathname)}`);
      if (path !== resolve(toolsDir, 'debug.html') && !path.startsWith(exported + sep)) {
        response.writeHead(403);
        return response.end();
      }
      const data = await readFile(path);
      response.writeHead(200, {
        'Content-Type': mime[extname(path)] ?? 'application/octet-stream',
      });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      json(missing ? 404 : 400, {
        error: missing
          ? 'Web版がありません。sh games/deep-line/export-web.sh を実行してください'
          : error instanceof Error
            ? error.message
            : 'エラーが発生しました',
      });
    }
  });
  server.on('close', () => clearInterval(timer));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.DEEP_LINE_DEBUG_PORT ?? 8766);
  createDebugServer().listen(port, '127.0.0.1', () =>
    console.log(`DEEP LINE 全モード・デバッグ: http://127.0.0.1:${port}/`),
  );
}
