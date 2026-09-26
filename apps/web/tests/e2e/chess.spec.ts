import { expect, type Page, test } from '@playwright/test';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/** チェス（rnakaa/family-tree#7）。マスの上に重ねたボタンを押して指す。 */

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

/** 'e2' → マスの番号（a8 が 0）。 */
const sq = (name: string) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97);

/** from の駒を選び、to へ動かす。 */
async function move(page: Page, from: string, to: string): Promise<void> {
  await page.getByTestId(`sq-${sq(from)}`).click();
  await expect(page.getByTestId(`sq-${sq(from)}`)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId(`sq-${sq(to)}`).click();
}

test('2人で対局し、ルールに合わない手は選べず、チェックメイトで勝ち負けが出る', async ({
  page,
  browser,
}) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enterPlaza(page);
    await enterPlaza(other);
    await page.getByRole('button', { name: 'あそび場' }).click();
    await page.getByRole('button', { name: 'チェスへ歩いていく' }).click();
    await page.getByTestId('portal-dialog').getByRole('button', { name: 'はい' }).click({
      timeout: 30_000,
    });
    await page.waitForURL(/\/plaza\/chess\/[a-z0-9]{6}$/);
    await page
      .getByTestId('invite-candidate')
      .filter({ hasText: secondAccount.name })
      .getByRole('button', { name: '招待' })
      .click();
    await other.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
    await other.waitForURL(page.url());
    await page.getByTestId('room-start').click();

    await expect(page.getByTestId('chess')).toBeVisible();
    await expect(other.getByTestId('chess')).toBeVisible();
    const pageIsWhite = (await page.getByTestId('player-white').innerText()).includes('あなた');
    const white = pageIsWhite ? page : other;
    const black = pageIsWhite ? other : page;
    await expect(white.getByTestId('turn')).toContainText('あなたの番です');
    await expect(white.getByTestId(`sq-${sq('e1')}`)).toHaveAttribute('data-piece', 'K');

    // 動かせない駒は選べない（ビショップはポーンにふさがれている）。
    await white.getByTestId(`sq-${sq('f1')}`).click();
    await expect(white.getByTestId(`sq-${sq('f1')}`)).toHaveAttribute('aria-pressed', 'false');

    // フールズメイト：いちばん早いチェックメイト。
    await move(white, 'f2', 'f3');
    await expect(black.getByTestId(`sq-${sq('f3')}`)).toHaveAttribute('data-piece', 'P');
    await move(black, 'e7', 'e5');
    await expect(white.getByTestId(`sq-${sq('e5')}`)).toHaveAttribute('data-piece', 'p');
    await move(white, 'g2', 'g4');
    await expect(black.getByTestId('chess')).toHaveAttribute('data-turn', 'black');
    await move(black, 'd8', 'h4');

    await expect(white.getByTestId('chess')).toHaveAttribute('data-check', 'true');
    await expect(white.getByTestId('game-result')).toContainText('負けてしまいました');
    await expect(white.getByTestId('game-result')).toContainText('チェックメイト');
    await expect(black.getByTestId('game-result')).toContainText('あなたの勝ち！');
  } finally {
    await context.close();
  }
});
