import { expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, secondStateFile } from './helpers';

/**
 * みんなの花壇（rnakaa/family-tree#45）：ひろばの西のアーチから花壇へ入れる。種をまくと、
 * 家族が水をやれ、持ち主に知らせが届き、水をもらった日の数で咲く。
 * 咲いた花は摘んで花束にし、家族の花壇に飾れる。
 * 日付は開発用の ?date= で進める（遠い未来の日にして、ほかのテストと重ならないようにする）。
 */

interface Bed {
  personId: string;
  name: string;
  ownerId: string | null;
}

async function openPlaza(page: Page): Promise<void> {
  await page.goto('/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  await closeStampCard(page);
}

async function openGarden(page: Page, date: string): Promise<void> {
  await page.goto(`/plaza/garden?date=${date}`);
  await expect(page.getByTestId('garden-bed').first()).toBeAttached({ timeout: 60_000 });
}

/** 名前でさがして、その花壇を選ぶ（同じ名前の人もいるので、選ぶのは人で決める）。 */
async function chooseBed(page: Page, bed: Bed): Promise<void> {
  await page.getByTestId('garden-search').click();
  await page.getByTestId('garden-search-input').fill(bed.name);
  await page.locator(`[data-testid="garden-search-result"][data-person="${bed.personId}"]`).click();
  await expect(page.getByTestId('garden-card')).toHaveAttribute('data-person', bed.personId);
}

test('ひろばの西のアーチから、みんなの花壇へ入り、ひろばへ戻れる（#45）', async ({ page }) => {
  test.slow();
  await openPlaza(page);
  await page.getByRole('button', { name: 'あそび場' }).click();
  await page.getByTestId('walk-garden').click();
  const dialog = page.getByTestId('portal-dialog');
  await expect(dialog).toContainText('みんなの花壇', { timeout: 60_000 });
  await page.getByTestId('portal-yes').click();
  await expect(page).toHaveURL(/\/plaza\/garden/);
  await expect(page.getByTestId('garden-bed').first()).toBeAttached({ timeout: 60_000 });
  await expect(page.getByTestId('garden-page-label')).toContainText('1 /');

  await page.getByTestId('garden-leave').click();
  await expect(page).toHaveURL(/\/plaza$/);
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
});

test('種をまくと家族が水をやれ、持ち主に知らせが届き、日がたつと咲く（#45）', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ storageState: secondStateFile });
  const owner = await context.newPage();
  // 花壇を持つ人（2人目）を、家系図のまだだれにもつながっていない人につなぐ（終わったら戻す）。
  const other = (await (await owner.request.get('/api/v1/me')).json()) as { id: string };
  const year = 2200 + Math.floor(Math.random() * 600);
  const day = (n: number) => `${year}-04-${String(10 + n).padStart(2, '0')}`;
  const { beds } = (await (
    await page.request.get(`/api/v1/plaza/garden?date=${day(0)}`)
  ).json()) as {
    beds: Bed[];
  };
  const bed = beds.filter((entry) => entry.ownerId === null).at(-1)!;
  const linked = await page.request.patch(`/api/v1/admin/users/${other.id}`, {
    data: { personId: bed.personId },
  });
  expect(linked.ok()).toBe(true);
  try {
    // 持ち主が、自分の花壇に種（野の花）をまく。
    await openGarden(owner, day(0));
    await owner.getByTestId('garden-mine').click();
    const card = owner.getByTestId('garden-card');
    await expect(card).toContainText(bed.name);
    await card.getByTestId('garden-plant').click();
    await card.locator('[data-testid="garden-seed"][data-flower="wild"]').click();
    await expect(owner.getByTestId('garden-toast')).toContainText('野の花の種をまきました');
    const ownerTag = owner.locator(`[data-testid="garden-bed"][data-person="${bed.personId}"]`);
    await expect(ownerTag).toHaveAttribute('data-stage', 'seed');

    // 家族（1人目）が、名前でさがして水をやる。持ち主に知らせが届く。
    await openGarden(page, day(0));
    await chooseBed(page, bed);
    await page.getByTestId('garden-water').click();
    await expect(page.getByTestId('garden-toast')).toContainText('水をやりました');
    const tag = page.locator(`[data-testid="garden-bed"][data-person="${bed.personId}"]`);
    await expect(tag).toHaveAttribute('data-stage', 'sprout');
    await expect(tag).toHaveAttribute('data-watered', 'true');
    await expect(page.getByTestId('garden-water')).toBeDisabled();
    await expect(
      owner.getByTestId('garden-notice').filter({ hasText: '花壇に水をくれました' }).first(),
    ).toBeVisible({ timeout: 20_000 });

    // 次の日はつぼみ、その次の日に咲く（野の花は、水をもらって3日）。
    await openGarden(page, day(1));
    await chooseBed(page, bed);
    await page.getByTestId('garden-water').click();
    await expect(tag).toHaveAttribute('data-stage', 'bud');
    await openGarden(page, day(2));
    await chooseBed(page, bed);
    await page.getByTestId('garden-water').click();
    await expect(page.getByTestId('garden-toast')).toContainText('野の花が咲きました');
    await expect(tag).toHaveAttribute('data-stage', 'bloom');
    await expect(
      owner.getByTestId('garden-notice').filter({ hasText: 'あなたの花壇に、野の花が咲きました' }),
    ).toBeVisible({ timeout: 20_000 });

    // 何色だったかがわかり、家族の花図鑑に載る。摘めるのは、持ち主と植えた人だけ。
    const reveal = page.getByTestId('garden-reveal');
    await expect(reveal).toBeVisible();
    const variety = await reveal.getAttribute('data-variety');
    await expect(page.getByTestId('garden-cut')).toHaveCount(0);
    await reveal.click();
    await page.getByTestId('garden-dex-open').click();
    await expect(
      page.locator(`[data-testid="garden-dex-flower"][data-key="wild:${variety}"]`),
    ).toHaveAttribute('data-found', 'true');

    // 持ち主が摘むと、株はつぼみに戻る。摘んだ花で花束をつくり、家族の花壇に飾る。
    await openGarden(owner, day(2));
    await chooseBed(owner, bed);
    await owner.getByTestId('garden-cut').click();
    await expect(owner.getByTestId('garden-toast')).toContainText('野の花を3本、かごに入れました');
    await expect(ownerTag).toHaveAttribute('data-stage', 'bud');
    const friend = beds.find((entry) => entry.personId !== bed.personId && !entry.ownerId)!;
    await chooseBed(owner, friend);
    await owner.getByTestId('garden-bouquet').click();
    for (let count = 0; count < 3; count++) await owner.getByTestId('garden-stem').first().click();
    await owner.getByTestId('garden-bouquet-message').fill('いつもありがとう');
    await owner.getByTestId('garden-bouquet-send').click();
    await expect(owner.getByTestId('garden-toast')).toContainText('花束を飾りました');
    await expect(owner.getByTestId('garden-bouquets')).toContainText('いつもありがとう');
  } finally {
    await page.request.patch(`/api/v1/admin/users/${other.id}`, { data: { personId: null } });
    await context.close();
  }
});

test('まだ何も植わっていないときは、水やりではなく、種まきへ案内する', async ({ page }) => {
  await page.route('**/api/v1/plaza/garden?*', async (route) => {
    const response = await route.fetch();
    const garden = (await response.json()) as { beds: { plant: unknown }[] };
    await route.fulfill({
      response,
      // 空いている花壇には、だれでも種をまける（サーバーの決まりと同じにそろえる）。
      json: {
        ...garden,
        beds: garden.beds.map((bed) => ({ ...bed, plant: null, canPlant: true })),
      },
    });
  });
  await openGarden(page, '2190-04-10');
  const next = page.getByTestId('garden-next-thirsty');
  await expect(next).toHaveText('種をまいてみましょう');
  await next.click();
  await expect(page.getByTestId('garden-card').getByTestId('garden-plant')).toBeVisible();
});
