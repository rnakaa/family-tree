import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, type BrowserContext, chromium, type Page } from '@playwright/test';
import sharp from 'sharp';
import { questionBank } from '../../api/src/realtime/trolley-questions';

/**
 * README の画像を撮る（rnakaa/family-tree#20）。使い方は docs/DEVELOPMENT.md の「README の画像を撮り直す」。
 *
 *   make demo                                           # 別の端末で、デモを立ち上げておく
 *   pnpm --filter @family-tree/web screenshots          # 全部を docs/images/ に書き出す
 *   pnpm --filter @family-tree/web screenshots map film # 名前を並べると、その部分だけ
 *
 * 画面の大きさ・言語・日付を決めて撮るので、撮り直しても同じような絵になる。
 * 使うのは架空のデモのデータだけ（実在の家族は写さない）。
 * 地図の動き（film・intro）は、ブラウザの時計を1コマずつ進めて撮るので、GPU のない端末でも滑らかになる。
 * ひろばとトロッコの動き（play）は録画から作るので、ffmpeg（libwebp）が要る。
 */

const base = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:4173';
const out = fileURLToPath(new URL('../../../docs/images/', import.meta.url));
const viewport = { width: 1280, height: 800 };
/** 録画する画面の大きさ（GPU のない端末でも、動きが追いつく大きさ）。 */
const filmSize = { width: 960, height: 600 };
/** 静止画の細かさ。README では 900px ほどで出るので、細かい画面でもぼけない。 */
const sharpness = 1.5;
const accounts = {
  owner: { email: 'demo@example.com', password: 'familytree1' },
  second: { email: 'demo2@example.com', password: 'familytree2' },
};

/** 問題文 → 正しい答え（トロッコで、2人とも正しい側へ寄るため）。 */
const answers = new Map(
  (['ja', 'en', 'ru'] as const).flatMap((locale) =>
    questionBank.map((question) => [question.text[locale], question.correct[locale]] as const),
  ),
);

interface Signed {
  context: BrowserContext;
  page: Page;
  name: string;
  /** ページを開いた時刻（録画はここから始まる）。 */
  openedAt: number;
}

async function signIn(
  browser: Browser,
  account: { email: string; password: string },
  options: {
    video?: string;
    small?: boolean;
    dark?: boolean;
    /** 演出を動かす（地図とログインの灯り）。ふだんは止めて、同じ絵にする。 */
    moving?: boolean;
    full?: boolean;
    scale?: number;
    /** 画面の言語（ふだんは日本語）。 */
    language?: 'ja' | 'en';
    /** 案内を、見ていないままにしておく。 */
    fresh?: boolean;
  } = {},
): Promise<Signed> {
  const context = await browser.newContext({
    // 2人目は広場にいるだけなので、小さな画面にして描く手間を減らす（GPUのない端末で重くなるため）。
    viewport: options.small ? { width: 480, height: 320 } : options.video ? filmSize : viewport,
    deviceScaleFactor: options.small || options.video ? 1 : (options.scale ?? sharpness),
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    reducedMotion: options.moving ? 'no-preference' : 'reduce',
    colorScheme: options.dark ? 'dark' : 'light',
    ...(options.video ? { recordVideo: { dir: options.video, size: filmSize } } : {}),
  });
  if (options.full) await drawInFull(context);
  const signed = await context.request.post(`${base}/api/auth/sign-in/email`, {
    data: account,
    headers: { origin: base },
  });
  if (!signed.ok()) throw new Error(`ログインできません（${signed.status()}）`);
  // 案内ツアーが重ならないよう、見たことにしておく（案内そのものは別に撮る）。
  if (!options.fresh) {
    for (const tour of ['claim-self', 'welcome', 'plaza', 'first-theme']) {
      await context.request.put(`${base}/api/v1/me/onboarding/${tour}`, {
        data: { version: 1000, status: 'completed' },
      });
    }
    // ひろばの「はじめまして」の札が出ないよう、いまのアバターを保存しておく。
    const { avatar } = (await (
      await context.request.get(`${base}/api/v1/plaza/avatar`)
    ).json()) as {
      avatar: object;
    };
    await context.request.put(`${base}/api/v1/plaza/avatar`, { data: avatar });
  }
  const me = (await (await context.request.get(`${base}/api/v1/me`)).json()) as { name: string };
  await context.addInitScript(
    (language) => localStorage.setItem('PARAGLIDE_LOCALE', language),
    options.language ?? 'ja',
  );
  const page = await context.newPage();
  return { context, page, name: me.name, openedAt: Date.now() };
}

