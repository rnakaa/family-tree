import { expect, type Page, test } from '@playwright/test';
import { settle } from './helpers';

/** 年表と地図（要件 6章「表示」）。 */

/** 見方を切り替える。ページの切り替えの最中は押しても届かないので、終わってから押す。 */
async function choose(page: Page, label: string): Promise<void> {
  const radio = page.getByRole('radio', { name: label, exact: true });
  await settle(page);
  await radio.click({ force: true });
  await expect(radio).toBeChecked();
}

async function years(page: Page, selector: string): Promise<number[]> {
  return (await page
    .locator(selector)
    .evaluateAll((items) =>
      items.map((item) => Number(item.getAttribute('data-year'))),
    )) as number[];
}

test.describe('年表', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/timeline');
    await expect(page.getByRole('heading', { name: '一族の年表' })).toBeVisible();
  });

  test('出来事が古い順に並ぶ', async ({ page }) => {
    const vertical = '[data-timeline="vertical"] > li[data-year]';
    await page.locator(vertical).first().waitFor();
    const list = await years(page, vertical);
    expect(list.length).toBeGreaterThan(5);
    expect(list).toEqual([...list].sort((a, b) => a - b));
  });

  test('種類では絞れず、自分の家系とそれ以外に分けられる', async ({ page }) => {
    await page.locator('[data-timeline="vertical"] article').first().waitFor();
    await expect(page.getByRole('button', { name: /^結婚/ })).toHaveCount(0);

    const mine = page.getByRole('button', { name: /^自分の家系/ });
    const others = page.getByRole('button', { name: /^それ以外/ });
    // アカウントが家系図の人物につながっていないと、分ける基準がないのでボタンを出さない。
    test.skip((await mine.count()) === 0, 'このアカウントは家系図の人物につながっていない');

    const number = async (text: Promise<string>) => Number((await text).match(/\d+/)?.[0]);
    const shown = () => number(page.getByText(/^\d+件の出来事$/).innerText());
    const total = await shown();
    const mineCount = await number(mine.innerText());
    const othersCount = await number(others.innerText());
    expect(mineCount + othersCount).toBe(total);

    await mine.click();
    await expect(mine).toHaveAttribute('aria-pressed', 'true');
    expect(await shown()).toBe(mineCount);

    // もう片方を押すと、こちらは外れる。
    await others.click();
    await expect(mine).toHaveAttribute('aria-pressed', 'false');
    expect(await shown()).toBe(othersCount);

    // もう一度押すと外れて、全部に戻る。
    await others.click();
    await expect(others).toHaveAttribute('aria-pressed', 'false');
    expect(await shown()).toBe(total);
  });

  test('人物から家系図へ戻れる', async ({ page }) => {
    await page.locator('[data-timeline="vertical"] article a').first().click();
    await page.waitForURL(/\/\?person=/);
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
  });

  test('見方は縦の年表だけ（切り替えはない）', async ({ page }) => {
    await expect(page.locator('[data-timeline="vertical"]')).toBeVisible();
    await expect(page.locator('[data-timeline]')).toHaveCount(1);
  });
});

test.describe('地図', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/map');
    await expect(page.getByRole('heading', { name: '一族の地図' })).toBeVisible();
    // スマホでは操作の欄がたたまれているので開いておく。
    const expand = page.getByRole('button', { name: '操作を開く' });
    if (await expand.isVisible()) await expand.click();
  });

  test('場所のピンが出る', async ({ page }) => {
    await page.locator('.maplibregl-marker:visible').first().waitFor({ timeout: 25_000 });
    expect(await page.locator('.maplibregl-marker:visible').count()).toBeGreaterThan(0);
  });

  test('墓地を開くと、誰が眠っているか分かる', async ({ page }) => {
    await page.locator('.maplibregl-marker:visible').first().waitFor({ timeout: 25_000 });
    // ピンは重なるとまとまるので、一覧から名前で選ぶ。
    const list = page.getByRole('button', { name: /場所の一覧/ });
    if ((await list.getAttribute('aria-expanded')) !== 'true') await list.click();
    await page
      .getByRole('button', { name: /法泉寺/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: /法泉寺/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^墓地/ })).toBeVisible();
    // 寄っていくと細かい地図に切り替わり、出典（OpenStreetMapの条件）が出る。
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap', {
      timeout: 15_000,
    });
  });

  test('種類で絞り込める', async ({ page }) => {
    await page.locator('.maplibregl-marker:visible').first().waitFor({ timeout: 25_000 });
    const graves = page.getByRole('button', { name: '墓地', exact: true });
    await expect(graves).toHaveAttribute('aria-pressed', 'true');
    await graves.click();
    await expect(graves).toHaveAttribute('aria-pressed', 'false');
    // 出身地も消すと、ピンがなくなる。
    await page.getByRole('button', { name: '出身地', exact: true }).click();
    await expect(page.locator('.maplibregl-marker:visible')).toHaveCount(0);
  });

  test('いまの家族のつながりの線は、今年を見ているときだけ出る', async ({ page }) => {
    const living = page.getByRole('button', { name: 'いまの家族のつながり', exact: true });
    await expect(living).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '移り住み' })).toHaveCount(0);
    const hint = page.getByText(/年を「すべての年」にしているときだけ/);
    await expect(hint).toHaveCount(0);
    await page.getByRole('slider', { name: '年' }).fill('1950');
    await expect(hint).toBeVisible();
    await living.click();
    await expect(living).toHaveAttribute('aria-pressed', 'false');
    await expect(hint).toHaveCount(0);
  });

  test('地球儀・平面・立体を切り替えられる', async ({ page }) => {
    for (const label of ['平面', '立体', '地球儀']) {
      await choose(page, label);
    }
  });
});
