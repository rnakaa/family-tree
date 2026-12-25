import { expect, type Page, test } from '@playwright/test';
import { account, answerLater, closeStampCard, openTree, stateFile } from './helpers';

/** 「家系図」と「ゲーム」の2つの側と、ログイン・登録のあとに開く画面。 */

const nav = (page: Page, name: string) => page.locator(`[data-tour="nav-${name}"]:visible`);

/** 家系図が開いて、人が並んでいる。 */
async function expectTree(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 30_000 });
  await expect(nav(page, 'tree')).toHaveAttribute('aria-current', 'page');
}

test.describe('ログインしていない人', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('ログインすると家系図が開く（前の人がゲームの側にいた端末でも）', async ({ page }) => {
    test.slow();
    await page.goto('/login');
    await page.evaluate(() => localStorage.setItem('family-tree.side', 'games'));
    await page.reload();
    await page.getByLabel('メールアドレス').fill(account.email);
    await page.getByLabel('パスワード').fill(account.password);
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await expectTree(page);
    // 開き直しても、家系図のまま。
    await page.goto('/');
    await expectTree(page);
  });

  test('お知らせなどの行き先つきのリンクは、ログインのあと、その画面を開く', async ({ page }) => {
    test.slow();
    await page.goto('/people');
    await page.waitForURL(/\/login/);
    await page.getByLabel('メールアドレス').fill(account.email);
    await page.getByLabel('パスワード').fill(account.password);
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await page.waitForURL('/people');
    await expect(nav(page, 'people')).toHaveAttribute('aria-current', 'page');
  });

  test('登録すると家系図が開き、はじめての案内が始まる', async ({ page, browser }) => {
    test.slow();
    const owner = await browser.newContext({ storageState: stateFile });
    const email = `joined-${Date.now()}@example.com`;
    const invited = await owner.request.post('/api/v1/invitations', {
      data: { email, role: 'viewer', locale: 'ja', sendEmail: false },
    });
    const { url } = (await invited.json()) as { url: string };
    await owner.close();

    await page.goto(new URL(url).pathname);
    await page.getByLabel('お名前').fill('新しい家族');
    await page.getByLabel('パスワード').fill('familytree-joined');
    await page.locator('form button[type="submit"]').click();
    await expectTree(page);
    // 先に、家系図の中の自分をたずねる。
    await answerLater(page);
    await expect(page.getByRole('dialog', { name: 'ようこそ' })).toBeVisible();
  });
});

test('前にあった選ぶ画面（/start）の古いリンクは、家系図を開く', async ({ page }) => {
  test.slow();
  await page.goto('/settings');
  await page.evaluate(() => localStorage.setItem('family-tree.side', 'games'));
  await page.goto('/start');
  await expectTree(page);
});

test('開き直すと、前に使っていた側が開く', async ({ page }) => {
  test.slow();
  await openTree(page);
  await page.goto('/plaza/games');
  await expect(nav(page, 'games')).toHaveAttribute('aria-current', 'page');
  // openTree は開くたびに「家系図」を書き込むので、新しいタブで確かめる。
  const again = await page.context().newPage();
  await again.goto('/');
  await again.waitForURL('/plaza');
});

test('ゲームへ移るボタンは、ゲームを開くまで光って知らせ、開いたあとは静かになる', async ({
  page,
}) => {
  test.slow();
  await page.goto('/settings');
  await page.evaluate(() => {
    localStorage.setItem('family-tree.side', 'family');
    localStorage.removeItem('family-tree.games-found');
  });
  await page.goto('/people');
  await expect(nav(page, 'switch')).toHaveAttribute('data-inviting', 'true');
  await nav(page, 'switch').click();
  await page.waitForURL('/plaza');
  await closeStampCard(page);
  await nav(page, 'switch').click();
  await page.waitForURL('/');
  await expect(nav(page, 'switch')).not.toHaveAttribute('data-inviting');
});

test('ナビはいまいる側の画面だけを並べ、反対の側へは1回で移れる', async ({ page }) => {
  test.slow();
  await openTree(page);
  for (const name of ['tree', 'timeline', 'map', 'people', 'settings', 'switch'])
    await expect(nav(page, name)).toBeVisible();
  for (const name of ['plaza', 'games', 'garden', 'fishing', 'achievements'])
    await expect(nav(page, name)).toHaveCount(0);

  await nav(page, 'switch').click();
  await page.waitForURL('/plaza');
  await closeStampCard(page);
  for (const name of ['plaza', 'games', 'garden', 'fishing', 'achievements', 'switch'])
    await expect(nav(page, name)).toBeVisible();
  for (const name of ['tree', 'timeline', 'map', 'people'])
    await expect(nav(page, name)).toHaveCount(0);

  // 設定は、どちらの側でもない。前にいた側のナビのまま。
  await nav(page, 'settings').click();
  await page.waitForURL('/settings');
  await expect(nav(page, 'garden')).toBeVisible();
  await nav(page, 'switch').click();
  await page.waitForURL('/');
  await expect(nav(page, 'tree')).toHaveAttribute('aria-current', 'page');
});

test('ゲームの側から開き直しても、人物へのリンクはその人を開く', async ({ page }) => {
  await openTree(page);
  const id = await page.locator('[data-person-id]').first().getAttribute('data-person-id');
  await page.goto('/plaza/games');
  await page.goto(`/?person=${id}`);
  await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
});

test('人物の一覧で、名前からさがして、その人のページを開ける', async ({ page }) => {
  await page.goto('/people');
  const list = page.getByTestId('people-list').getByRole('listitem');
  await list.first().waitFor();
  const all = await list.count();
  await page.getByRole('searchbox', { name: '名前でさがす' }).fill('やまだ');
  await expect.poll(() => list.count()).toBeLessThan(all);
  await list.first().getByRole('button').first().click();
  await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
});

test('ゲームの部屋の一覧から、部屋に入れる', async ({ page }) => {
  test.slow();
  await page.goto('/plaza/games');
  await page.locator('[data-game="chess"]').click();
  await page.waitForURL(/\/plaza\/chess\/.+/, { timeout: 60_000 });
  await expect(nav(page, 'games')).toHaveAttribute('aria-current', 'page');
});

test('ないアドレスを開くと、案内が出て、家系図へもひろばへも戻れる', async ({ page }) => {
  // ひろばの中のアドレスでも、家系図へ戻るボタンは家系図を開く。
  await page.goto('/plaza/no-such-page');
  const notFound = page.getByTestId('not-found');
  await expect(notFound.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
  await notFound.getByRole('link', { name: '家系図へ戻る' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/no-such-page');
  await notFound.getByRole('link', { name: 'ひろばへ戻る' }).click();
  await expect(page).toHaveURL(/\/plaza$/);
});
