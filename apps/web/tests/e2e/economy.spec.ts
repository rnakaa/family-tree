import { expect, type Page, test } from '@playwright/test';
import { secondStateFile } from './helpers';

/** オーナー向けの、ひろばの経済（rnakaa/family-tree#30）。 */

/** 経済の設定を既定の値に戻す（テスト用のアカウントはオーナー）。 */
async function resetConfig(page: Page): Promise<void> {
  const overview = (await (await page.request.get('/api/v1/admin/plaza/economy')).json()) as {
    defaults: unknown;
  };
  const response = await page.request.put('/api/v1/admin/plaza/config', {
    data: overview.defaults,
  });
  expect(response.ok()).toBe(true);
}

async function seedPrice(page: Page): Promise<number | undefined> {
  const listing = (await (await page.request.get('/api/v1/plaza/store')).json()) as {
    items: { itemId: string; price: number }[];
  };
  return listing.items.find((entry) => entry.itemId === 'seed-tulip')?.price;
}

test('オーナーは経済の様子を見て、値段の倍率を変えられる。ほかの人には見えない（#30）', async ({
  page,
  browser,
}) => {
  test.slow();
  await resetConfig(page);
  const base = await seedPrice(page);
  expect(base).toBeGreaterThan(0);
  try {
    await page.goto('/settings#economy');
    const section = page.locator('#economy');
    await expect(section.getByTestId('economy-summary')).toBeVisible({ timeout: 20_000 });
    await expect(section.getByTestId('economy-total')).toHaveText(/\d/);
    await expect(section.getByTestId('economy-chart')).toBeVisible();
    await expect(section.getByTestId('economy-rarity')).toContainText('レア');

    // 花の種の値段を2倍にすると、お店の値段が変わる。
    await section.getByLabel('花の種', { exact: true }).fill('200');
    await expect(section.getByText('元の値 100')).toBeVisible();
    await section.getByTestId('economy-save').click();
    await expect(section.getByText('保存しました')).toBeVisible();
    await expect.poll(() => seedPrice(page)).toBe(base! * 2);

    // 元の値に戻す。
    await section.getByRole('button', { name: '元の値に戻す' }).click();
    await section.getByTestId('economy-save').click();
    await expect.poll(() => seedPrice(page)).toBe(base);
  } finally {
    await resetConfig(page);
  }

  // オーナーと管理者のほかは、画面にも出ず、API でも断る。
  const context = await browser.newContext({ storageState: secondStateFile });
  try {
    const other = await context.newPage();
    await other.goto('/settings');
    await expect(other.getByRole('heading', { name: 'アカウント' }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(other.locator('#economy')).toHaveCount(0);
    expect((await other.request.get('/api/v1/admin/plaza/economy')).status()).toBe(403);
  } finally {
    await context.close();
  }
});
