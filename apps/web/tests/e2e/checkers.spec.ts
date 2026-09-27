import { expect, type Page, test } from '@playwright/test';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/** チェッカー（rnakaa/family-tree#6）。マスの上に重ねたボタンを押して指す。 */

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

/** マス from のコマを選び、to へ動かす。 */
async function move(page: Page, from: number, to: number): Promise<void> {
  await page.getByTestId(`sq-${from}`).click();
  await expect(page.getByTestId(`sq-${from}`)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId(`sq-${to}`).click();
}

test('2人で対局し、取れるときは取らされ、投了すると勝ち負けが出て、もう一回できる', async ({
  page,
  browser,
}) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    // 入口から部屋に入り、相手を招待して、はじめる。
    await enterPlaza(page);
    await enterPlaza(other);
    await page.getByRole('button', { name: 'あそび場' }).click();
    await page.getByRole('button', { name: 'チェッカーへ歩いていく' }).click();
    await page.getByTestId('portal-dialog').getByRole('button', { name: 'はい' }).click({
      timeout: 30_000,
    });
    await page.waitForURL(/\/plaza\/checkers\/[a-z0-9]{6}$/);
    await page
      .getByTestId('invite-candidate')
      .filter({ hasText: secondAccount.name })
      .getByRole('button', { name: '招待' })
      .click();
    await other.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
    await other.waitForURL(page.url());
    await expect(page.getByTestId('room-readiness')).toHaveText('そろいました！');
    await page.getByTestId('room-start').click();

    await expect(page.getByTestId('checkers')).toBeVisible();
    await expect(other.getByTestId('checkers')).toBeVisible();
    const pageIsBlack = (await page.getByTestId('player-black').innerText()).includes('あなた');
    const black = pageIsBlack ? page : other;
    const white = pageIsBlack ? other : page;
    await expect(black.getByTestId('turn')).toHaveText('あなたの番です');

    // 黒 → 白と指すと、相手の画面の盤にも反映される。
    await move(black, 42, 35);
    await expect(white.getByTestId('sq-35')).toHaveAttribute('data-piece', 'b');
    await expect(white.getByTestId('turn')).toContainText('あなたの番です');
    await move(white, 21, 28);
    await expect(black.getByTestId('sq-28')).toHaveAttribute('data-piece', 'w');

    // 取れるときは取るしかない。取ったコマは盤から消える。
    await expect(black.getByTestId('turn')).toContainText('取れるコマは必ず取ります');
    await black.getByTestId('sq-40').click();
    await expect(black.getByTestId('sq-40')).toHaveAttribute('aria-pressed', 'false');
    await move(black, 35, 21);
    await expect(white.getByTestId('sq-28')).toHaveAttribute('data-piece', '.');
    await expect(white.getByTestId('sq-21')).toHaveAttribute('data-piece', 'b');

    // 投了すると、両方の画面に勝ち負けが出る。
    await white.getByTestId('resign').click();
    await white.getByRole('dialog').getByRole('button', { name: '投了' }).click();
    await expect(black.getByTestId('game-result')).toContainText('あなたの勝ち！');
    await expect(white.getByTestId('game-result')).toContainText('負けてしまいました');

    // ホストが「もう一回」を選ぶと、新しい盤で始まる。
    await page.getByTestId('rematch').click();
    await expect(other.getByTestId('checkers')).toHaveAttribute('data-status', 'playing');
    await expect(other.getByTestId('sq-21')).toHaveAttribute('data-piece', 'w');
  } finally {
    await context.close();
  }
});
