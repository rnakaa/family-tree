import { expect, test } from '@playwright/test';
import { freeze, openTree } from './helpers';

test.describe('家系図', () => {
  test.beforeEach(async ({ page }) => {
    await openTree(page);
  });

  test('人物のアイコンが並び、線が描かれている', async ({ page }) => {
    // 画面の外は描かない（要件 8章）ので、まずは見えている分だけを確かめる。
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
    expect(await page.locator('.react-flow__node').count()).toBeGreaterThan(1);
    // 自作の線はビューポート内のSVGに描く。
    expect(await page.locator('.react-flow__viewport svg path').count()).toBeGreaterThan(0);

    // 全体表示にすると、もっと多くのアイコンが出る。
    const before = await page.locator('.react-flow__node').count();
    await page.getByRole('button', { name: '全体', exact: true }).click();
    await page.waitForTimeout(700);
    expect(await page.locator('.react-flow__node').count()).toBeGreaterThan(before);
  });

  test('アイコンをタップすると詳細プロフィールが出る', async ({ page }) => {
    await page.locator('.react-flow__node').first().click();
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
    await page.getByRole('tab', { name: '家族' }).click();
    await expect(page.getByRole('tab', { name: '家族', selected: true })).toBeVisible();
  });

  test('名前でさがして、その人へ移動できる', async ({ page }) => {
    await page.getByRole('button', { name: 'さがす' }).click();
    const box = page.getByPlaceholder('名前でさがす');
    await box.fill('やまだ');
    // ページや操作の候補も並ぶので、人の候補だけを選ぶ。
    const first = page.locator('[role="dialog"] button[data-group="people"]').first();
    await first.waitFor({ state: 'visible' });
    await first.click();
    await expect(page.getByRole('tab', { name: '基本' })).toBeVisible();
  });

  test('全体表示ボタンで図全体が入る', async ({ page }) => {
    await page.getByRole('button', { name: '全体', exact: true }).click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
  });
});

test('人を選んでも、見えていない人まで描き直さない', async ({ page }) => {
  await openTree(page);
  // 全員を一度に描くと、人数の多い家系図では画面が固まる。
  await page.evaluate(() => {
    const canvas = document.querySelector('.react-flow__nodes')!;
    const most = { value: 0 };
    Object.assign(window, { mostNodes: most });
    new MutationObserver(() => {
      most.value = Math.max(most.value, canvas.childElementCount);
    }).observe(canvas, { childList: true });
  });
  await page.locator('.react-flow__node').first().click();
  await page.getByRole('tab', { name: '家族' }).click();
  await page.getByRole('tabpanel', { name: '家族' }).getByRole('button').first().click();
  await expect(page.getByRole('tab', { name: '基本' })).toHaveAttribute('data-state', 'active');
  await page.waitForTimeout(1500);
  const most = await page.evaluate(
    () => (window as unknown as { mostNodes: { value: number } }).mostNodes.value,
  );
  expect(most).toBeLessThan(100);
});

test.describe('見た目', () => {
  test.beforeEach(async ({ page }) => {
    await openTree(page);
    await freeze(page);
  });

  test('家系図の画面', async ({ page }) => {
    // 質問カードは内容が日によって変わるので隠す。
    await page.addStyleTag({ content: '[data-question-card] { visibility: hidden !important; }' });
    await page.getByRole('button', { name: '全体', exact: true }).click();
    await page.waitForTimeout(600);
    await expect(page).toHaveScreenshot('tree.png', { fullPage: false });
  });

  test('詳細パネル', async ({ page }) => {
    // 見えている顔ぶれや年齢で画像が変わらないよう、亡くなっている人を1人決めて、直接開く。
    const tree = (await (await page.request.get('/api/v1/tree')).json()) as {
      persons: { id: string; family: string; given: string; birthYear: number }[];
    };
    const kiyoshi = tree.persons.find(
      (person) => person.family === '山田' && person.given === '清' && person.birthYear === 1890,
    )!;
    await page.goto(`/?person=${kiyoshi.id}`);
    await freeze(page);
    await page.addStyleTag({ content: '[data-question-card] { visibility: hidden !important; }' });
    await page.getByRole('tab', { name: '基本' }).waitFor();
    await expect(page.getByRole('heading', { name: '山田 清' })).toBeVisible();
    // 続柄は、ログインしている人が家系図のだれかで変わるので、比べない。
    await page.getByText(/^あなたから見て/).evaluateAll((badges) => {
      for (const badge of badges) badge.remove();
    });
    // スマホの下から出るシートは動きながら出てくるので、パネルそのものを比べる。
    // 画面全体で比べると、止まる位置のわずかな差で落ちてしまう。
    await expect(page.getByRole('dialog')).toHaveScreenshot('person-panel.png');
  });
});

test.describe('設定', () => {
  test('文字サイズとテーマを変えられる', async ({ page }) => {
    await openTree(page);
    await page.getByRole('link', { name: '設定' }).click();
    await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();

    await page.getByRole('radio', { name: '大きい' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large');

    await page.getByRole('radio', { name: '暗い' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // 設定は再読み込みしても残る。
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
