import { expect, type Page, test } from '@playwright/test';
import { secondStateFile } from './helpers';

/** ひろば（rnakaa/family-tree#2）。3Dの中身は見た目で比べず、名前札と人数で確かめる。 */

async function enter(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: 30_000 });
}

/** その人の名前札が、画面のどこにあるか。 */
async function tagPosition(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = await page.locator('.plaza-label', { hasText: name }).boundingBox();
  if (!box) throw new Error(`${name} の名前札が見えません`);
  return { x: box.x + box.width / 2, y: box.y + box.height };
}

test('ひろばに入ると、自分の名前札が出る', async ({ page }) => {
  await enter(page);
  await expect(page.getByTestId('plaza-count')).not.toHaveText('0人');
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
});

test('2人が同じひろばにいると互いが見え、歩くと相手の画面でも動く', async ({ page, browser }) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enter(page);
    await enter(other);

    await expect(page.getByTestId('plaza-count')).toHaveText('2人', { timeout: 20_000 });
    await expect(page.locator('.plaza-label', { hasText: 'ひろばの相手' })).toBeVisible();

    // 相手が前へ歩くと、こちらの画面の名前札も動く。
    const before = await tagPosition(page, 'ひろばの相手');
    await other.keyboard.down('KeyW');
    await other.waitForTimeout(1500);
    await other.keyboard.up('KeyW');
    await expect
      .poll(
        async () => {
          const after = await tagPosition(page, 'ひろばの相手');
          return Math.hypot(after.x - before.x, after.y - before.y);
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(8);

    // 相手がジャンプすると、こちらの画面でも名前札が一緒に跳ねる。
    const standing = await tagPosition(page, 'ひろばの相手');
    await other.keyboard.press('Space');
    await expect
      .poll(async () => standing.y - (await tagPosition(page, 'ひろばの相手')).y, {
        timeout: 5_000,
        intervals: [50],
      })
      .toBeGreaterThan(6);

    // 相手が出ていくと、人数が戻る。
    await context.close();
    await expect(page.getByTestId('plaza-count')).toHaveText('1人', { timeout: 15_000 });
  } finally {
    await context.close().catch(() => undefined);
  }
});
