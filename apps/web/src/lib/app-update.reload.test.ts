import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** ひとりでに読み込み直すのは、いくつかの道が重なっても、1回だけ。 */
const html = (name: string) => `<script type="module" src="/assets/index-${name}.js"></script>`;
const reload = vi.fn();
let served = 'A';
let navigate: (event: object) => void = () => undefined;

const router = {
  subscribe: (_: string, listener: (event: object) => void) => {
    navigate = listener;
  },
  history: { flush: () => undefined },
} as unknown as AnyRouter;
const queries = { isMutating: () => 0 } as unknown as QueryClient;

/** 画面を（読み込み直したことにして）開く。タブが覚えている印は残る。 */
async function open() {
  vi.resetModules();
  return import('./app-update');
}
/** 用意が済むまで待つ。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval'] });
  sessionStorage.clear();
  reload.mockClear();
  served = 'A';
  document.head.innerHTML = html('A');
  vi.stubGlobal('location', { ...window.location, reload });
  vi.stubGlobal('fetch', async () => new Response(html(served)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
});

it('部品が無い画面が続けて2回出ても、1回だけ。どちらも、読み込み直しを待つ', async () => {
  const app = await open();
  expect(await Promise.all([app.recover(), app.recover()])).toEqual([true, true]);
  // 読み込み直しが始まってから、もう一度出たときも。
  expect(await app.recover()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('読み込み直しても部品が無ければ、もう読み込み直さない', async () => {
  await (await open()).recover();
  expect(await (await open()).recover()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('版が変わった直後に部品も無いとき、静かに変えるのと重ならず、そのあともくり返さない', async () => {
  served = 'B';
  const app = await open();
  app.watchForUpdates(router, queries);
  expect(await Promise.all([app.recover(), app.recover()])).toEqual([true, true]);
  expect(reload).toHaveBeenCalledTimes(1);
  // 読み込み直しても前の版のままで、部品も無い。
  const again = await open();
  again.watchForUpdates(router, queries);
  expect(await again.recover()).toBe(false);
  await settle();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('静かに変わり始めたあとで部品が読めなくても、画面を移っても、1回だけ', async () => {
  served = 'B';
  const app = await open();
  app.watchForUpdates(router, queries);
  await settle();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(await app.recover()).toBe(true);
  navigate({ fromLocation: {}, toLocation: { pathname: '/people' }, pathChanged: true });
  expect(reload).toHaveBeenCalledTimes(1);
  // 変わらず、部品も無いままなら、そこで止まる。
  expect(await (await open()).recover()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('押して変えたあとは、ひとりでには読み込み直さない', async () => {
  served = 'B';
  const app = await open();
  app.updateNow();
  app.watchForUpdates(router, queries);
  await settle();
  expect(await app.recover()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('boot.js が直したばかりなら、読み込み直さない', async () => {
  sessionStorage.setItem('family-tree.update-recovered', String(Date.now()));
  expect(await (await open()).recover()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('つながらないときは読み込み直さず、つながったら1回直せる', async () => {
  const app = await open();
  const online = globalThis.fetch;
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')));
  expect(await app.recover()).toBe(false);
  vi.stubGlobal('fetch', online);
  expect(await app.recover()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});
