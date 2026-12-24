import { expect, type Page, test } from '@playwright/test';
import { openTree } from './helpers';

/**
 * 編集まわりは、その場で作った人物だけを触る。
 * デモの家系図を書き換えると、あとの見た目の比較が揺れてしまうため。
 */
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

async function removeTestPerson(page: Page, id: string): Promise<void> {
  await page.request.delete(`/api/v1/persons/${id}`);
}

test('プロフィールを編集すると履歴に残り、元に戻せる', async ({ page }) => {
  const id = await addTestPerson(page, '履歴');
  try {
    await page.getByRole('button', { name: 'プロフィールを編集' }).click();

    const written = `テストのメモ ${Date.now()}`;
    await page.getByLabel('メモ').fill(written);
    await page.getByRole('button', { name: '保存' }).click();

    // 編集が終わるとタブに戻り、書いた内容が出ている。
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
    await expect(page.getByText(written)).toBeVisible();

    // 履歴に「変更しました」が積まれ、変えた項目が分かる。
    const entry = page.locator('li').filter({ hasText: '変更しました' }).first();
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('メモ');

    // 元に戻すと、書いた内容が消える。
    await entry.getByRole('button', { name: '元に戻す' }).click();
    await expect(page.getByText(written)).toBeHidden();
    await expect(page.locator('li').filter({ hasText: '取り消し済み' }).first()).toBeVisible();
  } finally {
    await removeTestPerson(page, id);
  }
});

test('日付は年だけ・「頃」でも保存できる', async ({ page }) => {
  const id = await addTestPerson(page, '日付');
  try {
    await page.getByRole('button', { name: 'プロフィールを編集' }).click();
    const birth = page.getByRole('group', { name: '生年月日' });
    await birth.getByLabel('年').fill('1888');
    await birth.getByRole('radio', { name: '頃' }).click();
    await page.getByRole('button', { name: '保存' }).click();

    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
    // 上部の見出しにも生没年が出るので、基本タブの中で確かめる。
    await expect(page.getByRole('tabpanel', { name: '基本' }).getByText('1888年頃')).toBeVisible();
  } finally {
    await removeTestPerson(page, id);
  }
});

test('閲覧者でない限り、他人のプロフィールにも編集ボタンが出る', async ({ page }) => {
  await openTree(page);
  await page.locator('.react-flow__node').first().click();
  await expect(page.getByRole('button', { name: 'プロフィールを編集' })).toBeVisible();
});
