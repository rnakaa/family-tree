import { type Browser, expect, type Page, test } from '@playwright/test';
import { closeStampCard, PLAZA_OPEN_MS, stateFile } from './helpers';

/**
 * 初めてログインした人への案内（rnakaa/family-tree#18）。
 * 招待から新しい人を作ってログインし、案内が始まること・進められること・もう出ないことを見る。
 */

/**
 * オーナーが招待し、その招待から新しい人を作ってログインする。
 * linked なら、家系図に人を足して、その人とつながったアカウントにする。
 */
async function newcomer(
  browser: Browser,
  options: { linked?: boolean } = {},
): Promise<{ page: Page; close: () => Promise<void> }> {
  const owner = await browser.newContext({ storageState: stateFile });
  const email = `newcomer-${Date.now()}@example.com`;
  const password = 'familytree-newcomer';
  let personId: string | undefined;
  if (options.linked) {
    const created = await owner.request.post('/api/v1/persons', {
      data: { given: '案内', family: '新井' },
    });
    personId = ((await created.json()) as { id: string }).id;
  }
  const invited = await owner.request.post('/api/v1/invitations', {
    data: { email, role: 'editor', locale: 'ja', sendEmail: false, personId },
  });
  const { url } = (await invited.json()) as { url: string };
  await owner.close();

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.request.post('/api/v1/invitations/accept', {
    data: { token: url.split('/invite/')[1], email, password, name: '新しい家族' },
  });
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('パスワード').fill(password);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await page.waitForURL((current) => !current.pathname.startsWith('/login'));
  return { page, close: () => context.close() };
}

function step(page: Page, title: string) {
  return page.getByRole('dialog', { name: title });
}

/** 2つの扉の手順で、「家系図」の扉を押して中へ入る。 */
async function openFamily(page: Page): Promise<void> {
  await expect(step(page, '扉は2つあります')).toBeVisible();
  await page.locator('[data-tour="start-family"]').click();
  await page.waitForURL('/');
}

/** 案内の出し入れ（やめる・あとで）は、PCで見れば十分。 */
function pcOnly(): void {
  test.skip(test.info().project.name !== 'pc', 'PCだけで見れば十分');
}

