import { afterEach, beforeEach, expect, it } from 'vitest';
import { createDebugServer } from '../../../games/deep-line/tools/debug-server';

let server: ReturnType<typeof createDebugServer>;
let base: string;
beforeEach(async () => {
  server = createDebugServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
async function api(path: string, body?: unknown) {
  const response = await fetch(
    base + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  return { status: response.status, data: await response.json() };
}
it('serves the launcher and fish catalogs', async () => {
  expect((await fetch(base)).status).toBe(200);
  expect((await api('/data/fish.json')).data.length).toBeGreaterThan(20);
  expect((await api('/data/sub-species.json')).data).toContain('tuna');
});
it('accepts both players, pauses, steps, spawns and returns with the production simulator', async () => {
  const created = await api('/api/runs', { mode: 'duo' });
  expect(created.status).toBe(201);
  const path = `/api/runs/${created.data.id}`;
  expect(
    (
      await api(`${path}/frame`, {
        actions: [
          { player: 'a', type: 'steer', x: 0, y: 1 },
          { player: 'b', type: 'net', x: 1, y: 0 },
        ],
      })
    ).status,
  ).toBe(200);
  await api(`${path}/debug`, { type: 'pause', value: true });
  const depth = await api(`${path}/debug`, { type: 'depth', value: 80 });
  expect(depth.data.state.subs.every((s: { y: number }) => s.y === 80)).toBe(true);
  expect(
    (await api(`${path}/debug`, { type: 'spawn', kind: 'fish', id: 'tuna' })).data.state.fish.some(
      (f: unknown[]) => f[1] === 'tuna',
    ),
  ).toBe(true);
  expect((await api(`${path}/debug`, { type: 'step' })).status).toBe(200);
  const returned = await api(`${path}/debug`, { type: 'return' });
  expect(returned.data.state.result).toBe('returned');
});
it('practice can finish broken and rejects invalid inputs and foreign origins', async () => {
  const created = await api('/api/runs', { mode: 'practice' });
  const path = `/api/runs/${created.data.id}`;
  expect(
    (await api(`${path}/frame`, { actions: [{ player: 'a', type: 'steer', x: 10, y: 0 }] })).status,
  ).toBe(400);
  expect((await api(`${path}/debug`, { type: 'step' })).status).toBe(400);
  expect((await api(`${path}/debug`, { type: 'depth', value: 900 })).status).toBe(400);
  expect((await api(`${path}/debug`, { type: 'broken' })).data.state.result).toBe('broken');
  expect(
    (
      await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { Origin: 'https://example.com' },
      })
    ).status,
  ).toBe(403);
});