function report(file: string): void {
  console.log(`  docs/images/${file}  ${Math.round(statSync(`${out}${file}`).size / 1024)}KB`);
}

async function shot(
  page: Page,
  name: string,
  clip?: { x: number; y: number; width: number; height: number },
): Promise<void> {
  // 細かい点の多い画面でも 400KB に収まるまで、少しずつ軽くする。
  const image = sharp(await page.screenshot({ clip, timeout: 180_000 }));
  for (const quality of [86, 80, 74, 66, 58]) {
    const { size } = await image
      .clone()
      .webp({ quality, effort: 6, smartSubsample: true })
      .toFile(`${out}${name}.webp`);
    if (size <= 390 * 1024) break;
  }
  report(`${name}.webp`);
}

/**
 * GPU のある端末と同じ描き方をさせる。この画面は GPU がないと、動かない絵や粗い絵に切り替わるため。
 * 撮影のあいだだけ、描画の部品の名前を隠す。
 */
async function drawInFull(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      const [kind, options] = args as [string, WebGLContextAttributes | undefined];
      const next = options && { ...options, failIfMajorPerformanceCaveat: false };
      return (getContext as (...a: unknown[]) => unknown).call(this, kind, next);
    } as typeof getContext;
    for (const gl of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const { getParameter } = gl.prototype;
      gl.prototype.getParameter = function (name: number) {
        return name === 0x9246 ? 'screenshots' : getParameter.call(this, name);
      };
    }
    // 地球は、描き終わるのが遅いと粗くなる。時計を止めて撮るので、いつも「描き終わった」と答える。
    WebGL2RenderingContext.prototype.getSyncParameter = function () {
      return this.SIGNALED;
    };
  });
}

/** 時計を止めて、1コマぶん（40ミリ秒）ずつ進める。描き終わるのを待つので、遅い端末でもコマが飛ばない。 */
const TICK = 40;
async function advance(page: Page, ms: number): Promise<void> {
  for (let gone = 0; gone < ms; gone += TICK) await page.clock.fastForward(TICK);
}

/** 時計を進めながら1コマずつ撮り、アニメーション（WebP）にする。speed は、見せる速さ（1 なら実際の速さ）。 */
async function film(
  page: Page,
  name: string,
  options: { seconds: number; ticks: number; speed: number; width: number; quality: number },
): Promise<void> {
  const step = TICK * options.ticks;
  const frames: Buffer[] = [];
  for (let gone = 0; gone < options.seconds * 1000; gone += step) {
    await advance(page, step);
    frames.push(
      await sharp(await page.screenshot())
        .resize(options.width)
        .png()
        .toBuffer(),
    );
  }
  const delay = frames.map(() => Math.round(step / options.speed));
  // 終わりの絵は、少し長く見せてから繰り返す。
  delay[delay.length - 1] = 2500;
  await sharp(frames, { join: { animated: true } })
    .webp({ quality: options.quality, effort: 5, loop: 0, delay })
    .toFile(`${out}${name}.webp`);
  report(`${name}.webp`);
}

