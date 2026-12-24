import { expect, type Page, test } from '@playwright/test';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/**
 * 潜水艇（ディープラインの2人で遊ぶモード、rnakaa/family-tree#61）。
 * 部屋の画面にディープライン（Godot の Web 書き出し）をはめこみ、ひろばの通信で2人の操作と状態をやり取りする。
 * 書き出し（games/deep-line/export-web.sh）がない環境では、とばす。
 */

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

// 2026-12-24 オーナーの指定で、このテストは流さない（潜水艇のゲームそのものは残す）。
test.skip('2人で潜水艇に乗り、キーで潜り、網を投げると、2人の画面に届く', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const exported = await page.request.get('/games/deep-line/index.html');
  test.skip(!exported.ok(), 'ディープラインの Web 書き出しがない（games/deep-line/export-web.sh）');
  const context = await browser.newContext({ storageState: secondStateFile });
  const guest = await context.newPage();
  try {
    await enterPlaza(page);
    await enterPlaza(guest);
    await page.getByRole('button', { name: 'あそび場' }).click();
    await page.getByRole('button', { name: '潜水艇へ歩いていく' }).click();
    await page.getByTestId('portal-dialog').getByRole('button', { name: 'はい' }).click({
      timeout: 30_000,
    });
    await page.waitForURL(/\/plaza\/subdive\/[a-z0-9]{6}$/);
    await page
      .getByTestId('invite-candidate')
      .filter({ hasText: secondAccount.name })
      .getByRole('button', { name: '招待' })
      .click();
    await guest.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
    await guest.waitForURL(page.url());
    await page.getByTestId('room-start').click();

    const host = page.getByTestId('subdive');
    await expect(host).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await expect(guest.getByTestId('subdive')).toHaveAttribute('data-ready', 'true', {
      timeout: 60_000,
    });
    await expect(host).toHaveAttribute('data-status', 'playing');

    // ゲームの画面をクリックしてから、S を押しつづけて潜る。
    const frame = page.getByTestId('subdive-frame');
    await frame.click();
    await page.keyboard.down('KeyS');
    await expect
      .poll(async () => Number(await host.getAttribute('data-depth')), { timeout: 15_000 })
      .toBeGreaterThan(6);
    await page.keyboard.up('KeyS');
    // Space で網を投げると、相手の画面にも出来事が届く。
    await page.keyboard.press('Space');
    await expect
      .poll(async () => Number(await guest.getByTestId('subdive').getAttribute('data-nets')), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});
