import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/**
 * 釣り（rnakaa/family-tree#33・#34）：灯台の釣り場に入り、投げて、アワセて、巻いて、1匹釣り、図鑑に載る。
 * CI では APIに PLAZA_GAME_SEED を渡して、魚の出方（乱数）を毎回同じにしている。
 */

/** 少し力をためて投げる。 */
async function cast(page: Page): Promise<void> {
  await page.getByTestId('fishing-cast').hover();
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.up();
}

test('釣り場に入って1匹釣る（食いついた瞬間にアワセて、連打で巻き上げる）', async ({ page }) => {
  test.slow();
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);

  // あそび場の一覧から、灯台の釣り場へ歩いていく。
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByRole('button', { name: '釣り場へ歩いていく' }).click();
  const dialog = page.getByTestId('portal-dialog');
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toContainText('釣り場に入りますか？');
  await dialog.getByRole('button', { name: 'はい' }).click();
  await page.waitForURL(/\/plaza\/fishing\/[a-z0-9]{6}$/);

  // 1人で遊ぶので、待合なしで、すぐ始まる。
  const game = page.getByTestId('fishing');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('room-title')).toHaveText('釣り場');

  // 食いついてからアワセられるのは0.6秒だけなので、画面の中で見張って、その瞬間に押す。
  await page.evaluate(() => {
    new MutationObserver(() => {
      const phase = document.querySelector('[data-testid="fishing"]')?.getAttribute('data-phase');
      if (phase !== 'bite') return;
      document.querySelector<HTMLButtonElement>('[data-testid="fishing-hook"]')?.click();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
  });

  let caught = false;
  for (let attempt = 0; attempt < 5 && !caught; attempt++) {
    await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
    await cast(page);
    await expect(game).not.toHaveAttribute('data-phase', 'ready');
    await expect(page.getByTestId('fishing-depth')).toContainText('岸から');

    // 魚が寄ってきて、つついて、食いつく（見張り役がアワセる）。
    await expect(game).toHaveAttribute('data-phase', /^(fight|missed|ready)$/, {
      timeout: 60_000,
    });
    if ((await game.getAttribute('data-phase')) !== 'fight') continue;

    // ひっぱり合い：連打して巻き上げる。
    await expect(page.getByTestId('fishing-fight')).toBeVisible();
    const reel = page.getByTestId('fishing-reel');
    while ((await game.getAttribute('data-phase')) === 'fight') {
      await reel.click({ force: true, timeout: 2000 }).catch(() => undefined);
    }
    const phase = await game.getAttribute('data-phase');
    if (phase === 'escaped') await page.getByTestId('fishing-again').click();
    caught = phase === 'caught';
  }
  expect(caught).toBe(true);

  // 釣れた魚のカード：種類・大きさ・重さ。記録が終わると、とっておくか・はなすかを選べる。
  const card = page.getByTestId('fishing-catch');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-species', /^[a-z-]+$/);
  await expect(page.getByTestId('fishing-catch-name')).not.toBeEmpty();
  await expect(card).toContainText('cm');
  await card.getByTestId('fishing-keep').click();
  await expect(card.getByTestId('fishing-decided')).toHaveText('とっておきました');

  // 図鑑（#34）に、釣った魚が色つきで載る。まだ釣っていない魚は影だけ。
  const species = await card.getAttribute('data-species');
  await page.getByTestId('fishing-dex-button').click();
  const dex = page.getByTestId('fish-dex');
  await expect(dex).toBeVisible();
  await expect(dex.locator(`[data-testid="dex-card"][data-species="${species}"]`)).toHaveAttribute(
    'data-caught',
    'true',
  );
  await expect(dex.locator('[data-testid="dex-card"][data-caught="false"]').first()).toContainText(
    '？？？',
  );
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(dex).toBeHidden();

  // もう一度投げられる。
  await card.getByTestId('fishing-again').click();
  await expect(game).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId('fishing-cast')).toBeVisible();
});
