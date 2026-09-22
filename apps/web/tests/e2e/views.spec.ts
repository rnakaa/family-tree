import { expect, test } from '@playwright/test';

/** 年表と地図（要件 6章「表示」）。 */
test.describe('年表', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/timeline');
    await expect(page.getByRole('heading', { name: '一族の年表' })).toBeVisible();
  });

  test('出来事が古い順に並ぶ（横）', async ({ page }) => {
    // 既定は横並び。年の列が左から右へ、古い順に並ぶ。
    const columns = page.locator('section[aria-label="一族の年表"] > ol > li');
    const texts = await columns.allInnerTexts();
    expect(texts.length).toBeGreaterThan(5);
    const years = texts.map((text) => Number(text.split('\n')[0]));
    expect(years).toEqual([...years].sort((a, b) => a - b));
    await expect(page.getByText('生まれる').first()).toBeVisible();
  });

  test('出来事が古い順に並ぶ（縦）', async ({ page }) => {
    await page.getByRole('radio', { name: '縦に並べる' }).click();
    const years = (await page.locator('ol > li > h2').allInnerTexts()).map(Number);
    expect(years.length).toBeGreaterThan(5);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  test('種類で絞り込める', async ({ page }) => {
    const before = await page.locator('time').count();
    await page.getByRole('button', { name: '結婚', exact: true }).click();
    await expect(page.locator('time')).not.toHaveCount(before);
    await expect(page.getByText('結婚').first()).toBeVisible();
  });

  test('人物から家系図へ戻れる', async ({ page }) => {
    await page.locator('section[aria-label="一族の年表"] a').first().click();
    await page.waitForURL(/\/\?person=/);
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
  });
});

test.describe('地図', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/map');
    await expect(page.getByRole('heading', { name: '一族の地図' })).toBeVisible();
  });

  test('場所のピンが出る', async ({ page }) => {
    await page.locator('.maplibregl-marker').first().waitFor({ timeout: 25_000 });
    expect(await page.locator('.maplibregl-marker').count()).toBeGreaterThan(3);
    // 出典の表示は消さない（OpenStreetMapの条件）。
    await expect(page.getByText('OpenStreetMap')).toBeVisible();
  });

  test('墓所のピンを開くと、誰が眠っているか分かる', async ({ page }) => {
    await page.locator('.maplibregl-marker').first().waitFor({ timeout: 25_000 });
    // 重なりを避けるため、名前で選んでから開く。
    await page.getByRole('button', { name: /法泉寺/ }).click({ force: true });
    await expect(page.getByRole('heading', { name: /法泉寺/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: '墓所', exact: true })).toBeVisible();
  });

  test('種類で絞り込める', async ({ page }) => {
    await page.locator('.maplibregl-marker').first().waitFor({ timeout: 25_000 });
    const before = await page.locator('.maplibregl-marker').count();
    await page.getByRole('button', { name: '墓所', exact: true }).click();
    await expect(page.locator('.maplibregl-marker')).not.toHaveCount(before);
  });
});

test('年表は横にも縦にも並べられる', async ({ page }) => {
  await page.goto('/timeline');
  // 既定は横。年が列になって並ぶ。
  await expect(page.getByText('横にスクロールすると、年が進みます。')).toBeVisible();
  await page.getByRole('radio', { name: '縦に並べる' }).click();
  await expect(page.getByText('横にスクロールすると、年が進みます。')).toBeHidden();
  await page.getByRole('radio', { name: '横に流す' }).click();
  await expect(page.getByText('横にスクロールすると、年が進みます。')).toBeVisible();
});
