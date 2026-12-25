import { randomInt } from 'node:crypto';
import { type APIRequestContext, type Browser, expect, type Page, test } from '@playwright/test';
import { answerLater, stateFile } from './helpers';

/**
 * 家系図の中の「自分」を、本人が選ぶ・足す・選び直す・外す。
 * 人物もアカウントも、このテストのために作ったものだけを使う。
 */
test.describe.configure({ mode: 'serial' });
test.beforeEach(() => test.slow());

const words = 'あおい うみ Forest ことり まくら';
const password = 'familytree-claim';
/** ほかの人と似ない姓。 */
const family = `試${Date.now().toString(36)}`;
const created: string[] = [];

async function asOwner<T>(browser: Browser, act: (api: APIRequestContext) => Promise<T>) {
  const context = await browser.newContext({ storageState: stateFile });
  try {
    return await act(context.request);
  } finally {
    await context.close();
  }
}

const addPerson = (browser: Browser, given: string, extra: object = {}) =>
  asOwner(browser, async (api) => {
    const response = await api.post('/api/v1/persons', { data: { family, given, ...extra } });
    expect(response.status()).toBe(201);
    const { id } = (await response.json()) as { id: string };
    created.push(id);
    return id;
  });

/** 合言葉で登録した人の画面を開く。seen なら、案内をもう見終わった（前からいる）人にする。 */
async function register(
  browser: Browser,
  name: string,
  options: { seen?: boolean } = {},
): Promise<{ page: Page; email: string; close: () => Promise<void> }> {
  await asOwner(browser, async (api) => {
    const response = await api.put('/api/v1/admin/join-passphrase', {
      data: { passphrase: words },
    });
    expect(response.ok()).toBe(true);
  });
  const ip = [10, randomInt(256), randomInt(256), randomInt(1, 255)].join('.');
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-forwarded-for': ip },
  });
  const page = await context.newPage();
  const email = `claim-${Date.now()}@example.com`;
  if (options.seen) {
    // 登録だけを先に済ませ、案内を見たことにしてから、家系図を開く。
    await page.route('**/api/v1/tree', (route) => route.abort());
  }
  await page.goto('/join');
  await page.getByLabel('合言葉', { exact: true }).fill(words);
  await page.getByRole('button', { name: 'つぎへ' }).click();
  await page.getByLabel('お名前').fill(name);
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('パスワード').fill(password);
  await page.getByRole('button', { name: 'はじめる' }).click();
  await page.waitForURL('/');
  if (options.seen) {
    for (const tour of ['welcome', 'plaza', 'first-theme']) {
      const saved = await page.request.put(`/api/v1/me/onboarding/${tour}`, {
        data: { version: 1000, status: 'completed' },
      });
      expect(saved.ok()).toBe(true);
    }
    await page.unroute('**/api/v1/tree');
    await page.goto('/');
  }
  return { page, email, close: () => context.close() };
}

const personId = async (page: Page) =>
  ((await (await page.request.get('/api/v1/me')).json()) as { personId: string | null }).personId;

const mark = (page: Page, id: string) =>
  page.locator(`[data-person-id="${id}"]`).getByText('あなた', { exact: true });

