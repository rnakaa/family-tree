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
/** 詳細の「家族」の欄のボタン。 */
const inFamily = (page: Page, name: string) =>
  page.getByRole('tabpanel', { name: '家族' }).getByRole('button', { name });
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
    await inFamily(page, child).click();
    await expect(page.getByRole('heading', { name: child, exact: true })).toBeVisible();
  }
  await family.click();
  await button(page, '親を追加').click();
  await add(page, parent);
}

/**
 * その人を、新しいページで開き直す。GPU のない環境では、触ったあとのページは描画がたまっていて、
 * 同じページを読み込み直すと、何十秒も出そろわないことがある。
 */
async function reopen(page: Page, personId: string): Promise<Page> {
  const next = await page.context().newPage();
  await page.close();
  await next.goto(`/?person=${personId}`);
  return next;
}

/** その人の詳細を開いて、親を足す。 */
async function addParentOf(page: Page, parent: string): Promise<void> {
  await page.getByRole('tab', { name: '家族' }).click({ timeout: LOAD_MS });
  await button(page, '親を追加').click();
  await add(page, parent);
}

test('本家の両側に祖父や曽祖父を足すと図に出て、読み込み直しても、別の人が開いても出ている', async ({
  page,
  browser,
}) => {
  // 見本の始祖（孫から見て父方の祖父）と、その子に嫁いできた人（孫の母）の、上の世代を足す。
  // 起点の人の親と、結婚で入ってきた人の親は、前は「＋両親」を押すまで隠れていた。
  const tree = (await (await page.request.get('/api/v1/tree')).json()) as {
    rootPersonId: string;
    persons: { id: string }[];
    unions: {
      partnerAId: string | null;
      partnerBId: string | null;
      children: { personId: string }[];
    }[];
  };
  const root = tree.rootPersonId;
  // 前の回で足して消した親は、数えない（つながりの記録だけが残っている）。
  const alive = new Set(tree.persons.map((p) => p.id));
  const hasParent = new Set(
    tree.unions
      .filter((u) => [u.partnerAId, u.partnerBId].some((id) => id && alive.has(id)))
      .flatMap((u) => u.children.map((c) => c.personId)),
  );
  const ofRoot = new Set(
    tree.unions
      .filter((u) => [u.partnerAId, u.partnerBId].includes(root))
      .flatMap((u) => u.children.map((c) => c.personId)),
  );
  const inLaw = tree.unions
    .filter((u) => u.partnerAId && u.partnerBId && u.children.length > 0)
    .map((u) => [u.partnerAId!, u.partnerBId!])
    .filter((pair) => pair.some((id) => ofRoot.has(id)))
    .flat()
    .find((id) => !hasParent.has(id))!;

  await openTree(page);
  let current = await reopen(page, root);
  await addParentOf(current, '父方の曽祖父');
  current = await reopen(current, inLaw);
  await addParentOf(current, '母方の祖父');
  await addParent(current, '母方の祖父', '母方の曽祖父');

  const everyoneShown = async (first: Page) => {
    let view = first;
    for (const [name, id] of created) {
      view = await reopen(view, id);
      await expect(icon(view, name), `${name}が図に出ていない`).toBeInViewport({
        timeout: LOAD_MS,
      });
      await expect(view.locator(`[data-person-id="${id}"][data-ghost]`)).toHaveCount(0);
    }
    await view.close();
  };
  await everyoneShown(current);

  const context = await browser.newContext({ storageState: secondStateFile });
  await everyoneShown(await context.newPage());
  await context.close();
});

test('親側は畳めて、開き直せる。畳んだ側に足した人も、必ず図に出る', async ({ page }) => {
  await openTree(page);
  await button(page, '人を追加').click();
  await add(page, '畳む本人');
  await addParent(page, '畳む本人', '畳む父');

  // スマホでは詳細が図に重なるので、「家族」の欄から畳む。
  await inFamily(page, '両親の側を畳む').click();
  await expect(icon(page, '畳む父')).toHaveCount(0);
  await inFamily(page, '両親を表示').click();
  await expect(icon(page, '畳む父')).toBeVisible();

  // 畳んだことは、この端末では覚えている。
  await inFamily(page, '両親の側を畳む').click();
  await expect(icon(page, '畳む父')).toHaveCount(0);
  const again = await reopen(page, created.get('畳む本人')!);
  await again.getByRole('tab', { name: '家族' }).click({ timeout: LOAD_MS });
  await expect(inFamily(again, '両親を表示')).toBeVisible();
  await expect(icon(again, '畳む父')).toHaveCount(0);

  await addParent(again, '畳む本人', '畳む母');
  await expect(icon(again, '畳む父')).toBeVisible();
});
