import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, openTree } from './helpers';

/** ログインのあとの選ぶ画面と、「家系図」「ゲーム」の2つの側。 */

const nav = (page: Page, name: string) => page.locator(`[data-tour="nav-${name}"]:visible`);

/** ログインした直後と同じ状態（まだどちらも選んでいない）にする。 */
async function undecide(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.evaluate(() => {
    localStorage.removeItem('family-tree.side');
    localStorage.setItem('family-tree.choose', '1');
  });
}

test('まだ選んでいなければ、/ を開くと選ぶ画面になり、選んだ側が次から直接開く', async ({
  page,
}) => {
  test.slow();
  await undecide(page);
  await page.goto('/');
  await page.waitForURL('/start');
  // 選ぶ画面には、ナビを出さない。
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.locator('[data-tour="start-games"]').click();
  await page.waitForURL('/plaza');
  await expect(nav(page, 'plaza')).toHaveAttribute('aria-current', 'page');

  await page.goto('/');
  await page.waitForURL('/plaza');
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
