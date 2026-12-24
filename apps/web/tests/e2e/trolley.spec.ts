import { expect, type Page, test } from '@playwright/test';
import { questionBank } from '../../../api/src/realtime/trolley-questions';
import { PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

/**
 * トロッコ（rnakaa/family-tree#9）。答えは画面に出ないので、
 * サーバーと同じ問題集から正しい側を調べて、わざと正解・不正解・半々に分かれる。
 */

const answers = new Map(
  (['ja', 'en', 'ru'] as const).flatMap((locale) =>
    questionBank.map((question) => [question.text[locale], question.correct[locale]] as const),
  ),
);

const ROUNDS = 10;

async function enterPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await expect(page.locator('.plaza-tag--self')).toBeVisible();
}

/** 入口からトロッコの部屋に入る。 */
async function enterRoom(host: Page): Promise<void> {
  await enterPlaza(host);
  await host.getByRole('button', { name: 'あそび場' }).click();
  await host.getByRole('button', { name: 'トロッコへ歩いていく' }).click();
  await host.getByTestId('portal-dialog').getByRole('button', { name: 'はい' }).click({
    timeout: 30_000,
  });
  await host.waitForURL(/\/plaza\/trolley\/[a-z0-9]{6}$/);
}

/** 部屋に入り、相手を招待して、はじめる。 */
async function board(host: Page, guest: Page): Promise<void> {
  await enterPlaza(guest);
  await enterRoom(host);
  await host
    .getByTestId('invite-candidate')
    .filter({ hasText: secondAccount.name })
    .getByRole('button', { name: '招待' })
    .click();
  await guest.getByTestId('invitation').getByRole('button', { name: '行く' }).click();
  await guest.waitForURL(host.url());
  // 1人でもはじめられるので、相手が部屋に着くまで待ってから押す。
  await expect(host.getByTestId('room-member')).toHaveCount(2, { timeout: 30_000 });
  await host.getByTestId('room-start').click();
  await expect(host.getByTestId('trolley')).toBeVisible();
  await expect(guest.getByTestId('trolley')).toBeVisible();
}

/** その回の問題が出るのを待ち、正しい側を返す。 */
async function correctSide(page: Page, round: number): Promise<'left' | 'right'> {
  const trolley = page.getByTestId('trolley');
  await expect(trolley).toHaveAttribute('data-round', String(round), { timeout: 20_000 });
  await expect(trolley).toHaveAttribute('data-phase', 'question', { timeout: 20_000 });
  const text = await page.getByTestId('question-text').innerText();
  const correct = answers.get(text);
  expect(correct, text).toBeTruthy();
  // 一方の答えがもう一方を含むことがあるので、部分一致にはしない。
  const left = await page.getByTestId('side-left').locator('.trolley-plate__text').innerText();
  return left === correct ? 'left' : 'right';
}

const other = (side: 'left' | 'right') => (side === 'left' ? 'right' : 'left');

/** 寄って「決めた！」を押す。全員が押すと、締め切りを待たずに走り出す。 */
async function lockIn(page: Page, side: 'left' | 'right'): Promise<void> {
  await page.getByTestId(`side-${side}`).click();
  await page.getByTestId('lock-in').click();
}

/** うんちくを読んで、次へ。 */
async function nextQuestion(...pages: Page[]): Promise<void> {
  for (const page of pages) {
    await expect(page.getByTestId('fact-text')).not.toBeEmpty({ timeout: 15_000 });
  }
  for (const page of pages) await page.getByTestId('fact-next').click();
}

