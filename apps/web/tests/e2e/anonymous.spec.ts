import { expect, test } from '@playwright/test';
import { account } from './helpers';

/** ログイン前の画面（セッションなしで確かめる）。 */
test.use({ storageState: { cookies: [], origins: [] } });

test('ログインしていないと家系図は見えない', async ({ page }) => {
  await page.goto('/');
  await page.waitForURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'おかえりなさい' })).toBeVisible();
});

test('間違ったパスワードでは入れない', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(account.email);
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
