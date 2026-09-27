import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/**
 * 噴水のおみくじ（rnakaa/family-tree#43）：コインが減って、おみくじが出る。
 * 同じ日に何度引いても、1回目の結果は変わらない（2回目からは願いごとだけ）。
 */

interface CoinEntry {
  id: string;
  delta: number;
  reason: string;
}

/** コインの記録（新しい順）。 */
async function history(page: Page): Promise<CoinEntry[]> {
  const response = await page.request.get('/api/v1/plaza/wallet/history?limit=50');
  return ((await response.json()) as { entries: CoinEntry[] }).entries;
}

/**
 * after より後の、おみくじで出ていったコイン（古い順）。残高で比べると、投げた回数の実績
 * （願いごとの噴水）のごほうびが入ったときに合わなくなるので、記録で数える。
 */
async function spentSince(page: Page, after: string | null): Promise<number[]> {
  return (await history(page))
    .filter((entry) => entry.reason === 'omikuji' && (after === null || entry.id > after))
    .map((entry) => entry.delta)
    .reverse();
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
  const last = (await history(page))[0]?.id ?? null;

  await toss.click();
  const card = page.getByTestId('fortune-card');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('fortune-name')).not.toBeEmpty();
  const fortune = await card.getAttribute('data-fortune');
  expect(fortune).toBeTruthy();
  await expect.poll(() => spentSince(page, last)).toEqual([-price]);

  // もう一度投げても、今日のおみくじは同じ。コインは出ていく。
  await card.getByRole('button', { name: '閉じる' }).click();
  await expect(card).toBeHidden();
  await toss.click();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveAttribute('data-repeat', 'true');
  await expect(card).toHaveAttribute('data-fortune', fortune!);
  await expect.poll(() => spentSince(page, last)).toEqual([-price, -price]);
});
