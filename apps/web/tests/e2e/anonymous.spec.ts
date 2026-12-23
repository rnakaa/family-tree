import { expect, test } from '@playwright/test';

/** ログイン前の画面（セッションなしで確かめる）。 */
test.use({ storageState: { cookies: [], origins: [] } });

test('ログインしていないと家系図は見えない', async ({ page }) => {
  await page.goto('/');
  await page.waitForURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'おかえりなさい' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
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
  await page.getByRole('button', { name: '演出を見る' }).click();
  await expect(root).toHaveAttribute('data-motion', 'full');
  await expect(page.getByLabel('メールアドレス')).toBeVisible();
  await page.reload();
  await expect(root).toHaveAttribute('data-motion', 'full');
});
