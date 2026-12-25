import { expect, type Page, test } from '@playwright/test';
import { linkAccount, settle } from './helpers';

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
  /** テストのためにつないだ人物を、もとに戻す。 */
  let restore: (() => Promise<void>) | undefined;
  test.afterEach(async () => {
    await restore?.();
    restore = undefined;
  });
  test.beforeEach(async ({ page }) => {
    await page.goto('/timeline');
    await expect(page.getByRole('heading', { name: '一族の年表' })).toBeVisible();
  });

  test('出来事が古い順に並ぶ', async ({ page }) => {
    const rows = '[data-timeline="scroll"] > li[data-year]';
    await page.locator(rows).first().waitFor();
    const list = await years(page, rows);
    expect(list.length).toBeGreaterThan(5);
    expect(list).toEqual([...list].sort((a, b) => a - b));
  });

  test('種類では絞れず、自分の家系とそれ以外に分けられる', async ({ page }) => {
    // アカウントが家系図の人物につながっていないと、分ける基準がないのでボタンを出さない。
    restore = await linkAccount(page);
    await page.reload();
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await expect(page.getByRole('button', { name: /^結婚/ })).toHaveCount(0);

    const mine = page.getByRole('button', { name: /^自分の家系/ });
    const others = page.getByRole('button', { name: /^それ以外/ });
    await expect(mine).toBeVisible();

    const number = async (text: Promise<string>) => Number((await text).match(/\d+/)?.[0]);
    const shown = () =>
      number(
        page
          .locator('header')
          .getByText(/^\d+件の出来事$/)
          .innerText(),
      );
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
    await page.locator('[data-timeline="scroll"] article a').first().click();
    await page.waitForURL(/\/\?person=/);
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
  });

  /** 巻物のはじまりからどれだけ進んだか（日本語は左へ、ほかの言語は右へ進む）。 */
  const progress = (page: Page) =>
    page.locator('[data-timeline-window]').evaluate((box) => Math.abs(box.scrollLeft));

  /** 2つの年の、画面での左右の位置。 */
  const places = (page: Page) =>
    page
      .locator('[data-timeline="scroll"] > li[data-year]')
      .evaluateAll((items) => items.slice(0, 5).map((item) => item.getBoundingClientRect().left));

  test('日本語は縦書きで、右が古く、左へ進むほど新しい', async ({ page }) => {
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    const lefts = await places(page);
    expect(lefts).toEqual([...lefts].sort((a, b) => b - a));
    const mode = await page
      .locator('[data-timeline="scroll"] article')
      .first()
      .evaluate((article) => getComputedStyle(article).writingMode);
    expect(mode).toBe('vertical-rl');
    // ページは縦に流れない（巻物が画面に収まっている）。
    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('英語は横書きで、左から右へ進む', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('PARAGLIDE_LOCALE', 'en'));
    await page.reload();
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    const lefts = await places(page);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    const mode = await page
      .locator('[data-timeline="scroll"] article')
      .first()
      .evaluate((article) => getComputedStyle(article).writingMode);
    expect(mode).toBe('horizontal-tb');
  });

  test('言語を替えても読んでいた年のまま、章が元号から西暦に変わる', async ({ page }) => {
    const ruler = page.getByRole('navigation', { name: /年代の目盛り|Years at a glance/ });
    const slider = ruler.getByRole('slider');
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await settle(page);
    await ruler.locator('[data-era="Showa"]').click();
    await expect(ruler.locator('[data-era="Showa"]')).toHaveAttribute('aria-current', 'true');
    await page.waitForTimeout(900);
    const year = await slider.getAttribute('aria-valuenow');

    await page.evaluate(() => localStorage.setItem('PARAGLIDE_LOCALE', 'en'));
    await page.reload();
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await expect(slider).toHaveAttribute('aria-valuenow', year!);
    const names = await page.locator('[data-timeline="scroll"] h2').allTextContents();
    expect(names.length).toBeGreaterThan(3);
    for (const name of names) expect(name).toMatch(/^\d{3}0s$/);
    // 目盛りの名前は、どの幅でも途中で切れない。
    const cut = await ruler
      .locator('[data-era]')
      .evaluateAll((items) => items.filter((item) => item.scrollWidth > item.clientWidth).length);
    expect(cut).toBe(0);
  });

  test('ホイール・キーボード・目盛りで進む', async ({ page, isMobile }) => {
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await settle(page);
    expect(await progress(page)).toBeLessThan(5);

    if (!isMobile) {
      // 縦に回しても、横へ進む。
      await page.locator('[data-timeline-window]').hover();
      await page.mouse.wheel(0, 400);
      await expect.poll(() => progress(page)).toBeGreaterThan(300);
      // つかんで右へ引くと、続き（左）が出てくる。
      const before = await progress(page);
      const box = (await page.locator('[data-timeline-window]').boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height - 40, { steps: 5 });
      await page.waitForTimeout(100);
      await page.mouse.up();
      expect(await progress(page)).toBeGreaterThan(before + 150);
    }

    // 左向きの矢印で新しい方へ、右向きで古い方へ。
    await page.keyboard.press('Home');
    await expect.poll(() => progress(page)).toBeLessThan(5);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => progress(page)).toBeGreaterThan(150);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => progress(page)).toBeLessThan(5);

    // 目盛りの最後の元号を押すと、その章の扉が見える。
    const last = page
      .getByRole('navigation', { name: '年代の目盛り' })
      .locator('[data-era]')
      .last();
    const era = await last.getAttribute('data-era');
    await last.click();
    await expect(last).toHaveAttribute('aria-current', 'true');
    await expect(
      page.locator(`[data-timeline="scroll"] > li[data-era="${era}"]`).first(),
    ).toBeInViewport();
  });

  test('人のページから戻ると、読んでいたところから続く', async ({ page }) => {
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await settle(page);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    await expect.poll(() => progress(page)).toBeGreaterThan(300);
    await page.waitForTimeout(700);
    const links = page.locator('[data-timeline="scroll"] article a');
    const index = await links.evaluateAll((items) =>
      items.findIndex((item) => {
        // 画面の外の年は描いていないので、まず年の場所で確かめる。
        const year = item.closest('li')!.getBoundingClientRect();
        if (year.right < 0 || year.left > window.innerWidth) return false;
        const box = item.getBoundingClientRect();
        return box.left > 40 && box.right < window.innerWidth - 40;
      }),
    );
    const at = await progress(page);
    await links.nth(index).click();
    await page.waitForURL(/\/\?person=/);
    await page.goBack();
    await page.locator('[data-timeline="scroll"] article').first().waitFor();
    await expect.poll(async () => Math.abs((await progress(page)) - at)).toBeLessThan(60);
  });

  test('見方は巻物だけ（切り替えはない）', async ({ page }) => {
    await expect(page.locator('[data-timeline="scroll"]')).toBeVisible();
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

  // 端末は明るい設定。どの設定でも地図は暗く、ほかの画面と保存した設定は変わらない。
  for (const choice of ['light', 'system', 'dark'] as const) {
    test(`地図はいつも暗く、ほかの画面へ移ると元に戻る（設定は ${choice}）`, async ({ page }) => {
      const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
      const saved = () => page.evaluate(() => localStorage.getItem('family-tree.display'));
      await page.emulateMedia({ colorScheme: 'light' });
      await page.evaluate(
        (value) => localStorage.setItem('family-tree.display', JSON.stringify({ theme: value })),
        choice,
      );
      const before = await saved();
      const usual = choice === 'dark' ? 'dark' : 'light';
      // 直接開いたときは、画面が出る前から暗い。
      await page.goto('/map', { waitUntil: 'commit' });
      await page.waitForFunction(() => document.documentElement.dataset.theme);
      expect(await theme()).toBe('dark');
      await expect(page.getByRole('heading', { name: '一族の地図' })).toBeVisible();
      expect(await theme()).toBe('dark');
      await page.locator('nav a[href="/timeline"]:visible').first().click();
      await expect(page.getByRole('heading', { name: '一族の年表' })).toBeVisible();
      expect(await theme()).toBe(usual);
      await page.locator('nav a[href="/map"]:visible').first().click();
      await expect(page.getByRole('heading', { name: '一族の地図' })).toBeVisible();
      expect(await theme()).toBe('dark');
      expect(await saved()).toBe(before);
    });
  }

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
    // さらに寄っていくと細かい地図に切り替わり、出典（OpenStreetMapの条件）が出る。
    await expect(async () => {
      await page.locator('.maplibregl-canvas').press('+');
      await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap', {
        timeout: 3_000,
      });
    }).toPass({ timeout: 20_000 });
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