async function enterPlaza(page: Page, date: string): Promise<void> {
  await page.goto(`${base}/plaza?date=${date}`);
  await page.locator('[data-plaza-status="open"]').waitFor({ state: 'attached', timeout: 60_000 });
  // その日に初めて来るとスタンプカード（#23）が出るので、閉じてから撮る。
  await page.locator('[data-daily]:not([data-daily="loading"])').waitFor({
    state: 'attached',
    timeout: 60_000,
  });
  if ((await page.locator('[data-daily]').getAttribute('data-daily')) === 'shown') {
    await page.getByTestId('stamp-close').click();
  }
}

/** 入口まで歩いて部屋に入り、2人目を招いて、はじめる。 */
async function startGame(host: Signed, guest: Signed, game: 'チェス' | 'トロッコ'): Promise<void> {
  // ゲームでは2人目も盤やボタンを押すので、ふつうの大きさに戻す。
  await guest.page.setViewportSize({ width: 1024, height: 700 });
  await host.page.getByRole('button', { name: 'あそび場' }).click();
  await host.page.getByRole('button', { name: `${game}へ歩いていく` }).click();
  await host.page
    .getByTestId('portal-dialog')
    .getByRole('button', { name: 'はい' })
    .click({ timeout: 60_000 });
  await host.page.waitForURL(/\/plaza\/[a-z]+\/[a-z0-9]{6}$/);
  await host.page
    .getByTestId('invite-candidate')
    .filter({ hasText: guest.name })
    .getByRole('button', { name: '招待' })
    .click();
  await guest.page.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
  await guest.page.waitForURL(host.page.url());
  // 1人でもはじめられるゲームがあるので、2人目が部屋に着くまで待つ。
  await host.page.getByTestId('room-member').nth(1).waitFor();
  await host.page.getByTestId('room-start').click();
}

/** 'e2' → チェスのマスの番号（a8 が 0）。 */
const square = (name: string) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97);

async function chessMove(page: Page, from: string, to: string): Promise<void> {
  await page.getByTestId(`sq-${square(from)}`).click();
  await page.getByTestId(`sq-${square(to)}`).click();
  await page.waitForTimeout(900);
}

/** トロッコの問題が出るのを待ち、正しい側を返す。 */
async function correctSide(page: Page, round: number): Promise<'left' | 'right'> {
  await page
    .locator(`[data-testid="trolley"][data-phase="question"][data-round="${round}"]`)
    .waitFor({ timeout: 20_000 });
  const text = await page.getByTestId('question-text').innerText();
  // 答えを丸ごと比べる（「0度」と「100度」のような部分一致を避ける）。
  const left = await page.getByTestId('side-left').locator('.trolley-plate__text').innerText();
  return left === answers.get(text) ? 'left' : 'right';
}

/**
 * 録画（webm）の一部を、README 向けの小さなアニメーション（WebP）にする。
 * GIF より半分ほど小さく、色もきれいに出る（GitHub の README でも動く）。
 */
function toAnimation(video: string, name: string, from: number, seconds: number): void {
  const path = `${out}${name}.webp`;
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    String(Math.max(0, from)),
    '-t',
    String(seconds),
    '-i',
    video,
    '-vf',
    'fps=10,scale=800:-1:flags=lanczos',
    '-c:v',
    'libwebp_anim',
    '-lossless',
    '0',
    '-quality',
    '70',
    '-compression_level',
    '6',
    '-loop',
    '0',
    '-an',
    path,
  ]);
  console.log(`  docs/images/${name}.webp  ${Math.round(statSync(path).size / 1024)}KB`);
}

/** ffmpeg があり、アニメーションの WebP を書けるか。 */
function canAnimate(): boolean {
  try {
    return execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).includes(
      'libwebp_anim',
    );
  } catch {
    return false;
  }
}

/** 地図を開き、灯りの層ができるまで待つ。 */
async function openMap(page: Page, mode: 'globe' | 'flat' | 'relief', seen: boolean) {
  await page.addInitScript(
    ([value, shown]) => {
      localStorage.setItem('family-tree.map-mode', value!);
      if (shown) localStorage.setItem('family-tree.map-lights-shown', '1');
    },
    [mode, seen ? '1' : ''] as const,
  );
  await page.clock.install();
  await page.goto(`${base}/map`);
  await page.locator('canvas.maplibregl-canvas + canvas').waitFor({ state: 'attached' });
  await page.clock.pauseAt(Date.now() + 1000);
}

