import { expect, type Locator, type Page, test } from '@playwright/test';
import { openTree } from './helpers';

/**
 * 図の上の編集モード。夫・前の妻・今の妻・それぞれの子・今の妻の連れ子という、
 * 架空の家族をテストごとに作り、終わったら消す。
 */
test.describe.configure({ timeout: 150_000 });

interface Family {
  ids: Record<string, string>;
  /** 組のID。 */
  first: string;
  now: string;
}
let family: Family;
const FAMILY = '編集試験';

async function post(page: Page, path: string, data: unknown) {
  const response = await page.request.post(`/api/v1${path}`, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

test.beforeEach(async ({ page }) => {
  const ids: Record<string, string> = {};
  family = { ids, first: '', now: '' };
  const add = async (given: string, anchor?: object) => {
    ids[given] = (await post(page, '/persons', { family: FAMILY, given, anchor })).id;
  };
  await add('夫');
  await add('前妻', { kind: 'spouse', personId: ids.夫 });
  await add('今妻', { kind: 'spouse', personId: ids.夫 });
  const { spouses } = (await (await page.request.get(`/api/v1/persons/${ids.夫}`)).json()) as {
    spouses: { unionId: string; personId: string }[];
  };
  const unionOf = (id?: string) => spouses.find((spouse) => spouse.personId === id)!.unionId;
  family.first = unionOf(ids.前妻);
  family.now = unionOf(ids.今妻);
  await add('長子', { kind: 'child', personId: ids.夫, unionId: family.first });
  await add('次子', { kind: 'child', personId: ids.夫, unionId: family.now });
  await add('連子', { kind: 'child', personId: ids.今妻, unionId: null, relation: 'biological' });
});
test.afterEach(async ({ page }) => {
  for (const id of Object.values(family.ids)) await page.request.delete(`/api/v1/persons/${id}`);
});

/** 編集モードを始めて、作った家族を画面に出す。 */
async function startEditing(page: Page, near = '夫') {
  await page.addInitScript(() => localStorage.setItem('family-tree.editHintSeen', '1'));
  await openTree(page);
  await page.goto(`/?person=${family.ids[near]}`);
  await expect(disc(page, near)).toBeVisible();
  await page.waitForTimeout(1500);
  // スマホの下から出るシートも、PC のパネルも、Esc で閉じる。
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '編集', exact: true }).click();
  await expect(page.getByRole('region', { name: '編集中' })).toBeVisible();
}

const disc = (page: Page, name: string) =>
  page.locator(`[data-person-id="${family.ids[name]}"]:not([data-ghost]) .tree-disc`);
const grip = (page: Page, child: string) =>
  page.getByRole('button', { name: `${FAMILY} ${child}さんと親をつなぐ線` });
const card = (page: Page) => page.getByTestId('edit-card');
const bar = (page: Page) => page.getByRole('region', { name: '編集中' });
const undo = (page: Page) => bar(page).getByRole('button', { name: '元に戻す' });

/** その子の親を、サーバーに聞く。 */
async function parents(page: Page, child: string) {
  const { parents: rows } = (await (
    await page.request.get(`/api/v1/persons/${family.ids[child]}`)
  ).json()) as { parents: { personId: string }[] };
  const names = Object.entries(family.ids);
  return rows.map((row) => names.find(([, id]) => id === row.personId)?.[0]).sort();
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
/** 夫婦の線の真ん中のあたり。 */
async function between(page: Page, a: string, b: string) {
  const [from, to] = [await centre(disc(page, a)), await centre(disc(page, b))];
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}
async function dragTo(page: Page, from: Locator, to: { x: number; y: number }) {
  const start = await centre(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y - 14, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 10 });
}