test('みんなで正しい側へ寄れば10問進んでゴールし、振り返りと報酬・宝箱が届く', async ({
  page,
  browser,
}) => {
  test.setTimeout(360_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const guest = await context.newPage();
  try {
    await board(page, guest);
    for (let round = 0; round < ROUNDS; round++) {
      const side = await correctSide(page, round);
      if (round === 0) {
        // 1人だけ決めても、もう1人を待つ。残り5秒からは大きな数字で数える。
        await lockIn(page, side);
        await guest.getByTestId(`side-${side}`).click();
        await expect(page.getByTestId('trolley')).toHaveAttribute('data-launched', 'false');
        await expect(page.getByTestId('countdown')).toBeVisible({ timeout: 16_000 });
      } else {
        await Promise.all([lockIn(page, side), lockIn(guest, side)]);
      }
      await expect(page.getByTestId('trolley')).toHaveAttribute('data-outcome', 'correct', {
        timeout: 12_000,
      });
      await nextQuestion(page, guest);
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
    // 途中で上限に届いた日は、宝箱とお知らせの両方が出る。
    await expect(chest.or(mine.getByTestId('reward-capped')).first()).toBeVisible();
    // 出た問題とうんちくを、全部ふり返れる。
    await expect(page.getByTestId('review-entry')).toHaveCount(ROUNDS);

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

test('間違えても半々に分かれてもランタンが消え、3つとも消えるとおしまい', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const guest = await context.newPage();
  try {
    await board(page, guest);
    const trolley = page.getByTestId('trolley');
    await expect(trolley).toHaveAttribute('data-lanterns', '3');

    // 2人とも間違えた側へ。
    const first = await correctSide(page, 0);
    // どちらの画面でも同じ数に見えること（見た目とサーバーの数え方がずれていないこと）。
    for (const view of [page, guest]) {
      await expect(view.getByTestId('side-left')).toContainText('1人');
      await expect(view.getByTestId('side-right')).toContainText('1人');
    }
    await Promise.all([lockIn(page, other(first)), lockIn(guest, other(first))]);
    // 看板は数秒で消えるので、結果と同時に待つ。
    await Promise.all([
      expect(trolley).toHaveAttribute('data-outcome', 'wrong', { timeout: 12_000 }),
      expect(page.getByTestId('banner')).toContainText('マグマ', { timeout: 12_000 }),
    ]);
    await expect(trolley).toHaveAttribute('data-lanterns', '2');
    // 正しい答えが、うんちくのカードに出る。
    await expect(page.getByTestId('fact-answer')).not.toBeEmpty({ timeout: 15_000 });
    await nextQuestion(page, guest);

    // こんどは左右に分かれる。
    const second = await correctSide(page, 1);
    await Promise.all([lockIn(page, second), lockIn(guest, other(second))]);
    // 看板は数秒で消えるので、結果と同時に待つ。
    await Promise.all([
      expect(trolley).toHaveAttribute('data-outcome', 'tie', { timeout: 12_000 }),
      expect(page.getByTestId('banner')).toContainText('まっぷたつ', { timeout: 12_000 }),
    ]);
    await expect(trolley).toHaveAttribute('data-lanterns', '1');
    await nextQuestion(page, guest);

    // 最後のランタンも消えると、おしまい。
    const third = await correctSide(page, 2);
    await Promise.all([lockIn(page, other(third)), lockIn(guest, other(third))]);
    await expect(guest.getByTestId('trolley')).toHaveAttribute('data-result', 'magma', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('game-result')).toContainText('マグマに落ちてしまった');
    await expect(page.getByTestId('review-entry')).toHaveCount(3);

    // もう一回。ランタンは3つに戻る。
    await page.getByTestId('rematch').click();
    await correctSide(page, 0);
    await expect(trolley).toHaveAttribute('data-lanterns', '3');
  } finally {
    await context.close();
  }
});

test('1人でも遊べて、絵を見て答える問題では絵が出る', async ({ page }) => {
  test.setTimeout(150_000);
  await enterRoom(page);
  await page.getByTestId('room-start').click();
  await lockIn(page, await correctSide(page, 0));
  await nextQuestion(page);
  // 2問目は、いつも絵を見て答える問題。
  const side = await correctSide(page, 1);
  const image = page.getByTestId('question-image');
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('complete', true);
  expect(await image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(200);
  // 代わりの文とファイル名から、答えが分からない。
  const text = await page.getByTestId('question-text').innerText();
  expect(await image.getAttribute('alt')).not.toContain(answers.get(text)!);
  expect(await image.getAttribute('src')).toMatch(/\/quiz\/[0-9a-f]{8}\.webp$/);
  await lockIn(page, side);
  await expect(page.getByTestId('trolley')).toHaveAttribute('data-outcome', 'correct', {
    timeout: 12_000,
  });
});
