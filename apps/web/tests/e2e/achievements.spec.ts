import { expect, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/** ひろばの実績（rnakaa/family-tree#29）。 */

test('身ぶりをすると実績がたまり、一覧で進み具合が見え、とった実績を名札に飾れる（#29）', async ({
  page,
}) => {
  test.slow();
  // 名札の飾りを空にしてから始める（何度流しても同じになるように）。
  const reset = await page.request.put('/api/v1/plaza/profile', {
    data: { badges: [], title: null },
  });
  expect(reset.ok()).toBe(true);

  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
  // 身ぶり（1番：手をふる）。ひろばの出来事は、少しまとめてから数える。
  await page.getByRole('button', { name: '身ぶり' }).click();
  await page.getByRole('menuitem', { name: '手をふる' }).click();

  // 実績の一覧へ（ひろばを出ると、ためていた出来事が書かれる）。
  await page.getByTestId('achievements-button').click();
  const hello = page.locator('[data-testid="achievement"][data-id="hello"]');
  await expect(hello).toHaveAttribute('data-tier', 'bronze', { timeout: 20_000 });
  await expect(page.getByTestId('achievements-summary')).toContainText('/');
  // 歩いた距離などは、次の目標までの進み具合が出る。
  await expect(page.locator('[data-testid="achievement"][data-id="walker"]')).toContainText('1 km');

  // ひみつの実績は、とるまで名前も中身も出ない。
  await page.getByTestId('achievement-tab-secret').click();
  const secret = page.locator('[data-testid="achievement"][data-id="spin"]');
  if ((await secret.getAttribute('data-tier')) === 'none') {
    await expect(secret).toContainText('？？？');
    await expect(secret).not.toContainText('くるくる');
  }

  // とった実績を名札に飾ると、見本とひろばの名札に出る。
  await page.getByTestId('achievement-tab-all').click();
  await hello.getByTestId('achievement-pin').click();
  await expect(hello.getByTestId('achievement-pin')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('nametag-preview').locator('[data-tier="bronze"]')).toHaveCount(1);

  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self [data-tier="bronze"]')).toHaveCount(1, {
    timeout: 15_000,
  });

  // 後片付け：飾りを外す。
  await page.request.put('/api/v1/plaza/profile', { data: { badges: [], title: null } });
});
