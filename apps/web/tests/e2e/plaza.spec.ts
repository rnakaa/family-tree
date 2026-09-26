import { expect, type Page, test } from '@playwright/test';
import { PLAZA_OPEN_MS, secondStateFile } from './helpers';

/** ひろば（rnakaa/family-tree#2）。3Dの中身は見た目で比べず、名前札と人数で確かめる。 */

async function enter(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
}

/** その人の名前札が、画面のどこにあるか。 */
async function tagPosition(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = await page.locator('.plaza-label', { hasText: name }).boundingBox();
  if (!box) throw new Error(`${name} の名前札が見えません`);
  return { x: box.x + box.width / 2, y: box.y + box.height };
}

test('ひろばに入ると、自分の名前札が出る', async ({ page }) => {
  await enter(page);
  await expect(page.getByTestId('plaza-count')).not.toHaveText('0人');
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
});

test('2人が同じひろばにいると互いが見え、歩くと相手の画面でも動く', async ({ page, browser }) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enter(page);
    await enter(other);

    await expect(page.getByTestId('plaza-count')).toHaveText('2人', { timeout: 20_000 });
    await expect(page.locator('.plaza-label', { hasText: 'ひろばの相手' })).toBeVisible();

    // 相手が前へ歩くと、こちらの画面の名前札も動く。
    const before = await tagPosition(page, 'ひろばの相手');
    await other.keyboard.down('KeyW');
    await other.waitForTimeout(1500);
    await other.keyboard.up('KeyW');
    await expect
      .poll(
        async () => {
          const after = await tagPosition(page, 'ひろばの相手');
          return Math.hypot(after.x - before.x, after.y - before.y);
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(8);

    // 相手がジャンプすると、こちらの画面でも名前札が一緒に跳ねる。
    const standing = await tagPosition(page, 'ひろばの相手');
    await other.keyboard.press('Space');
    await expect
      .poll(async () => standing.y - (await tagPosition(page, 'ひろばの相手')).y, {
        timeout: 5_000,
        intervals: [50],
      })
      .toBeGreaterThan(6);

    // 相手が出ていくと、人数が戻る。
    await context.close();
    await expect(page.getByTestId('plaza-count')).toHaveText('1人', { timeout: 15_000 });
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('吹き出しは右下の欄から変えられ、相手の画面の頭の上に出る', async ({ page, browser }) => {
  test.slow();
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await enter(page);
    await enter(other);
    await expect(page.getByTestId('plaza-count')).toHaveText('2人', { timeout: 20_000 });

    await other.getByRole('button', { name: '吹き出しを変える' }).click();
    const editor = other.getByTestId('bubble-editor');
    await expect(editor).toBeVisible();
    // 入力欄は右下（変換候補が広場のまんなかを隠さない位置）に出る。
    const box = (await editor.boundingBox())!;
    const viewport = other.viewportSize()!;
    expect(box.x + box.width).toBeGreaterThan(viewport.width * 0.7);
    expect(box.y).toBeGreaterThan(viewport.height * 0.4);

    await other.getByLabel('ひとこと（40字まで）').fill('やっほー！');
    await other.keyboard.press('Enter');
    await expect(editor).toBeHidden();

    const bubble = page
      .locator('.plaza-label', { hasText: 'ひろばの相手' })
      .getByTestId('plaza-bubble');
    await expect(bubble).toHaveText('やっほー！');

    // 空にすると消える。
    await other.getByRole('button', { name: '吹き出しを変える' }).click();
    await other.getByRole('button', { name: '消す' }).click();
    await expect(bubble).toBeHidden();
  } finally {
    await context.close();
  }
});

test('コインの数が出て、ほかのところで増えると、その場で数が変わる（#22）', async ({ page }) => {
  await enter(page);
  const badge = page.getByTestId('coin-balance');
  await expect(badge).toHaveAttribute('data-balance', /\d+/);
  const before = Number(await badge.getAttribute('data-balance'));
  // テスト用のアカウントはオーナーなので、手でコインを足せる。
  // 別のタブや API で増えたときと同じく、サーバーからひろばの画面へ知らせが届く。
  const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
  const added = await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
    data: { delta: 7, note: 'E2E' },
  });
  expect(added.ok()).toBe(true);
  await expect(badge).toHaveAttribute('data-balance', String(before + 7));

  // 押すと、今日の量とコインの記録が開く。
  await badge.click();
  await expect(page.getByTestId('coin-panel')).toBeVisible();
  await expect(page.getByTestId('coin-today')).toContainText('/ 200');
  await expect(page.getByTestId('coin-entry').first()).toContainText('+7');
});

test('その日に初めてひろばに入ったときだけスタンプカードが出て、日付が変わるとまた出る（#23）', async ({
  page,
}) => {
  // 使っていない遠い日付で試す（何度流しても、はじめての日になるように）。
  const year = 2100 + Math.floor(Math.random() * 800);
  await page.goto(`/plaza?date=${year}-04-10`);
  const card = page.getByTestId('stamp-card');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText('きょうのスタンプ');
  await expect(page.getByTestId('stamp-reward')).toContainText(/\+\d+/);
  // Esc で閉じられる。
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  // 同じ日にもう一度入っても出ない。
  await page.reload();
  await expect(page.locator('[data-daily]')).toHaveAttribute('data-daily', 'done', {
    timeout: 30_000,
  });
  await expect(card).toHaveCount(0);

  // 次の日には、また出る。
  await page.goto(`/plaza?date=${year}-04-11`);
  await expect(card).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('stamp-close').click();
  await expect(card).toBeHidden();
});

test('お店の前でお店に入り、持っていない服を試して、エサを買える（#25）', async ({ page }) => {
  test.slow();
  await enter(page);
  // テスト用のアカウントはオーナーなので、手でコインを用意できる。
  const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
  await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
    data: { delta: 200, note: 'E2E のお店' },
  });

  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-store').click();
  await page.getByTestId('store-yes').click({ timeout: 60_000 });
  const sheet = page.getByTestId('store-sheet');
  await expect(sheet).toBeVisible();

  // 持っていない服でも、自分のアバターに着せて見られる。
  await page.getByRole('tab', { name: '服' }).click();
  const notOwned = sheet
    .getByTestId('store-item')
    .filter({ has: page.getByTestId('store-buy').and(page.getByText('買う')) })
    .first();
  await notOwned.getByTestId('store-try').click();
  await expect(sheet).toContainText('試着中');

  // エサを1袋買うと、コインが減って、持ち物に入る。
  await page.getByRole('tab', { name: 'エサ' }).click();
  const balance = page.getByTestId('coin-balance');
  await expect(balance).toHaveAttribute('data-balance', /\d+/);
  const before = Number(await balance.getAttribute('data-balance'));
  const worm = sheet.locator('[data-testid="store-item"][data-item="bait-worm"]');
  await worm.getByTestId('store-buy').click();
  await expect(worm.getByTestId('store-buy')).toContainText('買いました');
  await expect(worm).toContainText('持っています');
  await expect(balance).toHaveAttribute('data-balance', String(before - 20));

  // 一度入ったら、上のボタンからも開ける。
  await page.getByTestId('store-close').click();
  await expect(sheet).toBeHidden();
  await page.getByTestId('store-button').click();
  await expect(sheet).toBeVisible();
});
