import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, type BrowserContext, chromium, type Page } from '@playwright/test';
import { questionBank } from '../../api/src/realtime/trolley-questions';

/**
 * README の画像を撮る（rnakaa/family-tree#20）。
 *
 *   make demo                                   # 別の端末で、デモを立ち上げておく
 *   pnpm --filter @family-tree/web screenshots  # docs/images/ に書き出す
 *
 * 画面の大きさ・言語・日付・動きを減らす設定を決めて撮るので、撮り直しても同じような絵になる。
 * 使うのは架空のデモのデータだけ（実在の家族は写さない）。
 * 画像は JPEG（1枚100KBほど）。ffmpeg（libwebp）があれば、動きのわかるアニメーション（WebP）も2本作る。
 */

const base = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:4173';
const out = fileURLToPath(new URL('../../../docs/images/', import.meta.url));
const viewport = { width: 1440, height: 900 };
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
  options: { video?: string; small?: boolean } = {},
): Promise<Signed> {
  const context = await browser.newContext({
    // 2人目は広場にいるだけなので、小さな画面にして描く手間を減らす（GPUのない端末で重くなるため）。
    viewport: options.small ? { width: 480, height: 320 } : viewport,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    reducedMotion: 'reduce',
    colorScheme: 'light',
    ...(options.video
      ? { recordVideo: { dir: options.video, size: { width: 960, height: 600 } } }
      : {}),
  });
  const page = await context.newPage();
  const openedAt = Date.now();
  await page.addInitScript(() => localStorage.setItem('PARAGLIDE_LOCALE', 'ja'));
  await page.goto(`${base}/login`);
  await page.getByLabel('メールアドレス').fill(account.email);
  await page.getByLabel('パスワード').fill(account.password);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  // 案内ツアーが重ならないよう、見たことにしておく（案内そのものは別に撮る）。
  for (const tour of ['claim-self', 'welcome', 'plaza', 'first-theme']) {
    await page.request.put(`${base}/api/v1/me/onboarding/${tour}`, {
      data: { version: 1000, status: 'completed' },
    });
  }
  const me = (await (await page.request.get(`${base}/api/v1/me`)).json()) as { name: string };
  return { context, page, name: me.name, openedAt };
}

async function shot(page: Page, name: string): Promise<void> {
  const path = `${out}${name}.jpg`;
  await page.screenshot({ path, type: 'jpeg', quality: 82 });
  console.log(`  docs/images/${name}.jpg  ${Math.round(statSync(path).size / 1024)}KB`);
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
    'fps=10,scale=640:-1:flags=lanczos',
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

async function main(): Promise<void> {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    // GPUのない端末でも、地図とひろば（WebGL）を描けるようにする。
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle'],
  });
  console.log(`${base} を撮ります`);

  // ログイン画面（ログインしていない状態）。
  {
    const context = await browser.newContext({
      viewport,
      locale: 'ja-JP',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${base}/login`);
    await page.waitForTimeout(2500);
    await shot(page, 'login');
    await context.close();
  }

  const owner = await signIn(browser, accounts.owner);
  const { page } = owner;
  const me = (await (await page.request.get(`${base}/api/v1/me`)).json()) as {
    personId: string | null;
  };

  // 家系図と、自分のページ。
  await page.goto(`${base}/${me.personId ? `?person=${me.personId}` : ''}`);
  await page.locator('[data-person-id]').first().waitFor();
  await page.waitForTimeout(3000);
  await shot(page, 'tree');

  await page.goto(`${base}/timeline`);
  await page.locator('[data-timeline="scroll"] article').first().waitFor();
  await page.waitForTimeout(1500);
  await shot(page, 'timeline');

  await page.goto(`${base}/map`);
  await page.locator('.maplibregl-marker:visible').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(8000);
  await shot(page, 'map');

  await page.goto(`${base}/plaza/avatar`);
  await page.waitForTimeout(5000);
  await shot(page, 'avatar');

  // はじめての案内：「ここを押しましょう」と光っているところ。撮ったら、また見たことにしておく。
  await page.request.put(`${base}/api/v1/me/onboarding/welcome`, {
    data: { version: 1, status: 'reset' },
  });
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: 'はじめる' }).click({ timeout: 15_000 });
  // 「自分」を押して自分のページを見たあと、「「年表」へ行きましょう」とナビが光るところ。
  await page.locator('[data-tour-target]').click();
  await page.getByRole('dialog', { name: 'その人のページ' }).waitFor();
  await page.getByRole('button', { name: '次へ', exact: true }).click();
  await page.locator('[data-tour="nav-timeline"][data-tour-target]').waitFor();
  await page.waitForTimeout(2000);
  await shot(page, 'tour');
  await page.request.put(`${base}/api/v1/me/onboarding/welcome`, {
    data: { version: 1000, status: 'completed' },
  });

  // ひろば。2人目も入れて、家族が集まっているところを撮る。
  const second = await signIn(browser, accounts.second, { small: true });
  for (const [name, date] of [
    ['plaza', '2026-04-05T11'],
    ['plaza-winter', '2026-12-24T19'],
  ] as const) {
    await enterPlaza(second.page, date);
    await enterPlaza(page, date);
    await page.waitForTimeout(9000);
    await shot(page, name);
  }

  // チェス：2人で数手指したところ。
  await startGame(owner, second, 'チェス');
  await page.getByTestId('chess').waitFor();
  const ownerIsWhite = (await page.getByTestId('player-white').innerText()).includes('あなた');
  const [white, black] = ownerIsWhite ? [page, second.page] : [second.page, page];
  await chessMove(white, 'e2', 'e4');
  await chessMove(black, 'e7', 'e5');
  await chessMove(white, 'g1', 'f3');
  await chessMove(black, 'b8', 'c6');
  await white.waitForTimeout(2000);
  await shot(white, 'chess');
  await second.context.close();
  await owner.context.close();

  // トロッコと、ひろばを歩くところは、録画してアニメーションにもする。
  const ffmpeg = canAnimate();
  if (!ffmpeg) console.log('  ffmpeg（libwebp）がないので、アニメーションは作りません');
  const videos = mkdtempSync(join(tmpdir(), 'family-tree-shots-'));
  const host = await signIn(browser, accounts.owner, { video: ffmpeg ? videos : undefined });
  const guest = await signIn(browser, accounts.second, { small: true });
  // 録画の中での時刻（秒）。
  const at = () => (Date.now() - host.openedAt) / 1000;

  // ひろばを歩き、手をふる。
  await enterPlaza(guest.page, '2026-04-05T15');
  await enterPlaza(host.page, '2026-04-05T15');
  await host.page.waitForTimeout(6000);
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
  await host.page.getByTestId(`side-${side}`).click();
  await guest.page.getByTestId(`side-${side}`).click();
  await guest.page.getByTestId('lock-in').click();
  await host.page.getByTestId('lock-in').click();
  // 走り出すところから、分かれ道を正しい方へ進んで喜ぶところまで。
  await host.page
    .locator('[data-testid="trolley"][data-outcome="correct"]')
    .waitFor({ timeout: 15_000 });
  const decidedAt = at();
  await host.page.waitForTimeout(4500);
  await guest.context.close();

  const video = await host.page.video()?.path();
  await host.context.close();
  if (ffmpeg && video) {
    toAnimation(video, 'plaza-walk', walkFrom, Math.min(7, walkTo - walkFrom));
    toAnimation(video, 'trolley-ride', decidedAt - 3, 7);
  }
  rmSync(videos, { recursive: true, force: true });

  await browser.close();
  console.log('できました。');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
