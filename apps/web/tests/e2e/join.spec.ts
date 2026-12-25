import { randomInt } from 'node:crypto';
import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { answerLater, stateFile } from './helpers';

/**
 * 家族の合言葉での登録（/join）。
 * 間違いは接続元ごとに数えるので、テストごとに違う家から来たことにする（本番では Caddy がこの値を決める）。
 */
test.describe.configure({ mode: 'serial' });

const words = 'みどりの おちゃ River ランプ こぶね';
const password = 'familytree-join';

async function visitor(browser: Browser): Promise<BrowserContext> {
  const ip = [10, randomInt(256), randomInt(256), randomInt(1, 255)].join('.');
  return browser.newContext({
    storageState: { cookies: [], origins: [] },
    // 扉の演出は anonymous.spec.ts で確かめる。ここでは動かさず、2人分の描画を軽くする。
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-forwarded-for': ip },
  });
}

async function setWords(page: Page, passphrase: string): Promise<void> {
  const response = await page.request.put('/api/v1/admin/join-passphrase', {
    data: { passphrase },
  });
  expect(response.ok()).toBe(true);
}

// 2人分の画面を、ソフトウェア描画で開く。
test.beforeEach(() => test.slow());

test.afterAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: stateFile });
  await context.request.delete('/api/v1/admin/join-passphrase');
  await context.close();
});

test('オーナーが設定で合言葉を決め、家族に送る文を受け取り、止められる', async ({ page }) => {
  await page.request.delete('/api/v1/admin/join-passphrase');
  await page.goto('/settings');
  const card = page.getByTestId('join-passphrase');
  await expect(card.getByText('いまは受け付けていません')).toBeVisible({ timeout: 30_000 });

  const save = card.getByRole('button', { name: 'この合言葉にする' });
  await card.getByLabel('合言葉', { exact: true }).fill('さくら');
  await expect(card.getByText('もう少し長くしてください')).toBeVisible();
  await expect(save).toBeDisabled();

  await card.getByRole('button', { name: '例を作る' }).click();
  const example = await card.getByLabel('合言葉', { exact: true }).inputValue();
  expect(example.split(' ')).toHaveLength(5);
  await save.click();
  await expect(card.getByText('受け付けています')).toBeVisible();
  await expect(card.getByText(`合言葉：${example}`)).toBeVisible();
  await expect(card.getByText(/\/join/)).toBeVisible();

  // 開き直すと、合言葉はもうどこにも出ない。
  // （設定の画面は、GPU のない端末では、読み込んでから中身が出るまで数秒かかる）
  await page.reload();
  await expect(card.getByText('受け付けています')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(example)).toHaveCount(0);

  await card.getByRole('button', { name: '受け付けを止める' }).click();
  await expect(card.getByText('いまは受け付けていません')).toBeVisible();
});

