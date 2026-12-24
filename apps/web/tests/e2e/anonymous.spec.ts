import { expect, test } from '@playwright/test';

/** ログイン前の画面（セッションなしで確かめる）。 */
test.use({ storageState: { cookies: [], origins: [] } });

test('ログインしていないと家系図は見えない', async ({ page }) => {
  await page.goto('/');
  await page.waitForURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'ようこそ' })).toBeVisible();
});

test('間違ったパスワードでは入れない', async ({ page }) => {
  await page.goto('/login');
  // 本物のアカウントは使わない。試行回数の制限（要件5章）に巻き込まれないため。
  await page.getByLabel('メールアドレス').fill('nobody-here@example.com');
  await page.getByLabel('パスワード').fill('wrong-password-here');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('英語に切り替えられる', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  // 打ちかけのメールアドレスは、言語を変えても残る（パスワードは残さない）。
  await page.getByLabel('Email').fill('nobody-here@example.com');
  await page.getByLabel('Password').fill('typed-before');
  await page.getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByLabel('Электронная почта')).toHaveValue('nobody-here@example.com');
  await expect(page.getByLabel('Пароль')).toHaveValue('');
  await expect(page).toHaveTitle('Корни');
});

test('使えない招待リンクは、やさしく断る', async ({ page }) => {
  await page.goto('/invite/this-token-does-not-exist-000000');
  await expect(page.getByText('この招待リンクは使えません')).toBeVisible();
});

test('「動きを減らす」設定の端末でも、扉の「演出を見る」で動かせて、次からも覚えている', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-motion', 'reduce');
  // 初めて開いたときは、絵の上に大きく1つだけ出る。2回目からは、ほかの切り替えと並ぶ。
  const play = page.getByRole('button', { name: '演出を見る' });
  await expect(play).toHaveCount(1);
  expect((await play.boundingBox())!.x).toBeLessThan(640);
  await play.click();
  await expect(root).toHaveAttribute('data-motion', 'full');
  await expect(page.getByLabel('メールアドレス')).toBeVisible();
  await page.reload();
  await expect(root).toHaveAttribute('data-motion', 'full');
});

test('初めての端末では「はじめての方」の入口が先にあり、使ったことのある端末では下に小さく出る', async ({
  page,
}) => {
  await page.goto('/login');
  const entrance = page.getByTestId('join-entrance');
  await expect(entrance).toContainText('はじめての方');
  const above = async () =>
    (await entrance.boundingBox())!.y < (await page.getByLabel('メールアドレス').boundingBox())!.y;
  expect(await above()).toBe(true);

  await page.evaluate(() => localStorage.setItem('family-tree.side', 'family'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'おかえりなさい' })).toBeVisible();
  expect(await above()).toBe(false);
  await entrance.click();
  await page.waitForURL('/join');
});

test('最初の演出は1回だけ。見終えた印が残り、「もう一度見る」で見直して、押すと飛ばせる', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  // 端末が明るい設定でも、はじめは灯りの夜。
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('family-tree.opening-seen')))
    .toBe('1');
  await page.getByRole('button', { name: '演出をもう一度見る' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('メールアドレス')).toBeVisible();
});

test('PC の低い画面でも、ログインと登録の画面は、スクロールなしの1枚に収まる', async ({ page }) => {
  test.slow();
  // 絵の動きは、ここでは確かめない。
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const locale of ['ja', 'en', 'ru'])
    for (const path of ['/login', '/join']) {
      await page.goto(path);
      await page.evaluate((value) => localStorage.setItem('PARAGLIDE_LOCALE', value), locale);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('form')).toBeVisible();
      for (const [width, height] of [
        [1536, 730],
        [1440, 780],
        [1366, 640],
        [1280, 600],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight), {
            message: `${path} ${locale} ${width}×${height} のはみ出し`,
          })
          .toBeLessThanOrEqual(0);
      }
      // もっと低い画面では、切れずにスクロールできる。
      await page.setViewportSize({ width: 1280, height: 380 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
        .toBeGreaterThan(0);
    }
});

test('言語は、端末の言語の先頭から日・英・露を探し、どれも無ければ英語。選んだ言語が優先', async ({
  browser,
}) => {
  test.slow();
  for (const [languages, heading, title, lang] of [
    [['fr-FR', 'zh-CN'], 'Welcome', 'Family Tree', 'en'],
    [['uk-UA', 'ru-RU', 'en-US'], 'Добро пожаловать', 'Корни', 'ru'],
    [['ja-JP', 'en-US'], 'ようこそ', '家系図', 'ja'],
  ] as const) {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.addInitScript(
      (value) => Object.defineProperty(navigator, 'languages', { get: () => value }),
      [...languages],
    );
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page).toHaveTitle(title);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      `/manifest.${lang}.webmanifest`,
    );
    if (lang === 'en') {
      await page.getByRole('radio', { name: 'Русский' }).click();
      await expect(page).toHaveTitle('Корни');
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Добро пожаловать' })).toBeVisible();
    }
    await context.close();
  }
});
