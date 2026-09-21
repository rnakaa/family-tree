import { test as setup } from '@playwright/test';
import { account, stateFile } from './helpers';

/**
 * ログインは1回だけ行い、セッションを使い回す。
 * 試行回数の制限（要件 5章）を本物のまま残しておくため。
 */
setup('ログインしてセッションを保存する', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(account.email);
  await page.getByLabel('パスワード').fill(account.password);
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.waitForURL('/');
  await page.locator('.react-flow__node').first().waitFor({ state: 'visible' });
  await page.context().storageState({ path: stateFile });
});
