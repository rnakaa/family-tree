import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/**
 * 噴水のおみくじ（rnakaa/family-tree#43）：コインが減って、おみくじが出る。
 * 同じ日に何度引いても、1回目の結果は変わらない（2回目からは願いごとだけ）。
 */

async function balance(page: Page): Promise<number> {
  const response = await page.request.get('/api/v1/plaza/wallet');
  return ((await response.json()) as { balance: number }).balance;
}

test('噴水にコインを投げると、コインが減っておみくじが出る。同じ日は何度引いても同じ（#43）', async ({
  page,
}) => {
  test.slow();
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);

  // あそび場の一覧から、噴水のそばへ歩いていくと「コインを投げる」が出る。
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-fountain').click();
  const toss = page.getByTestId('fountain-toss');
  await expect(toss).toBeVisible({ timeout: 30_000 });
  const { price } = (await (await page.request.get('/api/v1/plaza/omikuji')).json()) as {
    price: number;
  };
  const before = await balance(page);

  await toss.click();
  const card = page.getByTestId('fortune-card');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('fortune-name')).not.toBeEmpty();
  const fortune = await card.getAttribute('data-fortune');
  expect(fortune).toBeTruthy();
  await expect.poll(() => balance(page)).toBe(before - price);

  // もう一度投げても、今日のおみくじは同じ。コインは出ていく。
  await card.getByRole('button', { name: '閉じる' }).click();
  await expect(card).toBeHidden();
  await toss.click();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveAttribute('data-repeat', 'true');
  await expect(card).toHaveAttribute('data-fortune', fortune!);
  await expect.poll(() => balance(page)).toBe(before - price * 2);
});
