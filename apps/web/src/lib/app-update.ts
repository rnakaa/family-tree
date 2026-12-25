import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { rememberSide, sideOf } from '@/lib/side';

/**
 * 開いたままの画面を、新しい版へ変える。
 *
 * 版は、index.html が読む部品の名前（中身の印つき）で見分ける。どこか1つでも変われば名前が変わり、
 * 前の版に戻したときは前の名前に戻るので、版の番号を別に持たなくてよい。
 * - 何も途中でなければ、次の画面の移動か、画面に戻ってきたとき（開いた直後も）に、静かに変える。
 * - 入力中・ダイアログ・ゲーム中などは、勝手に変えない。小さく知らせ、押したら変える。
 */
const CHECK_MS = 3 * 60_000;
/** 戻ってきてからこの間に用意ができ、まだどこにも触っていなければ、静かに変える。 */
const RETURN_MS = 10_000;
/** 何も途中でなくても、移動しないままこれだけたったら、小さく知らせる。 */
const QUIET_MS = 60_000;
const WORKER_MS = 60_000;

const TRIED_KEY = 'family-tree.update-tried';
/** boot.js も同じ印を使う。 */
const RECOVERED_KEY = 'family-tree.update-recovered';
const RECOVER_AGAIN_MS = 10 * 60_000;

/** HTML が読む部品の名前。1つもなければ（開発中や、エラーの画面）null。 */
export function versionIn(html: string): string | null {
  const names = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)];
  return versionOf(names.map((match) => match[1]!));
}

function versionOf(names: string[]): string | null {
  return names.length > 0 ? [...new Set(names)].sort().join(' ') : null;
}

function versionHere(): string | null {
  return versionOf(
    [...document.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')]
      .map((element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '')
      .filter((name) => /\.(js|css)$/.test(name)),
  );
}

// あとから読む画面の部品も head に足されるので、その前の、読み込まれたときに一度だけ控える。
const running = versionHere();

function remembered(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 覚えられたか。覚えられない端末では、くり返しを止められないので、ひとりでに読み込み直さない。 */
function remember(key: string, value: string): boolean {
  try {
    sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key) === value;
  } catch {
    return false;
  }
}

// --- 途中かどうか -----------------------------------------------------------

let playing = 0;
const typed = new Set<Element>();
let queries: QueryClient | null = null;

/** ひろばとゲームの画面が、開いているあいだ呼んでおく。 */
export function useUpdateHold(): void {
  useEffect(() => {
    playing += 1;
    return () => {
      playing -= 1;
    };
  }, []);
}

function onInput(event: Event): void {
  if (event.target instanceof Element) typed.add(event.target);
}

/** 打ったものがまだ画面に残っている・何かを開いている・保存や送信の最中。 */
export function inTheMiddle(): boolean {
  for (const field of typed) if (!field.isConnected) typed.delete(field);
  if ([...typed].some((field) => (field as HTMLInputElement).value !== '')) return true;
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return true;
  return (queries?.isMutating() ?? 0) > 0;
}

// --- 知らせ -----------------------------------------------------------------

let target: string | null = null;
let ready = false;
let readyAt = 0;
let dismissed = false;
let shown = false;
const listeners = new Set<() => void>();

function show(next: boolean): void {
  if (shown === next) return;
  shown = next;
  for (const listener of listeners) listener();
}

function review(): void {
  const waiting = Date.now() - readyAt > QUIET_MS;
  show(ready && !dismissed && (shown || waiting || playing > 0 || inTheMiddle()));
}

export function useUpdateNotice(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
}

/** いまは変えない。画面に戻ってきたときに、また知らせる。 */
export function dismissUpdate(): void {
  dismissed = true;
  review();
}

// --- 新しい版を見つけて、用意する ---------------------------------------------

async function versionServed(url: string): Promise<string | null> {
  const response = await fetch(url, { cache: 'no-store', headers: { accept: 'text/html' } });
  return response.ok ? versionIn(await response.text()) : null;
}

/**
 * Service Worker は、覚えている index.html を返す。先に新しくしておかないと、
 * 読み込み直しても古い版のままになる。
 */
async function prepare(version: string): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return;
  await registration.update().catch(() => undefined);
  const worker = registration.installing ?? registration.waiting;
  if (worker) await settled(worker);
  const kept = await versionServed('/index.html').catch(() => null);
  if (kept === version) return;
  // 新しくならないときは外して、サーバーから直に読む（次に開いたとき、また登録される）。
  await registration.unregister();
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.includes('precache')).map((name) => caches.delete(name)),
  );
}

function settled(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, WORKER_MS);
    const look = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;
      window.clearTimeout(timer);
      resolve();
    };
    worker.addEventListener('statechange', look);
    look();
  });
}

let checking: Promise<boolean> | null = null;

