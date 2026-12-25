import { expect, type Page, test } from '@playwright/test';
import { openTree } from './helpers';

/** 編集まわりは、その場で作った人物だけを触る（デモの家系図を汚さないため）。 */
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
  await page.getByRole('button', { name: 'プロフィールを編集' }).click();
  return id;
}

test('プロフィールの細かい項目まで保存できる', async ({ page }) => {
  const id = await addTestPerson(page, '項目');
  try {
    // 並べて入れる欄は、読点で区切ると札になる。書きかけの言葉も保存で拾われる。
    await page.getByLabel('旧姓', { exact: true }).fill('旧姓テスト');
    await page.getByLabel('別名・あだ名').fill('あだ名1、あだ名2');
    await page.getByLabel('血液型').selectOption('A');
    await page.getByLabel('身長（cm）').fill('170');
    await page.getByLabel('趣味').fill('釣り、将棋');
    await page.getByLabel('出身地の方言').fill('信州弁');
    await page.getByRole('button', { name: '保存' }).first().click();

    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
    await expect(page.getByText('将棋', { exact: true })).toBeVisible();
    await expect(page.getByText('信州弁')).toBeVisible();
    // 戻して開き直しても残っている。
    await page.getByRole('button', { name: 'プロフィールを編集' }).click();
    await expect(page.getByRole('button', { name: '旧姓テスト ×' })).toBeVisible();
    await expect(page.getByRole('button', { name: '釣り ×' })).toBeVisible();
    await expect(page.getByRole('button', { name: '将棋 ×' })).toBeVisible();
    await expect(page.getByLabel('血液型')).toHaveValue('A');
    await expect(page.getByLabel('身長（cm）')).toHaveValue('170');
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('できごとを足すと経歴書に並ぶ', async ({ page }) => {
  const id = await addTestPerson(page, '経歴');
  try {
    await page.getByRole('button', { name: '項目を足す' }).click();
    await page.getByLabel('内容').fill('銀婚式');
    const from = page.getByRole('group', { name: 'はじまり' });
    await from.getByLabel('年').fill('1990');
    await page.getByRole('button', { name: '保存' }).last().click();
    await expect(page.getByText('銀婚式')).toBeVisible();

    // 経歴書（経歴タブ）に出る。
    await page.getByRole('button', { name: 'やめる' }).click();
    await page.getByRole('tab', { name: '経歴' }).click();
    await expect(page.getByText('銀婚式')).toBeVisible();
    await expect(page.getByText('1990年')).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('連絡先を足せて、見せる範囲を選べる', async ({ page }) => {
  const id = await addTestPerson(page, '連絡先');
  try {
    await page.getByRole('button', { name: '連絡先を足す' }).click();
    await page.getByLabel('内容').fill('https://example.com/someone');
    await page.getByLabel('見せる範囲').selectOption('editors');
    await page.getByRole('button', { name: '保存' }).last().click();
    await expect(page.getByText('https://example.com/someone')).toBeVisible();
    await expect(page.getByText('編集者以上')).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('好きな質問に答えると、エピソードに出る', async ({ page }) => {
  const id = await addTestPerson(page, '質問');
  try {
    const question = page.getByRole('button', { name: /好きな食べ物は/ });
    await question.scrollIntoViewIfNeeded();
    await question.click();
    await page.getByLabel(/好きな食べ物は/).fill('信州そば');
    await page.getByRole('button', { name: '保存' }).last().click();
    // 既定では「まだの質問だけ」が並ぶので、答えたものは一覧から消える。
    await expect(page.getByRole('button', { name: /好きな食べ物は/ })).toBeHidden();
    await page.getByRole('button', { name: 'すべての質問を見る' }).click();
    await expect(page.getByText('回答済み').first()).toBeVisible();

    await page.getByRole('button', { name: 'やめる' }).click();
    await page.getByRole('tab', { name: 'エピソード' }).click();
    await expect(page.getByText('信州そば')).toBeVisible();
    await expect(page.getByText('好きな食べ物は？')).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});

test('出身地は名前だけでも登録できる', async ({ page }) => {
  const id = await addTestPerson(page, '出身地');
  try {
    await page.getByRole('button', { name: '地名や住所で探す' }).first().click();
    await page.getByPlaceholder('地名や住所で探す').fill('テスト村');
    await page.getByRole('button', { name: '名前だけで登録する' }).click();
    await expect(page.getByText('テスト村').first()).toBeVisible();
    // 座標が無いので、地図に出ないことを伝える案内が出る。
    await expect(page.getByText('地図に出すには')).toBeVisible();
    await page.getByRole('button', { name: '保存' }).first().click();

    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
    await expect(page.getByText('テスト村').first()).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/persons/${id}`);
  }
});
