/**
 * ひろばの見た目を、決まった角度・季節・時刻で撮り、描く手間も測る（作り直しの前後を比べるため）。
 *
 *   pnpm --filter @family-tree/web exec tsx scripts/plaza-shots.ts <出す所> [--only=名前,…] [--quality=high] [--measure]
 *
 * デモ（SCREENSHOT_BASE_URL、既定は http://localhost:4173）を立ち上げておく。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type BrowserContext, chromium, type Page } from '@playwright/test';

const base = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:4173';
const args = process.argv.slice(2);
const out = args.find((arg) => !arg.startsWith('--')) ?? 'shots';
const option = (name: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = option('only')?.split(',');
const quality = option('quality') ?? 'high';
const measure = args.includes('--measure');
const software = args.includes('--software');
const jobs = Number(option('jobs') ?? 2);

interface View {
  /** 立つ所と、カメラの向き（0 で北を見る）・見下ろす角度・距離。 */
  at: [number, number];
  face?: number;
  yaw: number;
  pitch: number;
  distance: number;
}
const views: Record<string, View> = {
  wide: { at: [0, 6], yaw: 0, pitch: 0.42, distance: 22 },
  walk: { at: [0, 7.5], yaw: 0.35, pitch: 0.24, distance: 9 },
  close: { at: [2.6, 6.4], face: 0.2, yaw: 0.15, pitch: 0.2, distance: 5 },
  sky: { at: [0, 8], yaw: -0.4, pitch: 0.06, distance: 15 },
  checkers: { at: [14.8, -13.6], yaw: -0.82, pitch: 0.2, distance: 8 },
  chess: { at: [-14.8, -13.6], yaw: 0.82, pitch: 0.2, distance: 8 },
  trolley: { at: [0.6, -20], yaw: 0.05, pitch: 0.2, distance: 8 },
  garden: { at: [-20.8, 4.8], yaw: 1.8, pitch: 0.2, distance: 8 },
  east: { at: [19.6, 8.6], yaw: -1.95, pitch: 0.2, distance: 10 },
  lighthouse: { at: [13, 4], yaw: -1.2, pitch: 0.34, distance: 16 },
  store: { at: [7.6, -17], yaw: -0.42, pitch: 0.18, distance: 7 },
  board: { at: [-5.6, 3.2], yaw: 2.0, pitch: 0.2, distance: 5.5 },
  meadow: { at: [20, 24], yaw: 2.4, pitch: 0.2, distance: 9 },
  bench: { at: [5, 6.6], yaw: 3.6, pitch: 0.22, distance: 5.5 },
};
const times: Record<string, { date: string; dark?: boolean }> = {
  'spring-noon': { date: '2027-04-06T12' },
  'summer-noon': { date: '2027-08-10T12' },
  'autumn-noon': { date: '2027-10-20T12' },
  'winter-noon': { date: '2027-12-10T12' },
  'summer-morning': { date: '2027-08-10T06' },
  'summer-evening': { date: '2027-08-10T18' },
  'autumn-evening': { date: '2027-10-20T18' },
  'summer-night': { date: '2027-08-10T21', dark: true },
  'winter-night': { date: '2027-12-10T21', dark: true },
  'spring-night': { date: '2027-04-06T21', dark: true },
};
/** 撮る組み合わせ（季節と時刻 → 角度）。 */
const plan: [string, string[]][] = [
  ['spring-noon', ['wide', 'walk', 'close', 'garden', 'store']],
  [
    'summer-noon',
    ['wide', 'walk', 'close', 'checkers', 'chess', 'trolley', 'east', 'board', 'meadow', 'bench'],
  ],
  ['summer-morning', ['wide', 'walk']],
  ['summer-evening', ['wide', 'walk', 'east', 'sky']],
  ['autumn-noon', ['wide', 'meadow']],
  ['winter-noon', ['wide', 'checkers']],
  ['summer-night', ['wide', 'lighthouse', 'walk', 'east', 'trolley', 'checkers', 'sky']],
  ['winter-night', ['wide', 'store']],
];

