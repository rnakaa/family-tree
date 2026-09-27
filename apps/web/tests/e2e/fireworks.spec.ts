import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/**
 * 花火（rnakaa/family-tree#40）：大みそかと誕生日の夜に上がり、昼には上がらない。
 * 開発用の日付の切り替え（?date=）で、その日のその時刻から時計を進めて確かめる。
 * E2E はソフトウェアで描いているので、軽い端末でも止まらないことも、ここで見る。
 */

async function openPlaza(page: Page, date: string): Promise<void> {
  await page.goto(`/plaza?date=${date}`);
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

/** これまでに打ち上げた玉の数。 */
async function bursts(page: Page): Promise<number> {
  return Number((await page.locator('.plaza-page').getAttribute('data-fireworks-bursts')) ?? 0);
}

test('大みそかの夜は花火が上がり、見上げられる。昼には上がらない（#40）', async ({ page }) => {
  test.slow();
  await openPlaza(page, '2026-12-31T21');
  await expect(page.locator('.plaza-page')).toHaveAttribute('data-fireworks', 'new-year');
  await expect.poll(() => bursts(page), { timeout: 30_000 }).toBeGreaterThan(2);
  const look = page.getByTestId('fireworks-look');
  await look.click();
  await expect(look).toHaveAttribute('aria-pressed', 'true');
  // 花火のあいだも、画面は止まらない（上がり続け、一覧も開ける）。
  const before = await bursts(page);
  await page.getByRole('button', { name: 'あそび場' }).click();
  await expect(page.getByTestId('walk-bench')).toBeVisible();
  await expect.poll(() => bursts(page), { timeout: 30_000 }).toBeGreaterThan(before);

  // 同じ日の昼には上がらない。
  await openPlaza(page, '2026-12-31T12');
  await expect(page.locator('.plaza-page')).toHaveAttribute('data-fireworks', 'none');
  await page.waitForTimeout(5000);
  expect(await bursts(page)).toBe(0);
  await expect(page.getByTestId('fireworks-look')).toBeHidden();
});

test('大みそかは0時の10秒前から数えて、0時に「あけましておめでとう」と大きな花火（#40）', async ({
  page,
}) => {
  test.slow();
  // つながるのを待つと0時を過ぎてしまうことがあるので、数字が出るのを先に待つ。
  await page.goto('/plaza?date=2026-12-31T23:59:50');
  const countdown = page.getByTestId('new-year-countdown');
  await expect(countdown).toBeVisible({ timeout: 15_000 });
  await expect(countdown).toHaveAttribute('data-count', /^([1-9]|10)$/);
  await expect(countdown).toHaveAttribute('data-count', '0', { timeout: 20_000 });
  await expect(countdown).toContainText('あけましておめでとう');
  await expect.poll(() => bursts(page), { timeout: 20_000 }).toBeGreaterThan(10);
});

test('誕生日の夜に花火が上がり、昼には上がらない（#40）', async ({ page }) => {
  test.slow();
  const suffix = Date.now().toString(36).slice(-4);
  const response = await page.request.post('/api/v1/persons', {
    data: {
      given: `はなび${suffix}`,
      family: '誕生日',
      isLiving: true,
      birthDate: { year: 1990, month: 6, day: 9, calendar: 'gregorian', qualifier: 'exact' },
    },
  });
  expect(response.status()).toBe(201);
  const { id } = (await response.json()) as { id: string };
  try {
    await openPlaza(page, '2026-06-09T20');
    await expect(page.locator('.plaza-page')).toHaveAttribute('data-fireworks', 'birthday');
    await expect.poll(() => bursts(page), { timeout: 30_000 }).toBeGreaterThan(2);

    await openPlaza(page, '2026-06-09T12');
    await expect(page.locator('.plaza-page')).toHaveAttribute('data-fireworks', 'none');
    await page.waitForTimeout(5000);
    expect(await bursts(page)).toBe(0);
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('動きを減らす設定でも、花火はゆっくり光って上がる（#40）', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPlaza(page, '2026-12-31T21');
  await expect.poll(() => bursts(page), { timeout: 30_000 }).toBeGreaterThan(2);
});
