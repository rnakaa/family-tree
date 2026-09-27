import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/** ベンチ（rnakaa/family-tree#39）：座ると、ほかの人の画面でも座って見える。 */

async function enter(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

/** あそび場の一覧から「ベンチで休む」を選び、空いている席まで歩いて座る。 */
async function restOnBench(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-bench').click();
  await expect(page.locator('[data-seated="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('plaza-stand')).toBeVisible();
}

test('ベンチに座ると、ほかの人の画面でも座って見え、立つと立って見える（#39）', async ({
  page,
  browser,
}) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enter(page);
    await enter(other);
    const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
    const them = (await (await other.request.get('/api/v1/me')).json()) as { id: string };
    const tag = (viewer: Page, id: string) => viewer.locator(`.plaza-label[data-player="${id}"]`);

    await restOnBench(page);
    await expect(tag(other, me.id)).toHaveAttribute('data-sitting', 'true', { timeout: 20_000 });

    // 2人目も、空いている席に座る。どちらの画面でも、2人とも座って見える。
    await restOnBench(other);
    await expect(tag(page, them.id)).toHaveAttribute('data-sitting', 'true', { timeout: 20_000 });
    await expect(tag(page, me.id)).toHaveAttribute('data-sitting', 'true');

    // 座ったままでも吹き出しを出せる。
    await page.getByRole('button', { name: '吹き出しを変える' }).click();
    await page.getByLabel('ひとこと（40字まで）').fill('ひと休み');
    await page.getByRole('button', { name: '吹き出しを出す' }).click();
    await expect(tag(other, me.id).getByTestId('plaza-bubble')).toHaveText('ひと休み', {
      timeout: 20_000,
    });
    await expect(page.locator('[data-seated="true"]')).toBeVisible();

    // 立つと、相手の画面でも立って見える。
    await page.getByTestId('plaza-stand').click();
    await expect(page.locator('[data-seated="false"]')).toBeVisible();
    await expect(tag(other, me.id)).toHaveAttribute('data-sitting', 'false', { timeout: 20_000 });
  } finally {
    await context.close();
  }
});
