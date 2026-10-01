import { expect, type Page, test } from '@playwright/test';
import { secondStateFile } from './helpers';

/** 知らせの共通の仕組み（rnakaa/family-tree#31）。 */

/** まだ開けていない贈り物を、ぜんぶ開ける。 */
async function openLeftovers(page: Page): Promise<void> {
  const { inbox } = (await (await page.request.get('/api/v1/plaza/wardrobe')).json()) as {
    inbox: { id: string }[];
  };
  for (const gift of inbox) await page.request.post(`/api/v1/plaza/gifts/${gift.id}/open`);
}

test('ひろばの外の画面にいても、届いたプレゼントの知らせが出て、受信箱からひろばへ行ける（#31）', async ({
  page,
  browser,
}, testInfo) => {
  test.slow();
  // スマホの画面では上の棒がないので、PC だけで確かめる（スマホはひろばの左上から開く）。
  test.skip(testInfo.project.name === 'sp', 'PC の上の棒の受信箱で確かめる');
  const context = await browser.newContext({ storageState: secondStateFile });
  const receiver = await context.newPage();
  try {
    const them = (await (await receiver.request.get('/api/v1/me')).json()) as { id: string };
    // 受け取る人は、家系図の画面にいる（ひろばにはつながっていない）。
    await receiver.goto('/');
    await expect(receiver.getByTestId('notice-bell')).toBeVisible({ timeout: 20_000 });
    // 前に止まったテストの贈り物は開け、知らせは読んだことにしておく。
    await openLeftovers(receiver);
    await receiver.request.post('/api/v1/plaza/notices/read', { data: { all: true } });

    // オーナーが、お店で花の種を買って贈る。
    const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
    await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
      data: { delta: 100, note: 'E2E の知らせ' },
    });
    const sent = await page.request.post('/api/v1/plaza/gifts/buy', {
      data: {
        to: them.id,
        itemId: 'seed-tulip',
        message: 'お知らせのテスト',
        idempotencyKey: `e2e-notice-${Date.now()}`,
      },
    });
    expect(sent.status()).toBe(201);

    // 家系図の画面の上に知らせが出る（ひろばの外では、受信箱をときどき見に行く）。
    const toast = receiver.getByTestId('gift-notice');
    await expect(toast).toBeVisible({ timeout: 45_000 });
    await expect(toast).toContainText('プレゼントが届きました');

    // 受信箱に入っていて、押すとひろばへ行き、読んだことになる。
    await expect(receiver.getByTestId('notice-bell')).not.toHaveAttribute('data-unread', '0');
    await receiver.getByTestId('notice-bell').click();
    const item = receiver.getByTestId('notice-item').filter({ hasText: 'プレゼント' }).first();
    await expect(item).toHaveAttribute('data-read', 'false');
    await item.click();
    await receiver.waitForURL(/\/plaza$/);
    await expect(receiver.getByTestId('gift-waiting')).toContainText('お知らせのテスト', {
      timeout: 60_000,
    });
  } finally {
    // 後片付け：受け取った贈り物を開けて、知らせを読んだことにする。
    await openLeftovers(receiver);
    await receiver.request.post('/api/v1/plaza/notices/read', { data: { all: true } });
    await context.close();
  }
});
