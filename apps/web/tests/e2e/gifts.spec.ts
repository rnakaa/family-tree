import { expect, type Page, test } from '@playwright/test';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/**
 * 1日1回のプレゼント（rnakaa/family-tree#8）。
 * 贈れるのは1人1日1回なので、PC とスマホで贈る向きを逆にする。
 */

/**
 * 前に途中で止まったテストの、開けていない贈り物を開けておく。
 * 残っていると、足元に届く箱がそちらになる（開けるまで、いちばん古い箱が出る）。
 */
async function openLeftoverGifts(page: Page): Promise<void> {
  const { inbox } = (await (await page.request.get('/api/v1/plaza/wardrobe')).json()) as {
    inbox: { id: string }[];
  };
  for (const gift of inbox) await page.request.post(`/api/v1/plaza/gifts/${gift.id}/open`);
}

/**
 * 贈ったあと、画面に出るまで待つ長さ。2人分のひろばをソフトウェアで描く CI では、サーバーが0.2秒で
 * 答えても、画面がその答えを受け取るまで46秒かかったことがある。贈れるのは1日1回で、
 * ここで落ちるとやり直しも必ず落ちるので、長めに待つ。
 */
const GIFT_SHOWN_MS = 90_000;

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

test('贈ると広場にいる相手の足元に箱が届き、開けるとクローゼットに入って着られる', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  const [giver, receiver] = testInfo.project.name === 'sp' ? [other, page] : [page, other];
  try {
    await openLeftoverGifts(receiver);
    await enterPlaza(receiver);
    await enterPlaza(giver);

    // 広場にいる相手（印のついた人）を選び、麦わら帽子を贈る。
    await giver.getByTestId('gift-button').click();
    const online = giver
      .getByTestId('gift-to')
      .filter({ has: giver.getByRole('img', { name: 'ひろばにいます' }) });
    await expect(online).toHaveCount(1);
    await online.click();
    await giver.getByTestId('gift-item-straw-hat').click();
    await giver.getByLabel('ひとこと（40字まで）').fill('いつもありがとう');
    const sent = giver.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/plaza/gifts') && response.request().method() === 'POST',
    );
    await giver.getByTestId('gift-send').click();
    expect((await sent).status()).toBe(201);
    await expect(giver.getByTestId('gift-sent')).toBeVisible({ timeout: GIFT_SHOWN_MS });
    await giver.keyboard.press('Escape');

    // 相手の足元に箱が落ち、開けると中身が出る。
    const waiting = receiver.getByTestId('gift-waiting');
    await expect(waiting).toContainText('いつもありがとう', { timeout: GIFT_SHOWN_MS });
    await receiver.getByTestId('gift-open').click();
    await expect(receiver.getByTestId('gift-item-name')).toHaveText('麦わら帽子');
    const saved = receiver.waitForResponse(
      (response) =>
        response.url().includes('/plaza/avatar') && response.request().method() === 'PUT',
    );
    await receiver.getByTestId('gift-wear').click();
    await expect(receiver.getByTestId('gift-reveal')).toBeHidden();
    expect((await saved).ok()).toBe(true);

    // クローゼットに入っていて、着ている。
    await receiver.goto('/plaza/avatar?tab=closet');
    await expect(receiver.getByTestId('wear-straw-hat')).toHaveAttribute('aria-pressed', 'true');

    // 同じ日にもう一度は贈れない。
    await giver.getByTestId('gift-button').click();
    await expect(giver.getByTestId('gift-done')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('お店で買って贈ると、相手がひろばにいなくても、次に来たときに届く（#26）', async ({
  page,
  browser,
}, testInfo) => {
  test.slow();
  // PC とスマホで流すので、贈る向きを逆にする（どちらも、相手はひろばにいない）。
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  const [giver, receiver] = testInfo.project.name === 'sp' ? [other, page] : [page, other];
  const receiverName =
    testInfo.project.name === 'sp'
      ? ((await (await page.request.get('/api/v1/me')).json()) as { name: string }).name
      : secondAccount.name;
  try {
    await openLeftoverGifts(receiver);
    // 贈る人だけがひろばにいる。コインはオーナー（1人目）が手で用意する。
    const me = (await (await giver.request.get('/api/v1/me')).json()) as { id: string };
    const funded = await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
      data: { delta: 100, note: 'E2E の贈り物' },
    });
    expect(funded.ok()).toBe(true);
    // お店に一度入ったことにして、上のボタンから開く（歩いて入るところは plaza.spec で見る）。
    await giver.addInitScript(() => localStorage.setItem('family-tree.plaza-store-visited', '1'));
    await enterPlaza(giver);
    await giver.getByTestId('store-button').click();
    await giver.getByRole('tab', { name: '花の種' }).click();
    await giver
      .locator('[data-testid="store-item"][data-item="seed-tulip"]')
      .getByTestId('store-gift')
      .click();
    const form = giver.getByTestId('gift-buy-form');
    await form.getByTestId('gift-buy-to').filter({ hasText: receiverName }).click();
    await form.getByRole('button', { name: '青の包み紙' }).click();
    await form.getByLabel('ひとこと').fill('花壇にまいてね');
    await form.getByTestId('gift-buy-send').click();
    await expect(giver.getByTestId('gift-buy-sent')).toContainText(receiverName);

    // 相手が、あとからひろばに来ると、足元に箱が落ちていて、開けると花の種が出る。
    await enterPlaza(receiver);
    const waiting = receiver.getByTestId('gift-waiting');
    await expect(waiting).toContainText('花壇にまいてね', { timeout: 15_000 });
    await receiver.getByTestId('gift-open').click();
    await expect(receiver.getByTestId('gift-item-name')).toHaveText('チューリップの種');
    await expect(receiver.getByTestId('gift-wear')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