/** 同じ人が2つの画面で入ると、先の画面が切れるので、同時に撮る数だけアカウントを使う。 */
const accounts = [
  { email: 'demo@example.com', password: 'familytree1' },
  { email: 'demo2@example.com', password: 'familytree2' },
];

async function signIn(context: BrowserContext, account: (typeof accounts)[number]): Promise<void> {
  const response = await context.request.post(`${base}/api/auth/sign-in/email`, {
    headers: { origin: base },
    data: account,
  });
  if (!response.ok()) throw new Error(`ログインできません（${response.status()}）`);
  for (const tour of ['claim-self', 'welcome', 'plaza', 'first-theme']) {
    await context.request.put(`${base}/api/v1/me/onboarding/${tour}`, {
      headers: { origin: base },
      data: { version: 1000, status: 'completed' },
    });
  }
}

/** 描く回数と三角形を数え、画質を決める（ソフトウェア描画でも、上の段階の絵を撮れるように）。 */
function instrument({
  quality,
  dark,
  software,
  sync,
}: {
  quality: string;
  dark: boolean;
  software: boolean;
  /** 1こまごとに、GPU が描き終わるのを待って測る。 */
  sync: boolean;
}) {
  localStorage.setItem('PARAGLIDE_LOCALE', 'ja');
  localStorage.setItem('family-tree.display', JSON.stringify({ theme: dark ? 'dark' : 'light' }));
  const names: Record<string, string> = {
    high: 'Test GPU',
    medium: 'Test GPU',
    low: 'SwiftShader',
  };
  const proto = WebGL2RenderingContext.prototype;
  const getParameter = proto.getParameter;
  proto.getParameter = function (key: number) {
    if (key === 0x9246) return names[quality];
    return getParameter.call(this, key);
  };
  if (quality === 'medium') {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('pointer: coarse')
        ? ({
            ...real(query),
            matches: true,
            addEventListener() {},
            removeEventListener() {},
          } as MediaQueryList)
        : real(query);
  }
  const stats = {
    calls: 0,
    triangles: 0,
    frames: [] as { calls: number; triangles: number; ms: number }[],
    /** 撮る時と測る時だけ描く（GPU のない PC では、描き続けるだけで CPU を使い切るため）。 */
    skip: true,
    want: 0,
    image: '',
  };
  (window as unknown as { plazaStats: typeof stats }).plazaStats = stats;
  let offscreen = false;
  let wide = 0;
  const viewport = proto.viewport;
  proto.viewport = function (x: number, y: number, width: number, height: number) {
    wide = width;
    viewport.call(this, x, y, width, height);
  };
  const bind = proto.bindFramebuffer;
  proto.bindFramebuffer = function (target: number, buffer: WebGLFramebuffer | null) {
    offscreen = buffer !== null;
    bind.call(this, target, buffer);
  };
  const count = (mode: number, n: number, instances = 1) => {
    stats.calls++;
    if (mode === 4) stats.triangles += (n / 3) * instances;
  };
  const wrap = (name: string, pick: (a: number[]) => [number, number]) => {
    const original = (proto as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!;
    (proto as unknown as Record<string, unknown>)[name] = function (this: unknown, ...a: number[]) {
      // 画面へ描くときだけ省く。空の映りこみや、1度きりの影は、省くと絵が変わってしまう。
      if (software && stats.skip && (!offscreen || wide > 2100)) return;
      count(a[0]!, ...pick(a));
      return original.apply(this, a);
    };
  };
  wrap('drawArrays', (a) => [a[2]!, 1]);
  wrap('drawElements', (a) => [a[1]!, 1]);
  wrap('drawArraysInstanced', (a) => [a[2]!, a[3]!]);
  wrap('drawElementsInstanced', (a) => [a[1]!, a[4]!]);
  const raf = window.requestAnimationFrame.bind(window);
  let last = 0;
  window.requestAnimationFrame = (callback) =>
    raf((now) => {
      const before = performance.now();
      callback(now);
      if (!stats.calls) return;
      if (sync && !stats.skip) {
        // GPU が描き終わるまで待って、1こまの本当の長さを測る。
        const canvas = document.querySelector<HTMLCanvasElement>('.plaza-page canvas');
        const gl = canvas?.getContext('webgl2');
        gl?.readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));
        now = performance.now();
        last = before;
      }
      stats.frames.push({ calls: stats.calls, triangles: stats.triangles, ms: now - last });
      stats.calls = 0;
      stats.triangles = 0;
      last = now;
      if (stats.want > 0 && --stats.want === 0) {
        // 描いた直後（同じコールバックの中）なら、まだ絵が残っている。
        const canvas = document.querySelector<HTMLCanvasElement>('.plaza-page canvas')!;
        stats.image = canvas.toDataURL('image/jpeg', 0.9);
        stats.skip = true;
      }
    });
}

