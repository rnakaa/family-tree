import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/** みんなの水槽（rnakaa/family-tree#37）：2つのアカウントで、お互いが飾った魚が見える。 */

async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

/** 釣り場で1匹釣って「とっておく」。釣った種類を返し、ひろばへ戻る。 */
async function catchAndKeep(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByRole('button', { name: '釣り場へ歩いていく' }).click();
  const dialog = page.getByTestId('portal-dialog');
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'はい' }).click();
  await page.waitForURL(/\/plaza\/fishing\/[a-z0-9]{6}$/);
  const game = page.getByTestId('fishing');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
  // 食いついた瞬間にアワセる見張り役。
  await page.evaluate(() => {
    new MutationObserver(() => {
      const phase = document.querySelector('[data-testid="fishing"]')?.getAttribute('data-phase');
      if (phase !== 'bite') return;
      document.querySelector<HTMLButtonElement>('[data-testid="fishing-hook"]')?.click();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
  });
  const reel = page.getByTestId('fishing-reel');
  for (let attempt = 0; attempt < 6; attempt++) {
    await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
    await page.getByTestId('fishing-cast').hover();
    await page.mouse.down();
    await page.waitForTimeout(350);
    await page.mouse.up();
    await expect(game).not.toHaveAttribute('data-phase', 'ready');
    await expect(game).toHaveAttribute('data-phase', /^(fight|missed|ready)$/, {
      timeout: 45_000,
    });
    while ((await game.getAttribute('data-phase')) === 'fight') {
      await reel
        .evaluate(
          (element) => {
            for (let count = 0; count < 3; count++) (element as HTMLButtonElement).click();
          },
          undefined,
          { timeout: 1000 },
        )
        .catch(() => undefined);
    }
    const phase = await game.getAttribute('data-phase');
    if (phase === 'caught') {
      const card = page.getByTestId('fishing-catch');
      const species = (await card.getAttribute('data-species')) ?? '';
      const keep = card.getByTestId('fishing-keep');
      // とっておくか選べるのは、釣れた魚の記録が終わってから。
      await expect(
        keep.or(card.getByTestId('fishing-release')).or(page.getByTestId('fishing-again')).first(),
      ).toBeVisible({ timeout: 30_000 });
      if (await keep.isVisible().catch(() => false)) {
        await keep.click();
        await expect(card.getByTestId('fishing-decided')).toBeVisible();
        await page.getByTestId('room-leave').click();
        await page.waitForURL(/\/plaza$/);
        return species;
      }
      // とっておけない魚（ウミガメなど）なら、はなして、もう一度（はずれなら、そのまま次へ）。
      const release = card.getByTestId('fishing-release');
      if (await release.isVisible().catch(() => false)) await release.click();
    }
    if (['caught', 'escaped'].includes(phase ?? '')) {
      await page.getByTestId('fishing-again').click();
    }
  }
  throw new Error('魚が釣れませんでした');
}

/**
 * 飾れる魚を用意する。とっておいた魚がもうあれば、それを使う（なければ釣りに行く）。
 * 3Dのひろばを開いたままにすると、もう1人の釣りの画面の描画と取り合いになるので、
 * 用意ができたら軽い画面（図鑑）で待つ。
 */
async function readyFish(page: Page): Promise<string> {
  const tank = (await (await page.request.get('/api/v1/plaza/aquarium/mine')).json()) as {
    candidates: { species: string }[];
  };
  let species = tank.candidates[0]?.species;
  if (!species) {
    await openPlaza(page);
    species = await catchAndKeep(page);
  }
  await page.goto('/plaza/dex');
  return species;
}

/** みんなの水槽を開く。 */
async function openAquarium(page: Page): Promise<void> {
  await openPlaza(page);
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-aquarium').click();
  const dialog = page.getByTestId('aquarium-dialog');
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('aquarium-yes').click();
  await expect(page.getByTestId('aquarium-sheet')).toBeVisible();
}

/** 自分の区画に、その種類の魚を飾る（空きがなければ、いちばん前と入れかえる）。 */
async function display(page: Page, species: string): Promise<void> {
  const mine = page.getByTestId('aquarium-mine');
  const empty = mine.locator('[data-testid^="aquarium-slot-"][data-filled="false"]').first();
  const slot = (await empty.count()) > 0 ? empty : mine.getByTestId('aquarium-slot-0');
  await slot.click();
  await page
    .getByTestId('aquarium-picker')
    .locator(`[data-testid="aquarium-candidate"][data-species="${species}"]`)
    .first()
    .click();
  await expect(page.getByTestId('aquarium-picker')).toBeHidden();
}

test('2つのアカウントで、お互いが水槽に飾った魚が見える（#37）', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    const mine = await readyFish(page);
    const theirs = await readyFish(other);
    const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
    const them = (await (await other.request.get('/api/v1/me')).json()) as { id: string };

    // 1人目が水槽を開いたまま、2人目が飾ると、1人目の画面にもすぐ届く。
    await openAquarium(page);
    await display(page, mine);
    await openAquarium(other);
    await display(other, theirs);
    const section = (page_: Page, userId: string, fish: string) =>
      page_.locator(
        `[data-testid="aquarium-section"][data-user="${userId}"] [data-testid="aquarium-fish"][data-species="${fish}"]`,
      );
    await expect(section(page, them.id, theirs).first()).toBeVisible({ timeout: 20_000 });
    await expect(section(other, me.id, mine).first()).toBeVisible({ timeout: 20_000 });
  } finally {
    await context.close();
  }
});
