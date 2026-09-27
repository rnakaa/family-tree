import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/**
 * おとものペット（rnakaa/family-tree#44）：お店で買ったペットを連れて歩き、名前を付けると、
 * ほかの人の画面でも名札の下に名前が出る。近くのペットをなでると、持ち主に知らせが届く。
 */

async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

async function walkTo(page: Page, place: string): Promise<void> {
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId(place).click();
}

test('ペットを連れて歩き、名前を付けると、ほかの人にも見え、なでてもらえる（#44）', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  try {
    await openPlaza(page);
    const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
    const { pets } = (await (await page.request.get('/api/v1/plaza/pets')).json()) as {
      pets: { itemId: string }[];
    };

    // まだねこを持っていなければ、お店で買う（テスト用のアカウントはオーナーなので、コインを用意できる）。
    if (!pets.some((pet) => pet.itemId === 'pet-cat')) {
      await page.request.post(`/api/v1/admin/users/${me.id}/coins`, {
        data: { delta: 600, note: 'E2E のペット' },
      });
      await walkTo(page, 'walk-store');
      await page.getByTestId('store-yes').click({ timeout: 60_000 });
      const sheet = page.getByTestId('store-sheet');
      await page.getByRole('tab', { name: 'ペット' }).click();
      const cat = sheet.locator('[data-testid="store-item"][data-item="pet-cat"]');
      await cat.getByTestId('store-buy').click();
      await expect(cat).toContainText('持っています');
      await page.getByTestId('store-close').click();
    }

    // 持ち物から、ねこを連れて歩き、名前を付ける。
    await page.getByTestId('bag-button').click();
    const bag = page.getByTestId('bag-panel');
    const catRow = bag.locator('[data-testid="bag-item"][data-item="pet-cat"]');
    const walk = catRow.getByTestId('bag-pet-walk');
    if ((await walk.getAttribute('aria-pressed')) !== 'true') await walk.click();
    await expect(walk).toHaveAttribute('aria-pressed', 'true');
    const name = `たま${Date.now().toString(36).slice(-3)}`;
    await bag
      .locator('[data-testid="bag-pets"] li[data-item="pet-cat"]')
      .getByTestId('bag-pet-name')
      .click();
    await bag.getByTestId('bag-pet-name-input').fill(name);
    await bag.getByTestId('bag-pet-name-save').click();
    await expect(bag.getByTestId('bag-pets')).toContainText(name);
    await page.getByTestId('bag-button').click();

    // ほかの人の画面でも、名札の下にペットの名前が出る。
    await openPlaza(other);
    const label = other.locator(`.plaza-label[data-player="${me.id}"]`);
    await expect(label.getByTestId('plaza-pet-name')).toContainText(name, { timeout: 20_000 });

    // 2人とも掲示板の前へ。近くのペットを「なでる」と、持ち主に知らせが届く。
    await walkTo(page, 'walk-board');
    await walkTo(other, 'walk-board');
    const pat = other.getByTestId('pet-pat');
    await expect(pat).toBeVisible({ timeout: 60_000 });
    await expect(pat).toContainText(name);
    await pat.click();
    await expect(page.getByTestId('plaza-notice')).toContainText(`${name}をなでてくれました`, {
      timeout: 20_000,
    });
  } finally {
    await context.close();
  }
});