/** サーバーの版を見に行き、違えば用意まで済ませる。サーバーに聞けたら true。 */
function check(): Promise<boolean> {
  checking ??= look()
    .catch(() => false)
    .finally(() => {
      checking = null;
    });
  return checking;
}

async function look(): Promise<boolean> {
  // 覚えているもの（ブラウザ・Service Worker・途中のサーバー）に当たらないよう、毎回違う名前で聞く。
  const served = await versionServed(`/?fresh=${Date.now()}`);
  if (!served) return false;
  if (served === running) {
    // 開いているあいだに、同じ版へ戻った。
    target = null;
    ready = false;
    show(false);
    return true;
  }
  if (served === target && ready) return true;
  ready = false;
  target = served;
  await prepare(served);
  ready = true;
  readyAt = Date.now();
  dismissed = false;
  changeQuietly();
  review();
  return true;
}

// --- 変える -----------------------------------------------------------------

let returnedAt = 0;

/** 読み込み直しを始めたか。始めてから画面が消えるまでのあいだも、ほかの道はまだ動いている。 */
let leaving = false;

/** ひとりでに読み込み直すのも、押して読み込み直すのも、ここだけを通す。 */
function reload(): void {
  leaving = true;
  window.location.reload();
}

/** 1つの版につき、ひとりでに読み込み直すのは1回だけ。変わらなくても、くり返さない。 */
function reloadOnce(): void {
  if (leaving || !target || remembered(TRIED_KEY) === target) return;
  if (remember(TRIED_KEY, target)) reload();
}

function changeQuietly(): void {
  if (!ready || document.hidden || Date.now() - returnedAt > RETURN_MS) return;
  if (playing === 0 && !inTheMiddle()) reloadOnce();
}

/** 押したとき。ひとりでに始めた分が進まないこともあるので、何度でも効く。 */
export function updateNow(): void {
  reload();
}

let recovering: Promise<boolean> | null = null;

/**
 * 部品が読めずに画面が出せないとき、一度だけ読み込み直す。
 * 読み込み直さない（少し前に直したばかり・つながらない）なら false。
 */
export function recover(): Promise<boolean> {
  // 同じ失敗で、画面が続けて2回出ることがある。2つ目も、1つ目の答えを待つ。
  recovering ??= recoverOnce().finally(() => {
    recovering = null;
  });
  return recovering;
}

async function recoverOnce(): Promise<boolean> {
  if (leaving) return true;
  const last = Number(remembered(RECOVERED_KEY) ?? 0);
  if (Date.now() - last < RECOVER_AGAIN_MS) return false;
  const asked = await check();
  // 聞いているあいだに、新しい版へ静かに変わり始めた。
  if (leaving) return true;
  // この版へは、もう読み込み直している。くり返しても変わらない。
  if (!asked || (target && remembered(TRIED_KEY) === target)) return false;
  if (!remember(RECOVERED_KEY, String(Date.now()))) return false;
  // 新しい版へ変えたことにもなるので、あとで静かに変える分は要らない。
  if (target) remember(TRIED_KEY, target);
  reload();
  return true;
}

const failedParts = new WeakSet<object>();

/** 画面の部品（assets）が読めなかったという失敗か。 */
export function isMissingPart(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    failedParts.has(error) ||
    /dynamically imported module|importing a module script|unable to preload css/i.test(
      error.message,
    )
  );
}

export function watchForUpdates(router: AnyRouter, queryClient: QueryClient): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (event.payload) failedParts.add(event.payload);
    // 裏で先に読んでいた分かもしれないので、ここでは読み込み直さない。画面が出せないときは PageError が直す。
    if (running) void check();
  });
  if (!running) return;
  queries = queryClient;
  returnedAt = Date.now();
  document.addEventListener('input', onInput, true);
  for (const kind of ['pointerdown', 'keydown', 'wheel'])
    window.addEventListener(
      kind,
      () => {
        returnedAt = 0;
      },
      { capture: true, passive: true },
    );

  router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation, pathChanged }) => {
    if (!ready || !fromLocation || !pathChanged || inTheMiddle()) return;
    // ひろばの中の移動（部屋へ入るなど）は、つながりを切らない。
    if (playing > 0 && sideOf(toLocation.pathname) === 'games') return;
    // / は前に使っていた側を開くので、行き先の側を先に覚える。
    const side = sideOf(toLocation.pathname);
    if (side) rememberSide(side);
    // 行き先のアドレスは、まだブラウザに渡っていないことがある。
    router.history.flush();
    reloadOnce();
  });

  const back = () => {
    if (document.hidden) return;
    returnedAt = Date.now();
    dismissed = false;
    changeQuietly();
    void check();
  };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', (event) => event.persisted && back());
  window.addEventListener('online', () => void check());
  window.setInterval(() => !document.hidden && void check(), CHECK_MS);
  window.setInterval(review, 3000);
  void check();
}