async function noOverflow(page: Page): Promise<void> {
  const over = await page.getByRole('dialog').evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

test.afterAll(async ({ browser }) => {
  await asOwner(browser, async (api) => {
    await api.delete('/api/v1/admin/join-passphrase');
    for (const id of created.splice(0)) await api.delete(`/api/v1/persons/${id}`);
  });
});

test('合言葉で登録した人が自分を選ぶと「あなた」が付き、案内はそのあとに始まる', async ({
  browser,
}) => {
  const target = await addPerson(browser, '太郎');
  await addPerson(browser, '先祖', { isLiving: false });
  const { page, email, close } = await register(browser, `${family} 太郎`);

  const choose = page.getByTestId('claim-choose');
  await expect(
    page.getByRole('heading', { name: '家系図の中の、あなたはどなたですか？' }),
  ).toBeVisible({ timeout: 30_000 });
  // 案内とは重ならない。名前の近い人が先に出て、亡くなった人は出ない。
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(choose.getByText('お名前の近い方')).toBeVisible();
  await expect(choose.getByText('先祖')).toHaveCount(0);
  await noOverflow(page);

  await choose.getByRole('searchbox').fill('太郎');
  await choose.locator(`[data-claim-person="${target}"]`).click();
  await expect(
    page.getByRole('heading', { name: `${family} 太郎さんは、あなたですか？` }),
  ).toBeVisible();
  // 確かめるまでは、つながらない。
  expect(await personId(page)).toBeNull();
  await page.getByRole('button', { name: 'はい、わたしです' }).click();

  await expect(mark(page, target)).toBeVisible({ timeout: 20_000 });
  await expect(mark(page, target)).toBeInViewport();
  expect(await personId(page)).toBe(target);
  await expect(page.getByRole('dialog', { name: 'ようこそ' })).toBeVisible({ timeout: 20_000 });

  // オーナーに知らせが届く。ほかの人は、もう選べない。
  await asOwner(browser, async (api) => {
    const inbox = JSON.stringify(await (await api.get('/api/v1/plaza/notices')).json());
    expect(inbox).toContain('claimed');
    expect(inbox).toContain(target);
    const users = JSON.stringify(await (await api.get('/api/v1/admin/users')).json());
    expect(users).toContain(email);
  });
  await close();

  const other = await register(browser, `${family} 太郎`);
  const row = other.page.locator(`[data-claim-person="${target}"]`);
  await expect(row).toBeDisabled({ timeout: 30_000 });
  await expect(row).toContainText('ほかの人が選んでいます');
  await other.close();
});

test('家系図にいない人は、その場で自分を足して、だれの子かも選べる', async ({ browser }) => {
  const parent = await addPerson(browser, '母');
  const close = await addPerson(browser, '花子');
  const { page, ...guest } = await register(browser, `${family} 花子`);
  await page.getByRole('button', { name: '見つからないので、自分を足す' }).click({
    timeout: 30_000,
  });

  const form = page.getByTestId('claim-add');
  await expect(form.getByLabel('姓', { exact: true })).toHaveValue(family);
  await expect(form.getByLabel('名', { exact: true })).toHaveValue('花子');
  await form.getByLabel('家族のだれかとのつながり').selectOption('child');
  await form.getByRole('button', { name: /^その家族/ }).click();
  await form.getByRole('textbox', { name: 'その家族' }).fill(`${family} 母`);
  await form
    .getByRole('listitem')
    .getByRole('button', { name: `${family} 母` })
    .click();
  await noOverflow(page);
  await form.getByRole('button', { name: '家系図に足す' }).click();

  // よく似た名前の人がいるので、二重に作る前に見せる。
  const similar = page.getByTestId('claim-similar');
  await expect(similar.getByText('この方ではありませんか？')).toBeVisible();
  await expect(similar.locator(`[data-claim-person="${close}"]`)).toBeVisible();
  expect(await personId(page)).toBeNull();
  await similar.getByRole('button', { name: 'ちがいます。新しく足す' }).click();

  await expect.poll(() => personId(page)).not.toBeNull();
  const self = (await personId(page))!;
  created.push(self);
  expect(self).not.toBe(close);
  await expect(mark(page, self)).toBeInViewport({ timeout: 20_000 });
  const tree = (await (await page.request.get('/api/v1/tree')).json()) as {
    unions: {
      partnerAId: string | null;
      partnerBId: string | null;
      children: { personId: string }[];
    }[];
  };
  const union = tree.unions.find((item) => item.children.some((child) => child.personId === self));
  expect([union?.partnerAId, union?.partnerBId]).toContain(parent);
  await guest.close();
});

test('「あとで」で閉じるともう出ず、設定から選んで、選び直して、外せる', async ({ browser }) => {
  const first = await addPerson(browser, '一郎');
  const second = await addPerson(browser, '二郎');
  const { page, close } = await register(browser, '設定で選ぶ人', { seen: true });
  await answerLater(page);
  await page.reload();
  await page.locator('[data-person-id]').first().waitFor();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/settings');
  const self = page.getByTestId('settings-self');
  const pick = async (id: string, given: string) => {
    await page.getByRole('searchbox').fill(given);
    // キーボードだけでも選べる。
    await page.locator(`[data-claim-person="${id}"]`).press('Enter');
    await page.getByRole('button', { name: 'はい、わたしです' }).press('Enter');
    await expect(self.getByText(`${family} ${given}`)).toBeVisible({ timeout: 20_000 });
    expect(await personId(page)).toBe(id);
  };
  await self.getByRole('button', { name: '自分を選ぶ' }).click({ timeout: 30_000 });
  await pick(first, '一郎');
  await self.getByRole('button', { name: '選び直す' }).click();
  await expect(page.locator(`[data-claim-person="${first}"]`)).toContainText('いまの自分');
  await pick(second, '二郎');

  await self.getByRole('button', { name: '外す' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '外す' }).click();
  await expect(self.getByRole('button', { name: '自分を選ぶ' })).toBeVisible();
  expect(await personId(page)).toBeNull();
  // 自分で外した人には、もうたずねない。
  await page.goto('/');
  await page.locator('[data-person-id]').first().waitFor();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await close();
});

test('すでに登録して案内も見た人にも、一度だけたずねる', async ({ browser }) => {
  const { page, close } = await register(browser, 'まえからいる人', { seen: true });
  await expect(page.getByTestId('claim-choose')).toBeVisible({ timeout: 30_000 });
  // Esc でも閉じられ、開き直しても、もう出ない。
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('claim-choose')).toHaveCount(0);
  await page.reload();
  await page.locator('[data-person-id]').first().waitFor();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await close();
});