/** React の木をたどって、ひろばの場面に渡されている値（位置とカメラ）を動かす。 */
async function place(page: Page, view: View): Promise<void> {
  await page.evaluate((v) => {
    // biome-ignore lint/suspicious/noExplicitAny: React の中の値を見る（撮影用）
    const any = (x: unknown) => x as any;
    let node: Element | null = document.querySelector('.plaza-page canvas');
    let fiber: unknown = null;
    while (node && !fiber) {
      const key = Object.keys(node).find((name) => name.startsWith('__reactFiber$'));
      if (key) fiber = any(node)[key];
      node = node.parentElement;
    }
    while (fiber && !(any(fiber).memoizedProps?.view && any(fiber).memoizedProps?.state?.poses))
      fiber = any(fiber).return;
    if (!fiber) throw new Error('ひろばの場面が見つかりません');
    const { view: camera, state } = any(fiber).memoizedProps;
    Object.assign(camera, {
      yaw: v.yaw,
      pitch: v.pitch,
      wantedPitch: v.pitch,
      distance: v.distance,
      wantedDistance: v.distance,
    });
    // サーバーは、急に離れた所へ動いた人を引き戻す。撮るあいだは、引き戻されないようにする。
    Object.defineProperty(state, 'correction', { get: () => null, set() {}, configurable: true });
    const pose = state.poses.get(state.selfId);
    pose.x = v.at[0];
    pose.z = v.at[1];
    pose.r = v.face ?? Math.PI + v.yaw;
  }, view);
}

const browser = await chromium.launch({
  // --software：GPU を使わない（既定は、この PC の GPU で描く。無ければソフトウェア描画になる）。
  args: software
    ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle']
    : ['--use-angle=gl-egl', '--use-gl=angle', '--ignore-gpu-blocklist'],
});
mkdirSync(out, { recursive: true });
const report: Record<string, unknown> = {};

