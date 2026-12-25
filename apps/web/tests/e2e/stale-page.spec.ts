import { expect, type Page, test } from '@playwright/test';
import { openTree } from './helpers';

/**
 * 新しい版が出たときの、開いたままの画面。
 * サーバーに聞きに行く「いまの版」だけを差し替えて、出た直後を作る。読み込み直しても中身は同じ版なので、
 * 「変わらなくても、くり返さない」ことも一緒に確かめられる。
 */
test.use({ serviceWorkers: 'block' });

const notice = (page: Page) => page.getByTestId('update-notice');

/** 新しい版を出す。返した数えで、画面を読み込んだ回数が分かる。 */
async function release(page: Page): Promise<void> {
  await page.route(/\/\?fresh=/, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<script type="module" src="/assets/index-NEXT.js"></script>',
    }),
  );
}
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads += 1;
  });
  return () => loads;
}
/** 知らせの中のボタンを押す（少したつと丸に縮むので、縮んでいたら開いてから）。 */
async function pressInNotice(page: Page, name: string): Promise<void> {
  const button = notice(page).getByRole('button', { name, exact: true });
  const small = notice(page).getByRole('button', { name: '新しい版があります' });
  await expect(button.or(small)).toBeVisible();
  if (await small.isVisible()) await small.click();
  await button.click();
}
/** ほかのタブやアプリから、この画面に戻ってきたことにする。 */
async function comeBack(page: Page): Promise<void> {
  const asked = page.waitForResponse(/\/\?fresh=/);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await asked;
}
/** 触っている人の画面で、数分ごとの確かめが来たことにする。 */
async function periodicCheck(page: Page): Promise<void> {
  await page.keyboard.press('Shift');
  const asked = page.waitForResponse(/\/\?fresh=/);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await asked;
}
const people = (page: Page) => page.getByRole('heading', { level: 1 });

test('何も途中でなければ、戻ってきたときに一度だけ、静かに変わる', async ({ page }) => {
  const loads = countLoads(page);
  await page.goto('/people');
  await expect(people(page)).toBeVisible();
  await release(page);
  await page.keyboard.press('Shift');
  const reloaded = page.waitForEvent('load');
  await comeBack(page);
  await reloaded;
  await expect(people(page)).toBeVisible();
  expect(loads()).toBe(2);
  // 読み込み直しても古い版のままなら、もうくり返さない。
  await comeBack(page);
  await comeBack(page);
  await page.waitForTimeout(1500);
  expect(loads()).toBe(2);
});

test('触っているあいだは変えず、次の画面の移動で変わる', async ({ page }) => {
  await page.goto('/people');
  await expect(people(page)).toBeVisible();
  const loads = countLoads(page);
  await release(page);
  await periodicCheck(page);
  await page.waitForTimeout(1000);
  expect(loads()).toBe(0);
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('link', { name: '年表' }).filter({ visible: true }).click();
  await expect.poll(loads).toBe(1);
  await expect(page).toHaveURL(/\/timeline$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('打っている途中は変えずに知らせ、押したら変わる', async ({ page }) => {
  // 触ったあとの家系図を同じページで読み込み直すと、GPU のない環境では描き直しに何十秒もかかる。
  test.setTimeout(150_000);
  await openTree(page);
  const loads = countLoads(page);
  await page.getByRole('button', { name: '人を追加', exact: true }).click();
  const given = page.getByLabel('名', { exact: true });
  await given.fill('書きかけ');
  await release(page);
  await comeBack(page);
  await expect(notice(page)).toBeVisible();
  // 知らせを閉じても、書きかけの窓は閉じない。
  await pressInNotice(page, '閉じる');
  await expect(notice(page)).toHaveCount(0);
  await expect(given).toHaveValue('書きかけ');
  expect(loads()).toBe(0);
  await comeBack(page);
  await pressInNotice(page, '更新する');
  await expect.poll(loads).toBe(1);
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 100_000 });
});

test('ゲームの側にいるあいだは変えない。家系図へ移ると変わる', async ({ page }) => {
  await page.goto('/plaza/games');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  const loads = countLoads(page);
  await release(page);
  await comeBack(page);
  await expect(notice(page)).toBeVisible();
  await page.getByRole('link', { name: '実績', exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/plaza\/achievements$/);
  expect(loads()).toBe(0);
  await page.locator('[data-tour="nav-switch"]').filter({ visible: true }).click();
  await expect.poll(loads).toBe(1);
  // ゲームの側に戻されず、家系図が開く。
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 40_000 });
  await expect(page).toHaveURL(/\/$/);
});

test('画面の部品がもう無いときは、一度だけ読み込み直す', async ({ page }) => {
  let missing = true;
  await page.route(/\/assets\/SettingsPage-.*\.js$/, (route) =>
    missing ? route.fulfill({ status: 404 }) : route.continue(),
  );
  await page.goto('/people');
  await expect(people(page)).toBeVisible();
  const loads = countLoads(page);
  page.on('framenavigated', () => {
    if (loads() > 0) missing = false;
  });
  await page.getByRole('link', { name: '設定' }).filter({ visible: true }).click();
  await expect.poll(loads).toBe(1);
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
});

test('読み込み直しても部品が無ければ、くり返さず、真っ白にもしない', async ({ page }) => {
  await page.route(/\/assets\/SettingsPage-.*\.js$/, (route) => route.fulfill({ status: 404 }));
  const loads = countLoads(page);
  await page.goto('/settings');
  await expect(page.getByTestId('page-error')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(loads()).toBe(2);
  await expect(page.getByRole('button', { name: '読み込み直す' })).toBeVisible();
});

test('版を聞いているあいだに同じ失敗がもう一度出ても、読み込み直しは一度だけ', async ({ page }) => {
  await page.route(/\/assets\/SettingsPage-.*\.js$/, (route) => route.fulfill({ status: 404 }));
  await page.goto('/people');
  await expect(people(page)).toBeVisible();
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(/\/\?fresh=/, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  const loads = countLoads(page);
  const go = (name: string) => page.getByRole('link', { name }).filter({ visible: true }).click();
  const asked = page.waitForRequest(/\/\?fresh=/);
  await go('設定');
  await asked;
  await expect(people(page)).toHaveCount(0);
  await go('人物');
  await expect(people(page)).toBeVisible();
  await go('設定');
  await expect(people(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  answer();
  await expect(page.getByTestId('page-error')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  expect(loads()).toBe(1);
});

test('版が変わった直後に部品も無いときも、読み込み直しは一度だけ', async ({ page }) => {
  await release(page);
  await page.route(/\/assets\/SettingsPage-.*\.js$/, (route) => route.fulfill({ status: 404 }));
  const loads = countLoads(page);
  await page.goto('/settings', { waitUntil: 'commit' });
  await expect(page.getByTestId('page-error')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(loads()).toBe(2);
});