test.describe('はじめての案内', () => {
  test.beforeEach(() => {
    test.setTimeout(120_000);
  });

  test('初めてログインした人に案内が始まり、最後まで進めるともう出ない', async ({ browser }) => {
    // 選ぶ画面・家系図・年表・地球儀と、いちばん多くの画面をめぐるので、全体の持ち時間だけ長くする。
    test.setTimeout(180_000);
    const { page, close } = await newcomer(browser);

    await expect(step(page, 'ようこそ')).toBeVisible();
    await page.getByRole('button', { name: 'はじめる' }).click();
    await openFamily(page);

    // 家系図につながっていない人には、まず自分を探す手順を出す。
    await expect(step(page, 'まず自分を探しましょう')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();

    // 光っている人を押すと、その人のページが開いて先へ進む。
    await expect(step(page, '人を押してみましょう')).toBeVisible();
    await page.locator('[data-person-id][data-tour-target]').click();
    await expect(step(page, 'その人のページ')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();

    // 「年表へ行きましょう」は、年表へ移ると先へ進む。
    await expect(step(page, '「年表」へ行きましょう')).toBeVisible();
    await page.locator('[data-tour="nav-timeline"]:visible').click();
    await expect(step(page, '元号ごとの章に分かれています')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();

    await expect(step(page, '「地図」へ行きましょう')).toBeVisible();
    await page.locator('[data-tour="nav-map"]:visible').click();
    await expect(step(page, '地球儀で、一族の広がりを見られます')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();

    // ゲームへの移り方は、反対の側へ移るボタンを指して教える。
    await expect(step(page, '「ゲーム」へは、ここから')).toBeVisible();
    await expect(page.locator('[data-tour="nav-switch"]:visible')).toHaveCount(1);
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(step(page, '設定')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(step(page, '案内はここまでです')).toBeVisible();
    await page.getByRole('button', { name: 'おわる' }).click();

    // 端末が明るい設定でも、ここまでは灯りの夜で通し、最後にライトモードにするかを聞く。
    await expect(step(page, 'つづけて、アバターを作りませんか？')).toBeVisible();
    await page.getByRole('button', { name: 'また今度' }).click();
    await expect(step(page, 'ライトモードに切り替えますか？')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /^切り替える/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // もう一度開いても出ない。
    await page.goto('/');
    await page.locator('[data-person-id]').first().waitFor();
    await page.waitForTimeout(1500);
    await expect(step(page, 'ようこそ')).toHaveCount(0);
    await close();
  });

  test('家系図につながっている人は、「自分」を押すと自分のページが開き、そのまま先へ進む', async ({
    browser,
  }) => {
    pcOnly();
    const { page, close } = await newcomer(browser, { linked: true });
    await expect(step(page, 'ようこそ')).toBeVisible();
    await page.getByRole('button', { name: 'はじめる' }).click();
    await openFamily(page);
    await expect(step(page, 'あなたはここにいます')).toBeVisible();
    await page.locator('[data-tour-target]').click();
    // 自分のページが開いているので、「人を押してみましょう」は飛ばす。
    await expect(step(page, 'その人のページ')).toBeVisible();
    await expect(step(page, '人を押してみましょう')).toHaveCount(0);
    await close();
  });

  test('「案内をやめる」ともう出ず、設定からもう一度見られる', async ({ browser }) => {
    pcOnly();
    const { page, close } = await newcomer(browser);
    await expect(step(page, 'ようこそ')).toBeVisible();
    await page.getByRole('button', { name: /^案内をやめる/ }).click();
    await expect(step(page, 'ようこそ')).toHaveCount(0);
    // やめた人にはアバター作りをすすめず、最後の質問だけを出す。「このまま」を選ぶとダークモードが残る。
    await expect(step(page, 'ライトモードに切り替えますか？')).toBeVisible();
    await page.getByRole('button', { name: /^このまま灯りで/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // まだどちらも選んでいないので、選ぶ画面のまま。
    await expect(page.locator('[data-tour="start-family"]')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(step(page, 'ようこそ')).toHaveCount(0);

    await page.goto('/settings');
    await page.getByRole('button', { name: '案内をもう一度見る', exact: true }).click();
    await expect(step(page, 'ようこそ')).toBeVisible();
    await close();
  });

  test('初めてひろばに来た人には、「はじめまして」を閉じてから遊び方を案内する（#19）', async ({
    browser,
  }) => {
    const { page, close } = await newcomer(browser);
    // 家系図の案内は見たことにして、ひろばの案内だけを見る。
    for (const tour of ['welcome', 'first-theme'])
      await page.request.put(`/api/v1/me/onboarding/${tour}`, {
        data: { version: 1, status: 'completed' },
      });
    await page.goto('/plaza');
    // その日に初めて来たので、まずスタンプカードが出る（閉じるまで、ほかのカードも案内も出ない）。
    await expect(page.getByTestId('stamp-card')).toBeVisible({ timeout: 30_000 });
    await expect(step(page, 'ひろばへようこそ')).toHaveCount(0);
    await closeStampCard(page);

    // アバター作りへの誘いが先に出て、そのあいだ案内は重ならない。
    const prompt = page.locator('[data-tour-block]');
    await expect(prompt).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await prompt.getByRole('button', { name: 'あとで' }).click();

    await expect(step(page, 'ひろばへようこそ')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'はじめる' }).click();
    for (const title of [
      '歩いてみましょう',
      '身ぶりで気持ちを伝えましょう',
      'ひとことを出せます',
    ]) {
      await expect(step(page, title)).toBeVisible();
      await page.getByRole('button', { name: '次へ', exact: true }).click();
    }
    // 光っている「あそび場」を押すと、行き先が開いて先へ進む。
    await expect(step(page, 'ゲームの入口へ行きましょう')).toBeVisible();
    await page.locator('[data-tour="plaza-places"]').click();
    await expect(step(page, '行き先を選ぶと、歩いていきます')).toBeVisible();
    await expect(page.locator('[data-tour="plaza-places-list"]')).toBeVisible();
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    for (const title of ['プレゼントを贈れます', '着替えと顔づくり', 'いま、ひろばにいる家族']) {
      await expect(step(page, title)).toBeVisible();
      await page.getByRole('button', { name: '次へ', exact: true }).click();
    }
    await expect(step(page, 'さあ、遊びましょう')).toBeVisible();
    await page.getByRole('button', { name: 'おわる' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // もう一度来ても出ない。
    await page.reload();
    await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({
      timeout: PLAZA_OPEN_MS,
    });
    await page.waitForTimeout(2500);
    await expect(step(page, 'ひろばへようこそ')).toHaveCount(0);
    await close();
  });

  test('「あとで」なら、このタブでは出ず、次に開いたときに続きから出る', async ({ browser }) => {
    pcOnly();
    const { page, close } = await newcomer(browser);
    await expect(step(page, 'ようこそ')).toBeVisible();
    await page.getByRole('button', { name: 'はじめる' }).click();
    await openFamily(page);
    await expect(step(page, 'まず自分を探しましょう')).toBeVisible();
    await page.getByRole('button', { name: 'あとで' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.reload();
    await page.locator('[data-person-id]').first().waitFor();
    await page.waitForTimeout(1500);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // 新しいタブ（あとで、の印は、そのタブだけのもの）では続きから。
    const again = await page.context().newPage();
    await again.goto('/');
    await expect(step(again, 'まず自分を探しましょう')).toBeVisible();
    await close();
  });
});