async function run(
  [time, names]: [string, string[]],
  account: (typeof accounts)[number],
): Promise<void> {
  const wanted = names.filter(
    (name) =>
      !only || only.includes(name) || only.includes(`${time}-${name}`) || only.includes(time),
  );
  if (!wanted.length) return;
  const { date, dark = false } = times[time]!;
  const context = await browser.newContext({
    viewport:
      quality === 'medium' && !measure ? { width: 412, height: 840 } : { width: 1280, height: 720 },
    colorScheme: dark ? 'dark' : 'light',
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
  });
  // tsx が関数に付ける目印（__name）は、ブラウザには無い。
  await context.addInitScript('globalThis.__name = (value) => value');
  await context.addInitScript(instrument, { quality, dark, software, sync: measure });
  await signIn(context, account);
  const page = await context.newPage();

  const told = new Set<string>();
  page.on('pageerror', (error) => {
    if (!told.has(error.message)) console.log('  !!', error.message);
    told.add(error.message);
  });
  page.on('console', (message) => {
    const text = message.text();
    if (!/THREE|WebGL|shader/i.test(text) || told.has(text)) return;
    told.add(text);
    // シェーダーの誤りは、最後の数行に場所と理由が出る。
    console.log('  ..', text.length > 1200 ? text.slice(0, 1200) : text);
  });
  let bytes = 0;
  let worldLoaded = false;
  page.on('response', async (response) => {
    if (/world[-\w]*\.bin/.test(response.url())) worldLoaded = true;
    if (!response.url().startsWith(base) || response.url().includes('/api/')) return;
    const size = await response
      .request()
      .sizes()
      .catch(() => null);
    bytes += size?.responseBodySize ?? 0;
  });
  const started = Date.now();
  await page.goto(`${base}/plaza?date=${date}`);
  await page.locator('[data-plaza-status="open"]').waitFor({ timeout: 120_000 });
  const opened = Date.now() - started;
  await page.addStyleTag({
    content:
      'body>*:not(#root),.plaza-page>*:not(:has(canvas)){visibility:hidden!important} nav,header{visibility:hidden!important}',
  });
  // 建物の形が届いて、画面に組み上がるまで待つ（作り直す前の画面には無い）。
  for (let i = 0; i < 40 && !worldLoaded; i++) await page.waitForTimeout(250);
  // 幕が開くまで待つ（作り直す前の画面には、幕が無い）。
  await page
    .locator('.plaza-veil[data-open="true"]')
    .waitFor({ state: 'attached', timeout: 12_000 })
    .catch(() => undefined);
  await page.waitForTimeout(1500);
  if (quality !== 'high') {
    // 影を1度だけ描く段階では、組み上がってから少し描かせておく。
    await page.evaluate(() => {
      (window as unknown as { plazaStats: { skip: boolean } }).plazaStats.skip = false;
    });
    await page.waitForTimeout(2500);
  }
  for (const name of wanted) {
    await page.evaluate(() => {
      (window as unknown as { plazaStats: { skip: boolean } }).plazaStats.skip = true;
    });
    await place(page, views[name]!);
    // 描かずに回して、カメラが追いつくのを待つ。
    await page.waitForTimeout(1300);
    const { frames, image } = await page.evaluate(
      async (wait) => {
        const stats = (
          window as unknown as {
            plazaStats: {
              skip: boolean;
              want: number;
              image: string;
              frames: { calls: number; triangles: number; ms: number }[];
            };
          }
        ).plazaStats;
        const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
        stats.frames.length = 0;
        stats.skip = false;
        if (wait) {
          await pause(wait);
          while (stats.frames.length < 6) await pause(50);
        }
        const frames = stats.frames.slice(1);
        stats.image = '';
        stats.want = 3;
        while (!stats.image) await pause(50);
        return { frames: frames.length ? frames : stats.frames.slice(-1), image: stats.image };
      },
      measure ? 4000 : 0,
    );
    const ms = frames.map((frame) => frame.ms).sort((a, b) => a - b);
    const last = frames.at(-1)!;
    report[`${time}-${name}`] = {
      calls: last.calls,
      triangles: Math.round(last.triangles),
      ...(measure ? { ms: Math.round(ms[Math.floor(ms.length / 2)]!) } : {}),
      /** 描いた絵の横幅（遅い端末では、自動で細かさを下げる）。 */
      width: await page.evaluate(
        () => document.querySelector<HTMLCanvasElement>('.plaza-page canvas')?.width,
      ),
      openedMs: opened,
      staticKB: Math.round(bytes / 1024),
    };
    writeFileSync(join(out, `${time}-${name}.jpg`), Buffer.from(image.split(',')[1]!, 'base64'));
    console.log(`${time}-${name}`, JSON.stringify(report[`${time}-${name}`]));
  }
  await context.close();
}

const queue = [...plan];
await Promise.all(
  accounts.slice(0, measure ? 1 : jobs).map(async (account) => {
    for (let next = queue.shift(); next; next = queue.shift()) await run(next, account);
  }),
);
writeFileSync(
  join(out, `report-${quality}${measure ? '-measure' : ''}.json`),
  JSON.stringify(report, null, 2),
);
await browser.close();
