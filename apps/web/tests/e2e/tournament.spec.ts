import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/**
 * トーナメント（rnakaa/family-tree#42）：2つのアカウントで、掲示板に貼り出す → 参加したい →
 * 人数がそろって開催決定 → 始まる時刻に試合の部屋へ → 決勝の勝ち負けで優勝が決まる。
 * （勝ち上がりの細かい決まりとメールは、統合テストで確かめる。）
 */

async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

async function openBoard(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-board').click();
  await expect(page.getByTestId('board-dialog')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('board-yes').click();
  await expect(page.getByTestId('board-sheet')).toBeVisible();
}

/** 前の実行で残った、自分の開いているトーナメントを取り消す（貼れるのは1人1つまで）。 */
async function clearMine(page: Page): Promise<void> {
  const me = ((await (await page.request.get('/api/v1/me')).json()) as { id: string }).id;
  const { tournaments } = (await (await page.request.get('/api/v1/plaza/tournaments')).json()) as {
    tournaments: { id: string; state: string; organizer: { id: string } }[];
  };
  for (const tournament of tournaments) {
    if (tournament.organizer.id !== me) continue;
    if (!['recruiting', 'decided', 'running'].includes(tournament.state)) continue;
    await page.request.post(`/api/v1/plaza/tournaments/${tournament.id}/cancel`);
  }
}

/**
 * datetime-local に入れる値。画面の時刻は、いつも日本時間（playwright.config.ts の timezoneId）。
 * テストを動かす側の時計で作ると、UTC で動く CI では9時間前の時刻になってしまう。
 */
function localInput(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60_000).toISOString().slice(0, 16);
}

test('掲示板で参加者が集まると開催が決まり、試合の部屋で決勝をして優勝が決まる（#42）', async ({
  page,
  browser,
}) => {
  test.setTimeout(480_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await openPlaza(page);
    await openPlaza(other);
    await clearMine(page);
    await clearMine(other);

    // 掲示板まで歩くあいだに始まる時刻が来ないよう、2人とも着いてから貼り出す。
    await openBoard(page);
    await openBoard(other);

    // 1人目が「チェスのトーナメント（2人）」を貼り出す。始まるのは少しあと。
    await page.getByTestId('board-create').click();
    await page.getByTestId('board-game-chess').click();
    await page.getByTestId('board-size').selectOption('2');
    const start = new Date(Date.now() + 2 * 60_000);
    start.setSeconds(0, 0);
    await page.getByTestId('board-candidate').first().fill(localInput(start));
    await page.getByTestId('board-post').click();
    const mine = page.locator('[data-testid="tournament-card"][data-state="recruiting"]').first();
    await expect(mine).toBeVisible();
    const id = (await mine.getAttribute('data-tournament'))!;
    await expect(mine.getByTestId('tournament-count')).toHaveText('1/2人');
    // 貼れるのは1人1つまで。
    await expect(page.getByTestId('board-create')).toBeDisabled();

    // 2人目が「参加したい」を押すと、人数がそろって開催が決まり、知らせが届く。
    const card = other.locator(`[data-testid="tournament-card"][data-tournament="${id}"]`);
    await card.getByTestId('tournament-join').click();
    await expect(card).toHaveAttribute('data-state', 'decided', { timeout: 20_000 });
    await expect(card.getByTestId('tournament-bracket')).toBeVisible();
    await expect(page.getByTestId('tournament-notice').first()).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`[data-testid="tournament-card"][data-tournament="${id}"]`),
    ).toHaveAttribute('data-state', 'decided', { timeout: 20_000 });

    // 始まる時刻になると、2人とも試合の部屋へ入れる。そろうと、すぐに始まる。
    await page.waitForTimeout(Math.max(0, start.getTime() - Date.now() + 3000));
    const enter = (viewer: Page) =>
      viewer.locator(`[data-tournament="${id}"] [data-testid="tournament-enter"]`);
    await expect(async () => {
      // 掲示板を読み直すと、時刻が来たトーナメントが始まる。
      await page.request.get('/api/v1/plaza/tournaments');
      await expect(enter(page)).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 90_000 });
    await enter(page).click();
    await expect(enter(other)).toBeVisible({ timeout: 60_000 });
    await enter(other).click();
    await page.waitForURL(/\/plaza\/chess\/[a-z0-9]{6}$/, { timeout: 30_000 });
    await other.waitForURL(/\/plaza\/chess\/[a-z0-9]{6}$/, { timeout: 30_000 });
    await expect(page.locator('[data-room-state="playing"]')).toBeVisible({ timeout: 30_000 });

    // 1人目が投了すると、2人目の優勝。掲示板に優勝した人が出る。
    await page.getByTestId('resign').click();
    await page.getByRole('dialog').getByRole('button', { name: '投了' }).click();
    await expect(page.getByTestId('game-result')).toBeVisible();
    await page.getByTestId('room-leave').click();
    await page.waitForURL(/\/plaza$/);
    await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({
      timeout: PLAZA_OPEN_MS,
    });
    await openBoard(page);
    const finished = page.locator(`[data-testid="tournament-card"][data-tournament="${id}"]`);
    await expect(finished).toHaveAttribute('data-state', 'finished', { timeout: 30_000 });
    await expect(finished.getByTestId('tournament-winner')).toContainText('ひろばの相手');
  } finally {
    await context.close();
  }
});
