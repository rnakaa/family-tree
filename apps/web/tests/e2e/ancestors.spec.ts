import { expect, type Page, test } from '@playwright/test';
import { openTree, secondStateFile } from './helpers';

/**
 * 祖父母・曽祖父母を足すと必ず図に出て、読み込み直しても、別の人が開いても出ていること。
 * 作った人だけを触り、終わったら消す。
 */
const created = new Map<string, string>();

// 何人も続けて足す長い流れなので、GPU のない遅い環境では標準の45秒に収まらない。
test.describe.configure({ timeout: 240_000 });

test.afterEach(async ({ page }) => {
  for (const id of created.values()) await page.request.delete(`/api/v1/persons/${id}`);
  created.clear();
});

/** 開き直した画面が出そろうまで待つ長さ。GPU のない環境では、描画が詰まって10秒を超えることがある。 */
const LOAD_MS = 40_000;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const icon = (page: Page, name: string) =>
  page.locator(`.react-flow__node [data-person-id="${created.get(name)}"]:not([data-ghost])`);

/** 開いている追加の窓に名前を入れて足し、図の見えるところに出るまで待つ。 */
async function add(page: Page, given: string): Promise<void> {
  await page.getByLabel('名', { exact: true }).fill(given);
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && response.url().endsWith('/api/v1/persons'),
  );
  await button(page, '追加').click();
  created.set(given, ((await (await saved).json()) as { id: string }).id);
  await expect(page.getByLabel('名', { exact: true })).toHaveCount(0);
  await expect(icon(page, given)).toBeInViewport();
}

/** その人の「家族」から親を足す。 */
async function addParent(page: Page, child: string, parent: string): Promise<void> {
  const family = page.getByRole('tab', { name: '家族' });
  if (!(await page.getByRole('heading', { name: child, exact: true }).isVisible())) {
    await family.click();
    await page.getByRole('tabpanel', { name: '家族' }).getByRole('button', { name: child }).click();
    await expect(page.getByRole('heading', { name: child, exact: true })).toBeVisible();
  }
  await family.click();
  await button(page, '親を追加').click();
  await add(page, parent);
}

test('両家の祖父と曽祖父を足すと図に出て、読み込み直しても、別の人が開いても出ている', async ({
  page,
  browser,
}) => {
  await openTree(page);
  await button(page, '人を追加').click();
  await add(page, '先祖本人');
  await addParent(page, '先祖本人', '先祖父');
  await addParent(page, '先祖本人', '先祖母');
  await addParent(page, '先祖父', '父方の祖父');
  await addParent(page, '父方の祖父', '父方の曽祖父');
  // 本人へ戻って、母の側も上へたどる。
  for (const name of ['先祖父', '先祖本人']) {
    await page.getByRole('tab', { name: '家族' }).click();
    await page.getByRole('tabpanel', { name: '家族' }).getByRole('button', { name }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await addParent(page, '先祖母', '母方の祖父');
  await addParent(page, '母方の祖父', '母方の曽祖父');

  const everyoneShown = async (view: Page) => {
    await view.goto(`/?person=${created.get('先祖本人')}`);
    await expect(icon(view, '先祖本人')).toBeInViewport({ timeout: LOAD_MS });
    // 曽祖父までが1つの画面に入るところまで、引いて見る（開いた直後の寄る動きが済むまで、押し直す）。
    await expect(async () => {
      await view.keyboard.press('-');
      await view.waitForTimeout(400);
      for (const name of created.keys()) {
        await expect(icon(view, name), `${name}が図に出ていない`).toBeInViewport({ timeout: 200 });
      }
    }).toPass({ timeout: 40_000 });
    await expect(view.getByRole('button', { name: '両親を表示' })).toHaveCount(0);
  };
  await everyoneShown(page);
  // 1人目の画面の描画が続いていると、2人目の画面がなかなか出ない。
  await page.goto('about:blank');

  const context = await browser.newContext({ storageState: secondStateFile });
  const other = await context.newPage();
  await everyoneShown(other);
  await context.close();
});

test('親側は畳めて、開き直せる。畳んだ側に足した人も、必ず図に出る', async ({ page }) => {
  await openTree(page);
  await button(page, '人を追加').click();
  await add(page, '畳む本人');
  await addParent(page, '畳む本人', '畳む父');

  const own = icon(page, '畳む本人');
  await own.getByRole('button', { name: '両親の側を畳む' }).dispatchEvent('click');
  await expect(icon(page, '畳む父')).toHaveCount(0);
  await own.getByRole('button', { name: '両親を表示' }).dispatchEvent('click');
  await expect(icon(page, '畳む父')).toBeVisible();

  // 畳んだことは、この端末では覚えている。
  await own.getByRole('button', { name: '両親の側を畳む' }).dispatchEvent('click');
  await expect(icon(page, '畳む父')).toHaveCount(0);
  await page.goto(`/?person=${created.get('畳む本人')}`);
  await expect(own.getByRole('button', { name: '両親を表示' })).toBeVisible({ timeout: LOAD_MS });
  await expect(icon(page, '畳む父')).toHaveCount(0);

  await addParent(page, '畳む本人', '畳む母');
  await expect(icon(page, '畳む父')).toBeVisible();
});