test.describe('マウスで引く', () => {
  test.beforeEach(({ isMobile }) => test.skip(!!isMobile, '指では引かない（押して選ぶ）'));

  test('子の線を別の夫婦へ引くと移り、離す前に言葉で分かり、元に戻せる', async ({ page }) => {
    await startEditing(page);
    await dragTo(page, grip(page, '長子'), await between(page, '夫', '今妻'));
    await expect(page.getByTestId('edit-saying')).toHaveText(
      `${FAMILY} 長子さんを、${FAMILY} 夫さんと${FAMILY} 今妻さんの子にします`,
    );
    // 自分は、つなげない先として暗くなる。
    await expect(page.locator(`[data-person-id="${family.ids.長子}"]`)).toHaveCSS(
      'opacity',
      '0.22',
    );
    await page.mouse.up();
    await expect(page.getByText('今妻さんの子にしました')).toBeVisible();
    expect(await parents(page, '長子')).toEqual(['今妻', '夫']);
    await expect(disc(page, '長子')).toBeInViewport();
    await undo(page).click();
    await expect(page.getByText('元に戻しました')).toBeVisible();
    expect(await parents(page, '長子')).toEqual(['前妻', '夫']);
    await expect(undo(page)).toBeDisabled();
  });

  test('何もない所で離したり、Esc を押したりすると、何も起きない', async ({ page }) => {
    await startEditing(page);
    const away = await centre(disc(page, '夫'));
    await dragTo(page, grip(page, '長子'), { x: away.x, y: away.y - 170 });
    await page.mouse.up();
    await dragTo(page, grip(page, '長子'), await between(page, '夫', '今妻'));
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('edit-saying')).toHaveCount(0);
    await page.mouse.up();
    // 引くのをやめただけで、編集は続いている。
    await expect(bar(page)).toBeVisible();
    await expect(undo(page)).toBeDisabled();
    expect(await parents(page, '長子')).toEqual(['前妻', '夫']);
  });

  test('相手が2人以上いる人に落とすと、どの相手との子かを聞く', async ({ page }) => {
    await startEditing(page);
    await dragTo(page, grip(page, '連子'), await centre(disc(page, '夫')));
    await page.mouse.up();
    await expect(card(page)).toContainText('もう1人の親はだれですか？');
    expect(await parents(page, '連子')).toEqual(['今妻']);
    await card(page).getByRole('button', { name: '前妻' }).click();
    await expect(page.getByText('前妻さんの子にしました')).toBeVisible();
    expect(await parents(page, '連子')).toEqual(['前妻', '夫']);
  });

  test('人のつまみを別の人へ引くと、何としてつなぐかを聞く', async ({ page }) => {
    await startEditing(page);
    // 端に寄せると図が送られるので、縮めて全員を画面の内側に入れる。
    await page.keyboard.press('-');
    await page.waitForTimeout(500);
    await disc(page, '前妻').hover();
    await dragTo(
      page,
      page.getByRole('button', { name: `ほかの人とつなぐ · ${FAMILY} 前妻` }),
      await centre(disc(page, '連子')),
    );
    await page.mouse.up();
    await expect(card(page)).toContainText('どうつなぎますか？');
    await card(page)
      .getByRole('button', { name: `連子さんは、${FAMILY} 前妻さんの子` })
      .click();
    // もう親がいるので、移すのか、足すのかも聞く。
    await expect(card(page)).toContainText('もう親がいます');
    await card(page)
      .getByRole('button', { name: `${FAMILY} 今妻さんと${FAMILY} 前妻さんの子にします` })
      .click();
    await expect(undo(page)).toBeEnabled();
    expect(await parents(page, '連子')).toEqual(['今妻', '前妻']);
    await undo(page).click();
    await expect(page.getByText('元に戻しました')).toBeVisible();
    expect(await parents(page, '連子')).toEqual(['今妻']);
  });

  test('ほかの人が先に動かした子は、断って、図を新しくする', async ({ page }) => {
    await startEditing(page);
    await dragTo(page, grip(page, '長子'), await between(page, '夫', '今妻'));
    // 引いているあいだに、ほかの画面から外す。
    const removed = await page.request.delete(
      `/api/v1/unions/${family.first}/children/${family.ids.長子}`,
    );
    expect(removed.ok()).toBe(true);
    await page.mouse.up();
    await expect(
      bar(page)
        .locator('..')
        .getByText(/先に|更新/),
    ).toBeVisible();
    await expect(grip(page, '長子')).toHaveCount(0);
    expect(await parents(page, '長子')).toEqual([]);
  });
});

