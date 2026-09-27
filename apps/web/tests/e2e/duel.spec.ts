import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/**
 * 対決の申し込み（rnakaa/family-tree#41）：2つのアカウントで、申し込む → 受ける → 対局する → 結果が残る。
 * ことわったときや取り消したときは、相手の画面から申し込みが消える。
 */

async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

async function userId(page: Page): Promise<string> {
  return ((await (await page.request.get('/api/v1/me')).json()) as { id: string }).id;
}

async function record(page: Page, opponent: string) {
  const response = await page.request.get(`/api/v1/plaza/matches/versus/${opponent}`);
  return (await response.json()) as { wins: number; losses: number; draws: number };
}

/** いまいる人の一覧から、その人のカードを開いて、そのゲームで申し込む。 */
async function challenge(page: Page, opponent: string, game: 'chess' | 'checkers') {
  await page.getByTestId('plaza-count').click();
  const person = page.locator(`[data-testid="plaza-person"][data-player="${opponent}"]`);
  await expect(person).toBeVisible({ timeout: 20_000 });
  await person.click();
  const card = page.getByTestId('player-card');
  await expect(card).toBeVisible();
  await card.getByTestId('duel-challenge').click();
  await card.getByTestId(`duel-game-${game}`).click();
  await expect(page.getByTestId('duel-waiting')).toBeVisible();
}

test('申し込む → 受ける → 2人だけの部屋で対局する → 結果が残る（#41）', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await openPlaza(page);
    await openPlaza(other);
    const them = await userId(other);
    const before = await record(page, them);

    await challenge(page, them, 'chess');
    const notice = other.getByTestId('duel-notice');
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await expect(notice).toContainText('チェス');
    await notice.getByTestId('notice-accept').click();

    // 2人とも同じ部屋へ移り、すぐに始まる。
    await page.waitForURL(/\/plaza\/chess\/[a-z0-9]{6}$/, { timeout: 30_000 });
    await other.waitForURL(/\/plaza\/chess\/[a-z0-9]{6}$/, { timeout: 30_000 });
    expect(new URL(page.url()).pathname).toBe(new URL(other.url()).pathname);
    await expect(page.locator('[data-room-state="playing"]')).toBeVisible({ timeout: 30_000 });
    await expect(other.locator('[data-room-state="playing"]')).toBeVisible({ timeout: 30_000 });

    // 申し込んだ人が投了すると、両方に勝ち負けが出る。
    await page.getByTestId('resign').click();
    await page.getByRole('dialog').getByRole('button', { name: '投了' }).click();
    await expect(page.getByTestId('game-result')).toBeVisible();
    await expect(other.getByTestId('game-result')).toBeVisible();

    // 結果が残る：申し込んだ人から見て1敗、受けた人から見て1勝。
    await expect.poll(async () => (await record(page, them)).losses).toBe(before.losses + 1);
    const me = await userId(page);
    expect((await record(other, me)).wins).toBe(before.losses + 1);

    // ひろばに戻ってカードを開くと、成績が出る。
    await page.getByTestId('room-leave').click();
    await page.waitForURL(/\/plaza$/);
    await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({
      timeout: PLAZA_OPEN_MS,
    });
    await page.getByTestId('plaza-count').click();
    await page.locator(`[data-testid="plaza-person"][data-player="${them}"]`).click();
    await expect(page.getByTestId('player-record')).toContainText(`${before.losses + 1}敗`);
  } finally {
    await context.close();
  }
});

test('ことわったときや取り消したとき、相手の画面から申し込みが消える（#41）', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await openPlaza(page);
    await openPlaza(other);
    const them = await userId(other);

    // ことわると、申し込んだ人に知らせが出て、待っている表示が消える。
    await challenge(page, them, 'checkers');
    const notice = other.getByTestId('duel-notice');
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await notice.getByTestId('notice-decline').click();
    await expect(notice).toBeHidden();
    await expect(page.getByTestId('duel-waiting')).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId('plaza-notice')).toContainText('ことわられました');

    // 同じ相手へは、少し待ってから申し込める。取り消すと、相手の画面から消える。
    await page.waitForTimeout(10_500);
    await challenge(page, them, 'checkers');
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('duel-cancel').click();
    await expect(notice).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId('duel-waiting')).toBeHidden();
  } finally {
    await context.close();
  }
});