test('ログイン画面から合言葉で登録し、家系図が開く', async ({ page, browser }) => {
  await setWords(page, words);
  const context = await visitor(browser);
  const guest = await context.newPage();
  const email = `join-${Date.now()}@example.com`;

  await guest.goto('/login');
  await guest.getByTestId('join-entrance').click();
  await guest.waitForURL('/join');

  const field = guest.getByLabel('合言葉', { exact: true });
  await field.fill('みどりの おちゃ River ランプ おおぶね');
  await guest.getByRole('button', { name: 'つぎへ' }).click();
  await expect(guest.getByRole('alert')).toContainText('この合言葉では登録できません');
  await expect(guest.getByLabel('お名前')).toHaveCount(0);

  // 空白や全角の違いは、気にしなくてよい。
  await field.fill('みどりのおちゃ　ｒｉｖｅｒ ランプこぶね');
  await guest.getByRole('button', { name: 'つぎへ' }).click();
  await expect(guest.getByLabel('お名前')).toBeFocused();
  await guest.getByLabel('お名前').fill('あたらしい家族');
  await guest.getByLabel('メールアドレス').fill(email);
  await guest.getByLabel('パスワード').fill(password);
  await guest.getByRole('button', { name: 'はじめる' }).click();
  // 登録が済むと、そのまま家系図が開く。家系図の中の自分をたずねてから、はじめての案内が始まる。
  await guest.waitForURL('/');
  await expect(guest.locator('.react-flow__node').first()).toBeVisible({ timeout: 30_000 });

  const me = await (await guest.request.get('/api/v1/me')).json();
  expect(me).toMatchObject({ email, role: 'editor', personId: null });
  await answerLater(guest);
  // はじめから書ける。設定に、メンバーの管理は出ない。
  await expect(guest.getByRole('button', { name: '人を追加', exact: true })).toBeVisible();
  // 案内が続いているあいだは、どの画面を開いても案内の画面へ戻るので、先にやめる。
  const stopped = guest.waitForResponse((response) =>
    Boolean(
      response.url().includes('/me/onboarding/welcome') &&
        response.request().postData()?.includes('dismissed'),
    ),
  );
  await guest.getByRole('button', { name: /^案内をやめる/ }).click();
  expect((await stopped).ok()).toBe(true);
  await guest.goto('/settings');
  await expect(guest.getByText('編集者', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(guest.getByRole('button', { name: '招待リンクを作る' })).toHaveCount(0);
  await expect(guest.getByTestId('join-passphrase')).toHaveCount(0);
  expect((await guest.request.get('/api/v1/admin/users')).status()).toBe(403);

  // オーナーには知らせが届き、メンバーの一覧で権限や人物を変えられる。
  const inbox = await (await page.request.get('/api/v1/plaza/notices')).json();
  expect(JSON.stringify(inbox)).toContain(me.id);
  await page.goto('/settings');
  // 招待リンクの権限も、選ばなければ編集者。
  await expect(page.getByLabel('権限', { exact: true })).toHaveValue('editor');
  await page.getByLabel('あたらしい家族さんの権限').first().selectOption('viewer');
  await expect
    .poll(async () => (await (await guest.request.get('/api/v1/me')).json()).role)
    .toBe('viewer');
  await context.close();
});

test('続けて間違えると待ってもらい、正しい合言葉でもそのあいだは進めない', async ({
  page,
  browser,
}) => {
  await setWords(page, words);
  const context = await visitor(browser);
  for (let index = 0; index < 10; index++) {
    const response = await context.request.post('/api/v1/join/check', {
      data: { passphrase: `でたらめな ことば その ${index}` },
    });
    expect(response.status()).toBe(400);
  }
  const guest = await context.newPage();
  await guest.goto('/join');
  await guest.getByLabel('合言葉', { exact: true }).fill(words);
  await guest.getByRole('button', { name: 'つぎへ' }).click();
  await expect(guest.getByRole('alert')).toContainText('しばらく待って');
  await context.close();
});

test('途中で止めたら登録できず、自由登録も閉じたまま', async ({ page, browser }) => {
  await setWords(page, words);
  const context = await visitor(browser);
  const guest = await context.newPage();
  await guest.goto('/join');
  await guest.getByLabel('合言葉', { exact: true }).fill(words);
  await guest.getByRole('button', { name: 'つぎへ' }).click();
  await expect(guest.getByLabel('お名前')).toBeVisible();

  await page.request.delete('/api/v1/admin/join-passphrase');
  const email = `join-late-${Date.now()}@example.com`;
  await guest.getByLabel('お名前').fill('おそかった人');
  await guest.getByLabel('メールアドレス').fill(email);
  await guest.getByLabel('パスワード').fill(password);
  await guest.getByRole('button', { name: 'はじめる' }).click();
  await expect(guest.getByRole('alert')).toContainText('この合言葉では登録できません');
  await expect(guest).toHaveURL(/\/join$/);

  const free = await guest.request.post('/api/auth/sign-up/email', {
    data: { email, password, name: 'x' },
    headers: { origin: new URL(guest.url()).origin },
  });
  expect(free.status()).toBe(403);
  const users = await (await page.request.get('/api/v1/admin/users')).json();
  expect(JSON.stringify(users)).not.toContain(email);
  await context.close();
});
