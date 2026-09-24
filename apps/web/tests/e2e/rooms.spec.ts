import { expect, type Page, test } from '@playwright/test';
import { secondAccount, secondStateFile } from './helpers';

/** 入口・部屋・招待（rnakaa/family-tree#5）。 */

async function enter(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

test('入口の前で「はい」を選ぶと暗転して部屋へ移り、招待した相手も同じ部屋に来られる', async ({
  page,
  browser,
}) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enter(page);

    // あそび場の一覧から選ぶと、入口の前まで歩いていき「入りますか？」と聞かれる。
    await page.getByRole('button', { name: 'あそび場' }).click();
    await page.getByRole('button', { name: 'チェッカーへ歩いていく' }).click();
    const dialog = page.getByTestId('portal-dialog');
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog).toContainText('チェッカーに入りますか？');

    await dialog.getByRole('button', { name: 'はい' }).click();
    await expect(page.locator('[data-blackout="true"]')).toBeAttached();
    await page.waitForURL(/\/plaza\/checkers\/[a-z0-9]{6}$/);
    const roomUrl = page.url();
    await expect(page.getByTestId('room-title')).toHaveText('チェッカー');
    await expect(page.getByTestId('room-member')).toHaveCount(1);
    await expect(page.locator('[data-blackout="false"]')).toBeAttached();

    // ひろばにいる相手を招待すると、相手の画面に知らせが出る。
    await enter(other);
    const candidate = page.getByTestId('invite-candidate').filter({ hasText: secondAccount.name });
    await expect(candidate).toContainText('ひろばにいます');
    await candidate.getByRole('button', { name: '招待' }).click();
    await expect(candidate.getByRole('button')).toHaveText('招待しました');

    const invitation = other.getByTestId('invitation');
    await expect(invitation).toContainText('チェッカーのお誘い');
    await invitation.getByRole('button', { name: '行く' }).click();
    await other.waitForURL(roomUrl);

    await expect(page.getByTestId('room-member')).toHaveCount(2);
    await expect(page.getByTestId('room-readiness')).toHaveText('そろいました！');
    await expect(other.getByText('始めるのを待っています')).toBeVisible();

    // ゲームの中身は次のマイルストーンで入る。いまは準備中と出る。
    await page.getByTestId('room-start').click();
    await expect(page.getByTestId('room-notice')).toContainText('準備中');

    // ひろばへ戻ると、残った相手がホストを引き継ぐ。
    await page.getByTestId('room-leave').click();
    await page.waitForURL(/\/plaza$/);
    await expect(page.locator('.plaza-tag--self')).toBeVisible();
    await expect(other.getByTestId('room-member')).toHaveCount(1);
    await expect(other.getByTestId('room-start')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('もうない部屋のURLを開くと、閉じていると出て、ひろばへ戻れる', async ({ page }) => {
  await page.goto('/plaza/chess/zzzzzz');
  const failure = page.getByTestId('room-failure');
  await expect(failure).toContainText('この部屋は、もう閉じています', { timeout: 30_000 });
  await failure.getByRole('button', { name: 'ひろばへ戻る' }).click();
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
});