test('押すだけでも、つなぎ替えて、外して、続けて戻せる', async ({ page }) => {
  await startEditing(page);
  await grip(page, '長子').click();
  await card(page).getByRole('button', { name: '別の親へつなぎ替える' }).click();
  await expect(card(page)).toContainText('つなぐ先を押してください');
  await disc(page, '今妻').click();
  await expect(page.getByText('今妻さんの子にしました')).toBeVisible();
  expect(await parents(page, '長子')).toEqual(['今妻', '夫']);

  await grip(page, '長子').click();
  await card(page).getByLabel('この親との関係').selectOption('step');
  await expect(page.getByText('「継子」にしました')).toBeVisible();
  await card(page).getByRole('button', { name: 'つながりを外す' }).click();
  await expect(page.getByRole('dialog')).toContainText('人そのものは消えません');
  await page.getByRole('dialog').getByRole('button', { name: 'つながりを外す' }).click();
  await expect(page.getByText('から外しました')).toBeVisible();
  expect(await parents(page, '長子')).toEqual([]);

  // 3手とも、新しいほうから戻せる。
  for (const expected of [
    ['今妻', '夫'],
    ['今妻', '夫'],
    ['前妻', '夫'],
  ]) {
    await undo(page).click();
    await expect(page.getByText('元に戻しました')).toBeVisible();
    await expect.poll(() => parents(page, '長子')).toEqual(expected);
  }
  await expect(undo(page)).toBeDisabled();
});

test('夫婦の線から、その2人の子を足せて、離婚を記録できる', async ({ page }) => {
  await startEditing(page);
  const line = page.getByRole('button', {
    name: `${FAMILY} 夫さんと${FAMILY} 前妻さんの線`,
  });
  await line.click();
  // 子がいる夫婦は、先に子の線をどうするかを決めてもらう。
  await expect(card(page).getByRole('button', { name: 'つながりを外す' })).toBeDisabled();
  await card(page).getByRole('button', { name: '離婚・死別や、日付を直す' }).click();
  await card(page).getByLabel('終わり方').selectOption('divorce');
  await card(page).getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('記録を直しました')).toBeVisible();
  await expect(page.locator(`[data-divorce="${family.first}"]`)).toHaveCount(1);
  await undo(page).click();
  await expect(page.locator(`[data-divorce="${family.first}"]`)).toHaveCount(0);

  await line.click();
  await card(page).getByRole('button', { name: 'この2人の子を足す' }).click();
  await expect(page.getByRole('radio', { name: '前妻' })).toBeChecked();
});

test('キーボードだけで、つなぎ替えられる', async ({ page }) => {
  await startEditing(page);
  await grip(page, '長子').focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeFocused();
  await card(page).getByRole('button', { name: '別の親へつなぎ替える' }).focus();
  await page.keyboard.press('Enter');
  await card(page).getByRole('searchbox').focus();
  await page.keyboard.type('今妻');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('今妻さんの子にしました')).toBeVisible();
  expect(await parents(page, '長子')).toEqual(['今妻', '夫']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('元に戻しました')).toBeVisible();
  expect(await parents(page, '長子')).toEqual(['前妻', '夫']);
});

test('ふだんは見るだけ。Esc で1つずつ戻って終わり、開き直しても見るだけから始まる', async ({
  page,
}) => {
  await startEditing(page);
  await disc(page, '夫').click();
  await expect(card(page)).toContainText('人物のページを開く');
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
  await disc(page, '夫').click();
  await card(page).getByRole('button', { name: '人物のページを開く' }).click();
  await expect(page.getByRole('tab', { name: '家族' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toHaveCount(0);
  await expect(grip(page, '長子')).toHaveCount(0);

  await page.getByRole('button', { name: '編集', exact: true }).click();
  await expect(bar(page)).toBeVisible();
  await page.reload();
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test('スマホ：つまみの上で指を滑らせても、図が動くだけでつながりは変わらない', async ({
  page,
  isMobile,
  browserName,
}) => {
  test.skip(!isMobile || browserName !== 'chromium', '指の操作だけ');
  await startEditing(page);
  const target = grip(page, '長子');
  const box = (await target.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43);
  const start = await centre(target);
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await send('touchStart', start.x, start.y);
  for (let i = 1; i <= 8; i++) await send('touchMove', start.x - i * 8, start.y - i * 6);
  await send('touchEnd', 0, 0);
  await expect.poll(async () => (await centre(target)).x).toBeLessThan(start.x - 30);
  await expect(undo(page)).toBeDisabled();
  expect(await parents(page, '長子')).toEqual(['前妻', '夫']);
});
