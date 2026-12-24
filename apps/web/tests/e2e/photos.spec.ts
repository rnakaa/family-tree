import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { openTree } from './helpers';

const fixture = fileURLToPath(new URL('./fixtures/face.jpg', import.meta.url));

/** 写真まわりも、その場で作った人物だけを触る。 */
async function addTestPerson(page: Page, given: string): Promise<string> {
  await openTree(page);
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/persons') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '人を追加' }).click();
  await page.getByLabel('姓', { exact: true }).fill('テスト');
  await page.getByLabel('名', { exact: true }).fill(given);
  await page.getByRole('button', { name: '追加', exact: true }).click();
  const { id } = (await (await created).json()) as { id: string };
  await page.getByRole('tab', { name: '基本' }).waitFor();
  return id;
}

test('写真がないときは、質問ではなく写真の案内が出る', async ({ page }) => {
  const id = await addTestPerson(page, '写真なし');
  try {
    await page.getByRole('tab', { name: '写真' }).click();
    await expect(page.getByText('まだ写真がありません。')).toBeVisible();
    // 質問用の文言が紛れ込んでいないこと。
    await expect(page.getByText('最初の質問に答えてみませんか')).toBeHidden();
    await expect(page.getByRole('button', { name: '写真を追加' })).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('写真を上げると顔の位置を決められ、代表写真になる', async ({ page }) => {
  const id = await addTestPerson(page, '写真あり');
  try {
    await page.getByRole('tab', { name: '写真' }).click();
    await page.locator('input[type="file"]').setInputFiles(fixture);

    // 上げ終わると、そのまま顔の位置あわせが出る。
    const dialog = page.getByRole('dialog').filter({ hasText: '顔の位置を合わせる' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('大きさ').fill('40');
    await dialog.getByRole('button', { name: 'これでよい' }).click();

    // 一覧に載り、代表写真の印が付く。
    await expect(page.getByText('代表写真')).toBeVisible();
    await expect(page.locator('ul li img')).toHaveCount(1);
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('パネル上部の写真も差し替えられる', async ({ page }) => {
  const id = await addTestPerson(page, 'トップ画');
  try {
    // 上部の「写真を変える」からも同じ流れに入れる。
    await page.getByRole('button', { name: '写真を変える' }).click({ trial: true });
    await page.locator('input[type="file"]').setInputFiles(fixture);
    const dialog = page.getByRole('dialog').filter({ hasText: '顔の位置を合わせる' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'これでよい' }).click();

    // 上部が写真に置き換わる（頭文字の代わりに img が出る。背景のぼかしは飾りなので除く）。
    await expect(
      page.locator('[style*="view-transition-name"] img:not([aria-hidden="true"])'),
    ).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});
