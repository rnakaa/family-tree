import { type Page, test as setup } from '@playwright/test';
import { account, secondAccount, secondStateFile, stateFile } from './helpers';

async function logIn(page: Page, email: string, password: string): Promise<boolean> {
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('パスワード').fill(password);
  await page.getByRole('button', { name: 'ログイン' }).click();
  const outcome = await Promise.race([
    page.waitForURL('/start').then(() => 'in' as const),
    page
      .getByRole('alert')
      .waitFor()
      .then(() => 'refused' as const),
  ]);
  return outcome === 'in';
}

/** ログインのあとの選ぶ画面で「家系図」を選ぶ（次からは、開くと家系図になる）。 */
async function chooseFamily(page: Page): Promise<void> {
  await page.reload();
  await page.locator('[data-tour="start-family"]').click();
  await page.waitForURL('/');
  await page.locator('.react-flow__node').first().waitFor({ state: 'visible' });
}

/**
 * 案内ツアー（#18・#19）は見たことにしておく。案内が画面に重なると、ほかのテストが押せない。
 * 版（version）は大きくしておき、ツアーの中身を新しくしても出ないようにする。
 * 案内そのものは onboarding.spec.ts で、新しく作った人で確かめる。
 */
async function skipTours(page: Page): Promise<void> {
  for (const tour of ['welcome', 'plaza', 'first-theme']) {
    await page.request.put(`/api/v1/me/onboarding/${tour}`, {
      data: { version: 1000, status: 'completed' },
    });
  }
  // 今日のスタンプカード（#23）も押しておく。ひろばに入るたびに画面をふさがないように。
  await page.request.post('/api/v1/plaza/daily/claim');
}

/**
 * ログインは1回だけ行い、セッションを使い回す。
 * 試行回数の制限（要件 5章）を本物のまま残しておくため。
 */
setup('ログインしてセッションを保存する', async ({ page, browser }) => {
  // 2人ぶんのログインと、選ぶ画面・家系図の描画がある（GPU のない CI では、1画面に数秒かかる）。
  setup.setTimeout(150_000);
  if (!(await logIn(page, account.email, account.password))) {
    throw new Error(`${account.email} でログインできません`);
  }
  await skipTours(page);
  await chooseFamily(page);
  await page.context().storageState({ path: stateFile });

  // 2人目（ひろば用）。まだいなければ、1人目が招待して作る。
  const context = await browser.newContext();
  const second = await context.newPage();
  if (!(await logIn(second, secondAccount.email, secondAccount.password))) {
    const invited = await page.request.post('/api/v1/invitations', {
      data: { email: secondAccount.email, role: 'viewer', locale: 'ja', sendEmail: false },
    });
    const { url } = (await invited.json()) as { url: string };
    const token = url.split('/invite/')[1]!;
    await second.request.post('/api/v1/invitations/accept', {
      data: { token, ...secondAccount },
    });
    if (!(await logIn(second, secondAccount.email, secondAccount.password))) {
      throw new Error('2人目のアカウントを作れませんでした');
    }
  }
  await skipTours(second);
  await chooseFamily(second);
  await context.storageState({ path: secondStateFile });
  await context.close();
});