/** 地図の操作の欄をたたむ。 */
async function foldPanel(page: Page) {
  await page.locator('[data-tour="map-panel"] button[aria-expanded]').click();
}

/** 地球だけを見せる絵のために、操作の欄を隠す。 */
const onlyGlobe = `body *:not(:has(.map-lights)):not(.map-lights):not(.map-lights *) { visibility: hidden !important; }
  .maplibregl-control-container, .family-marker { visibility: hidden !important; }`;

/** 地図データの出典を、たたまずに出しておく（細かい地図は OpenStreetMap のもの）。 */
async function showAttribution(page: Page) {
  const credit = page.locator('details.maplibregl-ctrl-attrib');
  await credit.evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
    element.classList.add('maplibregl-compact-show');
  });
}

const parts: Record<string, (browser: Browser) => Promise<void>> = {
  /** 夜の地球儀（README の先頭と、操作のある画面）。 */
  async globe(browser) {
    const { page, context } = await signIn(browser, accounts.owner, {
      moving: true,
      dark: true,
      full: true,
    });
    await openMap(page, 'globe', true);
    await advance(page, 5600);
    await shot(page, 'map-globe');
    await page.addStyleTag({ content: onlyGlobe });
    await page.setViewportSize({ width: 1280, height: 720 });
    await advance(page, 200);
    await page.clock.runFor(200);
    await shot(page, 'hero', { x: 140, y: 40, width: 1000, height: 600 });
    await context.close();
  },

  /** 英語の画面の地球儀（README の英語の節）。 */
  async 'globe-en'(browser) {
    const { page, context } = await signIn(browser, accounts.owner, {
      moving: true,
      dark: true,
      full: true,
      language: 'en',
    });
    await openMap(page, 'globe', true);
    await advance(page, 5600);
    await shot(page, 'map-globe-en');
    await context.close();
  },

  /** 平面と立体。小さく並べるので、操作の欄はたたむ。 */
  async map(browser) {
    for (const mode of ['flat', 'relief'] as const) {
      const { page, context } = await signIn(browser, accounts.owner, {
        moving: true,
        dark: true,
        full: true,
      });
      await openMap(page, mode, true);
      await foldPanel(page);
      await advance(page, 6000);
      await page.waitForTimeout(4000); // 細かい地図のタイルが届くのを待つ。
      await advance(page, 1000);
      await showAttribution(page);
      await shot(page, `map-${mode}`);
      await context.close();
    }
  },

  /** 「一族の広がりを再生」。 */
  async film(browser) {
    const { page, context } = await signIn(browser, accounts.owner, {
      moving: true,
      dark: true,
      full: true,
      scale: 1,
    });
    // 地名の集まるところが小さくならないよう、画面をしぼり、操作の欄をたたむ。
    await page.setViewportSize({ width: 960, height: 640 });
    await openMap(page, 'globe', true);
    await foldPanel(page);
    await advance(page, 5600);
    await page.getByRole('button', { name: '一族の広がりを再生' }).click();
    await film(page, 'map-play', { seconds: 21, ticks: 3, speed: 1.4, width: 800, quality: 68 });
    await context.close();
  },

  /** 最初の演出の1場面と、演出のあとのログイン画面。 */
  async login(browser) {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      colorScheme: 'dark',
    });
    await drawInFull(context);
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(`${base}/login`);
    await page.getByTestId('join-entrance').waitFor({ state: 'attached' });
    await page.clock.pauseAt(Date.now() + 1000);
    await advance(page, 3600);
    await shot(page, 'opening');
    await advance(page, 19_000);
    await page.waitForTimeout(1500); // 入力欄がふわっと出る動きは、本物の時計で進む。
    await shot(page, 'login');
    await context.close();
  },

  /** 家系図・人物のページ・年表。明るい画面と暗い画面の両方。 */
  async family(browser) {
    for (const dark of [false, true]) {
      const { page, context } = await signIn(browser, accounts.owner, { dark });
      const suffix = dark ? '-dark' : '';
      const me = (await (await page.request.get(`${base}/api/v1/me`)).json()) as {
        personId: string;
      };
      await page.goto(`${base}/`);
      await page.locator('[data-person-id]').first().waitFor();
      await page.waitForTimeout(3000);
      await shot(page, `tree${suffix}`);
      if (!dark) {
        await page.goto(`${base}/?person=${me.personId}`);
        await page.locator('[data-tour="person-tabs"]').waitFor();
        await page.waitForTimeout(2500);
        await shot(page, 'person');
      }
      await page.goto(`${base}/timeline`);
      await page.locator('[data-timeline="scroll"] article').first().waitFor();
      await page.waitForTimeout(1500);
      await shot(page, `timeline${suffix}`);
      await context.close();
    }
  },

  /** はじめての人：「あなたはどなたですか？」と、案内の「地図」へ移るところ。 */
  async tour(browser) {
    const owner = await signIn(browser, accounts.owner);
    const email = `newcomer-${Date.now()}@example.com`;
    const password = 'familytree-newcomer';
    const invited = await owner.page.request.post(`${base}/api/v1/invitations`, {
      data: { email, role: 'editor', locale: 'ja', sendEmail: false },
    });
    const { url } = (await invited.json()) as { url: string };
    await owner.page.request.post(`${base}/api/v1/invitations/accept`, {
      data: { token: url.split('/invite/')[1], email, password, name: '山田 花子' },
    });
    await owner.context.close();
    const { page, context } = await signIn(browser, { email, password }, { fresh: true });
    await page.goto(`${base}/`);
    await page.getByTestId('claim-choose').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await shot(page, 'claim');
    await context.close();

    const demo = await signIn(browser, accounts.owner);
    await demo.page.request.put(`${base}/api/v1/me/onboarding/welcome`, {
      data: { version: 1, status: 'reset' },
    });
    await demo.page.goto(`${base}/`);
    await demo.page.getByRole('button', { name: 'はじめる' }).click({ timeout: 15_000 });
    await demo.page.locator('[data-tour-target]').click();
    await demo.page.getByRole('dialog', { name: 'その人のページ' }).waitFor();
    await demo.page.getByRole('button', { name: '次へ', exact: true }).click();
    await demo.page.locator('[data-tour="nav-timeline"][data-tour-target]').waitFor();
    await demo.page.waitForTimeout(2000);
    await shot(demo.page, 'tour');
    await demo.page.request.put(`${base}/api/v1/me/onboarding/welcome`, {
      data: { version: 1000, status: 'completed' },
    });
    await demo.context.close();
  },

  /** アバター作りと、春の昼・冬の夜のひろば。 */
  async plaza(browser) {
    const maker = await signIn(browser, accounts.owner, { full: true, scale: 1 });
    await maker.page.goto(`${base}/plaza/avatar`);
    await maker.page.waitForTimeout(6000);
    await shot(maker.page, 'avatar');
    await maker.context.close();

    // ひろばの全景は plaza-shots.ts で撮る（GPU のない PC でも、細かいところまで描いた絵になる）。
    const shots = mkdtempSync(join(tmpdir(), 'family-tree-plaza-'));
    const only = ['spring-noon-wide', 'winter-night-wide'];
    const script = fileURLToPath(new URL('./plaza-shots.ts', import.meta.url));
    execFileSync('tsx', [script, shots, '--software', '--jobs=1', `--only=${only}`], {
      env: { ...process.env, SCREENSHOT_BASE_URL: base },
    });
    for (const [index, name] of ['plaza', 'plaza-winter'].entries()) {
      await sharp(join(shots, `${only[index]}.jpg`))
        .webp({ quality: 80, effort: 6 })
        .toFile(`${out}${name}.webp`);
      report(`${name}.webp`);
    }
    rmSync(shots, { recursive: true, force: true });
  },

  /** チェス：2人で数手指したところ。 */
  async chess(browser) {
    const owner = await signIn(browser, accounts.owner);
    const second = await signIn(browser, accounts.second, { small: true });
    await enterPlaza(second.page, '2026-04-05T11');
    await enterPlaza(owner.page, '2026-04-05T11');
    await startGame(owner, second, 'チェス');
    await owner.page.getByTestId('chess').waitFor();
    const ownerIsWhite = (await owner.page.getByTestId('player-white').innerText()).includes(
      'あなた',
    );
    const [white, black] = ownerIsWhite ? [owner.page, second.page] : [second.page, owner.page];
    await chessMove(white, 'e2', 'e4');
    await chessMove(black, 'e7', 'e5');
    await chessMove(white, 'g1', 'f3');
    await chessMove(black, 'b8', 'c6');
    await owner.page.waitForTimeout(2000);
    await shot(owner.page, 'chess');
    await second.context.close();
    await owner.context.close();
  },

  /** ひろばを歩いて手をふるところと、トロッコの1問目。録画してアニメーションにする。 */
  async play(browser) {
    if (!canAnimate()) {
      console.log('  ffmpeg（libwebp）がないので、ひろばとトロッコの動きは作りません');
      return;
    }
    const videos = mkdtempSync(join(tmpdir(), 'family-tree-shots-'));
    const host = await signIn(browser, accounts.owner, { video: videos });
    const guest = await signIn(browser, accounts.second, { small: true });
    // 録画の中での時刻（秒）。
    const at = () => (Date.now() - host.openedAt) / 1000;

    // ひろばを歩き、手をふる。
    await enterPlaza(guest.page, '2026-04-05T15');
    await enterPlaza(host.page, '2026-04-05T15');
    // 上から降りてくるカメラが落ち着くまで待つ。
    await host.page.waitForTimeout(14_000);
    const walkFrom = at();
    for (const key of ['w', 'd', 'w']) {
      await host.page.keyboard.down(key);
      await host.page.waitForTimeout(1300);
      await host.page.keyboard.up(key);
    }
    await host.page.keyboard.press('1');
    await host.page.waitForTimeout(1800);
    const walkTo = at();

    // トロッコ：2人とも正しい側へ寄って、1問目を抜ける。
    await startGame(host, guest, 'トロッコ');
    const side = await correctSide(host.page, 0);
    await Promise.all(
      [host, guest].map(async ({ page }) => {
        await page.getByTestId(`side-${side}`).click();
        await page.getByTestId('lock-in').click();
      }),
    );
    // 走り出すところから、分かれ道を正しい方へ進んで喜ぶところまで。
    await host.page
      .locator('[data-testid="trolley"][data-outcome="correct"]')
      .waitFor({ timeout: 15_000 });
    const decidedAt = at();
    await host.page.waitForTimeout(4500);
    await guest.context.close();

    const video = await host.page.video()?.path();
    await host.context.close();
    if (video) {
      toAnimation(video, 'plaza-walk', walkFrom, Math.min(7, walkTo - walkFrom));
      toAnimation(video, 'trolley-ride', decidedAt - 2.2, 6.2);
    }
    rmSync(videos, { recursive: true, force: true });
  },
};

async function main(): Promise<void> {
  mkdirSync(out, { recursive: true });
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((name) => !parts[name]);
  if (unknown.length > 0)
    throw new Error(`${unknown.join('・')} はありません（${Object.keys(parts).join('・')}）`);
  const browser = await chromium.launch({
    // GPUのない端末でも、地図とひろば（WebGL）を描けるようにする。
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle'],
  });
  console.log(`${base} を撮ります`);
  for (const name of wanted.length > 0 ? wanted : Object.keys(parts)) await parts[name]!(browser);
  await browser.close();
  console.log('できました。');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
