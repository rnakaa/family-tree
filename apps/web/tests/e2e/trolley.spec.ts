import { expect, type Page, test } from '@playwright/test';
import { questionBank } from '../../../api/src/realtime/trolley-questions';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/**
 * トロッコ（rnakaa/family-tree#9）。答えは画面に出ないので、
 * サーバーと同じ問題集から正しい側を調べて、わざと正解・不正解・半々に分かれる。
 */

const answers = new Map(
  ['ja', 'en', 'ru'].flatMap((locale) =>
    questionBank(locale).map((question) => [question.text, question.correct] as const),
  ),
);

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

/** 入口からトロッコの部屋に入り、相手を招待して、はじめる。 */
async function board(host: Page, guest: Page): Promise<void> {
  await enterPlaza(host);
  await enterPlaza(guest);
  await host.getByRole('button', { name: 'あそび場' }).click();
  await host.getByRole('button', { name: 'トロッコへ歩いていく' }).click();
  await host.getByTestId('portal-dialog').getByRole('button', { name: 'はい' }).click({
    timeout: 30_000,
  });
  await host.waitForURL(/\/plaza\/trolley\/[a-z0-9]{6}$/);
  await host
    .getByTestId('invite-candidate')
    .filter({ hasText: secondAccount.name })
    .getByRole('button', { name: '招待' })
    .click();
  await guest.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
  await guest.waitForURL(host.url());
  await host.getByTestId('room-start').click();
  await expect(host.getByTestId('trolley')).toBeVisible();
  await expect(guest.getByTestId('trolley')).toBeVisible();
}

/** その回の問題が出るのを待ち、正しい側を返す。 */
async function correctSide(page: Page, round: number): Promise<'left' | 'right'> {
  const trolley = page.getByTestId('trolley');
  await expect(trolley).toHaveAttribute('data-phase', 'question', { timeout: 20_000 });
  await expect(trolley).toHaveAttribute('data-round', String(round));
  const text = await page.getByTestId('question-text').innerText();
  const correct = answers.get(text);
  expect(correct, text).toBeTruthy();
  // ボタンには人数と答えが並ぶので、答え（最後の行）を丸ごと比べる。
  // 「0度」と「100度」のように、一方がもう一方を含むことがあるので、部分一致にはしない。
  const left = (await page.getByTestId('side-left').innerText()).trim().split('\n').at(-1)!.trim();
  return left === correct ? 'left' : 'right';
}

const other = (side: 'left' | 'right') => (side === 'left' ? 'right' : 'left');

test('みんなで正しい側へ寄れば5問進んでゴールし、報酬と宝箱が届く', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const guest = await context.newPage();
  try {
    await board(page, guest);
    for (let round = 0; round < 5; round++) {
      const side = await correctSide(page, round);
      await page.getByTestId(`side-${side}`).click();
      await guest.getByTestId(`side-${side}`).click();
      // 残り5秒からは大きな数字で数える。
      await expect(page.getByTestId('countdown')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByTestId('trolley')).toHaveAttribute('data-outcome', 'correct', {
        timeout: 10_000,
      });
    }
    await expect(page.getByTestId('trolley')).toHaveAttribute('data-result', 'goal', {
      timeout: 10_000,
    });
    // 2人とも報酬（正解の数ぶんのコインと、宝箱）が届く（#27）。1日の上限に届いていたら、そう出る。
    const prizes = page.getByTestId('prize');
    await expect(prizes).toHaveCount(2, { timeout: 15_000 });
    const mine = page.locator('[data-testid="prize"][data-self="true"]');
    await expect(mine.getByTestId('reward')).toBeVisible({ timeout: 15_000 });
    const chest = mine.getByTestId('reward-chest');
    await expect(chest.or(mine.getByTestId('reward-capped'))).toBeVisible();

    // 宝箱から服が出ていたら、持ち物（きせかえ）に入っている。
    const item = (await chest.count()) > 0 ? await chest.getAttribute('data-item') : null;
    if (item) {
      await page.goto('/plaza/avatar?tab=closet');
      await expect(page.getByTestId(`wear-${item}`)).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test('間違えた道はマグマへ落ち、半々に分かれると岩に激突する', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const guest = await context.newPage();
  try {
    await board(page, guest);

    // 2人とも間違えた側へ。
    const side = await correctSide(page, 0);
    await page.getByTestId(`side-${other(side)}`).click();
    await guest.getByTestId(`side-${other(side)}`).click();
    await expect(page.getByTestId('trolley')).toHaveAttribute('data-outcome', 'wrong', {
      timeout: 12_000,
    });
    await expect(page.getByTestId('banner')).toContainText('マグマ');
    await expect(guest.getByTestId('trolley')).toHaveAttribute('data-result', 'magma', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('game-result')).toContainText('マグマに落ちてしまった');

    // もう一回。前の回の立ち位置は持ち越さず、はじめの並び（左右に1人ずつ）から始まる。
    // どちらの画面でも同じ数に見えること（見た目とサーバーの数え方がずれていないこと）。
    await page.getByTestId('rematch').click();
    const next = await correctSide(page, 0);
    for (const view of [page, guest]) {
      await expect(view.getByTestId('side-left')).toContainText('1人');
      await expect(view.getByTestId('side-right')).toContainText('1人');
    }
    // こんどは左右に分かれる。
    await page.getByTestId(`side-${next}`).click();
    await guest.getByTestId(`side-${other(next)}`).click();
    await expect(page.getByTestId('trolley')).toHaveAttribute('data-outcome', 'tie', {
      timeout: 12_000,
    });
    await expect(page.getByTestId('banner')).toContainText('まっぷたつ');
    await expect(guest.getByTestId('game-result')).toContainText('岩に激突', { timeout: 10_000 });
  } finally {
    await context.close();
  }
});
