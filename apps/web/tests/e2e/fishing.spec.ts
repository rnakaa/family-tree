import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondAccount, secondStateFile } from './helpers';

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

test('お店で釣り道具とエサが買え、釣り場の「道具」でエサを選ぶと、投げるたびに1つずつ減る（#35）', async ({
  page,
}) => {
  test.slow();
  // テスト用のアカウントはオーナーなので、手でコインを用意できる。
  const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
  await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
    data: { delta: 300, note: 'E2E fishing bait' },
  });
  await page.addInitScript(() => localStorage.setItem('family-tree.plaza-store-visited', '1'));
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);

  // お店の「釣り道具」には竿・糸・おもり・リールが並ぶ（景品の金の竿は売っていない）。
  await page.getByTestId('store-button').click();
  const sheet = page.getByTestId('store-sheet');
  await page.getByRole('tab', { name: '釣り道具' }).click();
  await expect(sheet.locator('[data-testid="store-item"][data-item="rod-bamboo"]')).toBeVisible();
  await expect(sheet.locator('[data-testid="store-item"][data-item="reel-spin"]')).toBeVisible();
  await expect(sheet.locator('[data-item="rod-gold"]')).toHaveCount(0);
  // エサ（ルアー）を1袋買う。
  await page.getByRole('tab', { name: 'エサ' }).click();
  const lure = sheet.locator('[data-testid="store-item"][data-item="bait-lure"]');
  await lure.getByTestId('store-buy').click();
  await expect(lure.getByTestId('store-buy')).toContainText('買いました');
  await page.getByTestId('store-close').click();

  // 釣り場へ行き、「道具」でルアーを選ぶ。
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByRole('button', { name: '釣り場へ歩いていく' }).click();
  const dialog = page.getByTestId('portal-dialog');
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'はい' }).click();
  await page.waitForURL(/\/plaza\/fishing\/[a-z0-9]{6}$/);
  const game = page.getByTestId('fishing');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });

  await page.getByTestId('fishing-tackle-button').click();
  const option = page.getByTestId('tackle-bait-bait-lure');
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '閉じる' }).click();
  const bait = page.getByTestId('fishing-bait');
  await expect(bait).toContainText('ルアー');
  const count = Number((await bait.textContent())?.match(/あと(\d+)個/)?.[1]);
  expect(count).toBeGreaterThan(0);

  // 投げると、エサが1つ減る。
  await cast(page);
  await expect(game).not.toHaveAttribute('data-phase', 'ready');
  await page.getByTestId('fishing-tackle-button').click();
  await expect(page.getByTestId('tackle-bait-bait-lure')).toContainText(`あと${count - 1}個`);

  // ほかのテストのために、エサの選び方を戻す。
  await page.request.put('/api/v1/plaza/loadout/bait', { data: { itemId: null } });
});

/** ひろばを開いて、つながるのを待つ。 */
async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

/** 食いついた瞬間にアワセる見張り役（画面の中で押す）。 */
async function watchBites(page: Page): Promise<void> {
  await page.evaluate(() => {
    new MutationObserver(() => {
      const phase = document.querySelector('[data-testid="fishing"]')?.getAttribute('data-phase');
      if (phase !== 'bite') return;
      document.querySelector<HTMLButtonElement>('[data-testid="fishing-hook"]')?.click();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
  });
}

test('2人ならボートで沖へ出られ、大物がかかると、もう1人が手伝える（#36）', async ({
  page,
  browser,
}) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    // 1人目が釣り場に入る。1人のときはボートを出せず、誘うボタンが出る。
    await openPlaza(page);
    await page.getByRole('button', { name: 'あそび場' }).click();
    await page.getByRole('button', { name: '釣り場へ歩いていく' }).click();
    const dialog = page.getByTestId('portal-dialog');
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole('button', { name: 'はい' }).click();
    await page.waitForURL(/\/plaza\/fishing\/[a-z0-9]{6}$/);
    const roomUrl = page.url();
    const game = page.getByTestId('fishing');
    await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('fishing-crew')).toHaveAttribute('data-crew', '1');
    await expect(page.getByTestId('fishing-boat')).toHaveCount(0);

    // ひろばにいる2人目を誘うと、遊んでいる最中の釣り場に入れる。
    await openPlaza(other);
    await page.getByTestId('fishing-invite-button').click();
    const invite = page.getByTestId('fishing-invite');
    const candidate = invite
      .getByTestId('invite-candidate')
      .filter({ hasText: secondAccount.name });
    await candidate.getByRole('button', { name: '招待' }).click();
    await invite.getByRole('button', { name: '閉じる' }).click();
    const invitation = other.getByTestId('invitation');
    await expect(invitation).toBeVisible({ timeout: 30_000 });
    await invitation.getByRole('button', { name: '行く' }).click();
    await other.waitForURL(roomUrl);
    const otherGame = other.getByTestId('fishing');
    await expect(otherGame).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('fishing-crew')).toHaveAttribute('data-crew', '2');

    // ボートを出せるのはホスト（部屋を作った人）だけ。全員で沖へ出る。
    await expect(other.getByTestId('fishing-boat')).toHaveCount(0);
    await page.getByTestId('fishing-boat').click();
    await expect(page.getByTestId('fishing-crew')).toHaveAttribute('data-boat', 'true');
    await expect(other.getByTestId('fishing-crew')).toHaveAttribute('data-boat', 'true');

    // 1人目が沖で釣る。大物がかかったら、2人目に「手伝う」が出て、2人で巻く。
    await watchBites(page);
    let helpedCatch = false;
    for (let attempt = 0; attempt < 8 && !helpedCatch; attempt++) {
      await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
      await cast(page);
      await expect(game).not.toHaveAttribute('data-phase', 'ready');
      await expect(page.getByTestId('fishing-depth')).toContainText('沖');
      await expect(game).toHaveAttribute('data-phase', /^(fight|missed|ready)$/, {
        timeout: 60_000,
      });
      if ((await game.getAttribute('data-phase')) !== 'fight') continue;
      const help = other.getByTestId('fishing-help');
      const big = await help
        .waitFor({ timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      // 2人とも、せいいっぱい連打する（数えるのは1秒に12回まで）。
      // 釣れる・にげられると、ボタンは消えるので、待ちすぎない。
      const tap = (button: typeof help) =>
        button
          .evaluate(
            (element) => {
              for (let count = 0; count < 3; count++) (element as HTMLButtonElement).click();
            },
            undefined,
            { timeout: 1000 },
          )
          .catch(() => undefined);
      const reel = page.getByTestId('fishing-reel');
      while ((await game.getAttribute('data-phase')) === 'fight') {
        await tap(reel);
        if (big) await tap(help);
      }
      const phase = await game.getAttribute('data-phase');
      if (phase === 'caught') {
        const card = page.getByTestId('fishing-catch');
        await expect(card).toBeVisible();
        if (big) {
          await expect(card.getByTestId('fishing-helpers')).toContainText(secondAccount.name);
          await expect(other.getByTestId('fishing-helped')).toBeVisible();
          helpedCatch = true;
        }
        const keep = card.getByTestId('fishing-keep');
        const release = card.getByTestId('fishing-release');
        // とっておくか選べるのは、釣れた魚の記録が終わってから（はずれ・宝箱なら、すぐ次へ）。
        await expect(keep.or(release).or(page.getByTestId('fishing-again')).first()).toBeVisible({
          timeout: 30_000,
        });
        if (await keep.isVisible().catch(() => false)) await keep.click();
        else if (await release.isVisible().catch(() => false)) await release.click();
      }
      if (['caught', 'escaped'].includes(phase ?? '')) {
        await page.getByTestId('fishing-again').click();
      }
    }
    expect(helpedCatch).toBe(true);

    // 2人目が岸（ひろば）に戻ると、1人になるので、ボートは岸に戻る。
    await other.getByTestId('room-leave').click();
    await other.waitForURL(/\/plaza$/);
    await expect(page.getByTestId('fishing-crew')).toHaveAttribute('data-boat', 'false', {
      timeout: 60_000,
    });
  } finally {
    await context.close();
  }
});
