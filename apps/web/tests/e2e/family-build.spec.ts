import { expect, type Page, test } from '@playwright/test';
import { openTree, secondStateFile } from './helpers';

/**
 * 新しい家族を一から作る流れ。作った人だけを触り、終わったら消す。
 */
const created: string[] = [];

// 何人も続けて足す長い流れなので、GPU のない遅い環境では標準の45秒に収まらない。
test.describe.configure({ timeout: 150_000 });

test.beforeEach(({ page }) => {
  page.on('response', async (response) => {
    if (response.request().method() !== 'POST' || !response.url().endsWith('/api/v1/persons'))
      return;
    if (response.ok()) created.push(((await response.json()) as { id: string }).id);
  });
});
test.afterEach(async ({ page }) => {
  for (const id of created.splice(0)) await page.request.delete(`/api/v1/persons/${id}`);
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function submitNew(page: Page, given: string): Promise<void> {
  await page.getByLabel('名', { exact: true }).fill(given);
  await button(page, '追加').click();
  await expect(page.getByLabel('名', { exact: true })).toHaveCount(0);
}

async function startFamily(page: Page, given: string): Promise<void> {
  await openTree(page);
  await button(page, '人を追加').click();
  await submitNew(page, given);
  await page.getByRole('tab', { name: '家族' }).click();
}

async function addRelative(page: Page, label: string, given: string): Promise<void> {
  await button(page, label).click();
  await submitNew(page, given);
}

const familyRow = (page: Page, name: string) =>
  page.getByRole('tabpanel', { name: '家族' }).getByRole('button', { name });

test('家族を続けて足せて、あとから足した配偶者は、たずねてから子の親にする', async ({ page }) => {
  await startFamily(page, '組立本人');
  await addRelative(page, '子を追加', '組立長子');
  // もとの人を開いたまま、足した人に印が付く。
  await expect(familyRow(page, '組立長子')).toContainText('追加しました');

  await button(page, '配偶者を追加').click();
  const ask = page.getByRole('group', { name: '組立長子の、もう1人の親ですか？' });
  // 答えるまでは、足せない。
  await page.getByLabel('名', { exact: true }).fill('組立相手');
  await button(page, '追加').click();
  await expect(ask.getByRole('alert')).toContainText('「はい」か「いいえ」');
  expect(created).toHaveLength(2);
  await ask.getByRole('radio', { name: 'はい' }).check();
  await submitNew(page, '組立相手');

  await familyRow(page, '組立長子').click();
  await page.getByRole('tab', { name: '家族' }).click();
  await expect(familyRow(page, '組立本人')).toBeVisible();
  await expect(familyRow(page, '組立相手')).toBeVisible();
});

test('連れ子のいる人に配偶者を足しても、「いいえ」なら連れ子の親にならない', async ({ page }) => {
  await startFamily(page, '連れ子の親');
  await addRelative(page, '子を追加', '連れ子');
  await button(page, '配偶者を追加').click();
  await page.getByRole('radio', { name: 'いいえ' }).check();
  await submitNew(page, 'あとの相手');

  // だれとの子かが分かるよう、分けて見せる。
  await expect(page.getByRole('region', { name: 'ほかの人との子' })).toContainText('連れ子');
  await expect(page.getByRole('region', { name: 'あとの相手さんとの子' })).not.toContainText(
    '連れ子',
  );
  await familyRow(page, 'あとの相手').first().click();
  await page.getByRole('tab', { name: '家族' }).click();
  await expect(familyRow(page, '連れ子の親')).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: '家族' })).not.toContainText(
    '連れ子の親さんとの子',
  );
});

test('相手が1人なら、初めから選んである', async ({ page }) => {
  await startFamily(page, '初婚本人');
  await addRelative(page, '配偶者を追加', '初婚相手');
  await button(page, '子を追加').click();
  const ask = page.getByRole('group', { name: 'もう1人の親はだれですか？' });
  await expect(ask.getByRole('radio', { name: '初婚相手' })).toBeChecked();
  await expect(ask).toContainText('連れ子など');
  // スマホの下から出る画面は、いちばん上の選択肢に焦点が行く。
  if (test.info().project.name === 'pc')
    await expect(page.getByLabel('名', { exact: true })).toBeFocused();
});

test('再婚した人の子は、相手を選んで足せる', async ({ page }) => {
  await startFamily(page, '再婚本人');
  await addRelative(page, '配偶者を追加', '前の相手');
  await addRelative(page, '配偶者を追加', '今の相手');
  await button(page, '子を追加').click();
  // 相手が2人いるときは、選ぶまで足せない。
  const ask = page.getByRole('group', { name: 'もう1人の親はだれですか？' });
  for (const name of ['前の相手', '今の相手', 'ほかの人・わからない'])
    await expect(ask.getByRole('radio', { name })).not.toBeChecked();
  await page.getByLabel('名', { exact: true }).fill('再婚の子');
  await button(page, '追加').click();
  await expect(ask.getByRole('alert')).toContainText('もう1人の親を選んでください');
  expect(created).toHaveLength(3);
  await ask.getByRole('radio', { name: '今の相手' }).check();
  await page.getByLabel('関係の種類').selectOption({ label: '養子' });
  await submitNew(page, '再婚の子');

  const withNow = page.getByRole('region', { name: '今の相手さんとの子' });
  await expect(withNow).toContainText('再婚の子');
  // 見出しの所から足すと、その相手がもう選んである。
  await page
    .getByRole('region', { name: '前の相手さんとの子' })
    .getByRole('button', { name: /子を追加/ })
    .click();
  await expect(ask.getByRole('radio', { name: '前の相手' })).toBeChecked();
  await submitNew(page, '前の子');
  await expect(page.getByRole('region', { name: '前の相手さんとの子' })).toContainText('前の子');

  await expect(familyRow(page, '再婚の子')).toContainText('養子');
  await familyRow(page, '再婚の子').click();
  await page.getByRole('tab', { name: '家族' }).click();
  await expect(familyRow(page, '今の相手')).toBeVisible();
  await expect(familyRow(page, '前の相手')).toHaveCount(0);
});

/** 相手が3人いて、子を足す窓がいちばん長くなる人。 */
async function threePartners(page: Page): Promise<string> {
  const add = async (given: string, anchor?: object) => {
    const response = await page.request.post('/api/v1/persons', { data: { given, anchor } });
    const { id } = (await response.json()) as { id: string };
    created.push(id);
    return id;
  };
  const personId = await add('窓の本人');
  for (const given of ['窓の一人目', '窓の二人目', '窓の三人目'])
    await add(given, { kind: 'spouse', personId, unionType: 'marriage' });
  return personId;
}

for (const size of [
  { width: 390, height: 760 },
  { width: 375, height: 667 },
]) {
  test(`窓の中身が長くても、押すボタンはいつも見えている（${size.width}×${size.height}）`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    // 画面の下からキーボードが出たときの高さを、まねできるようにしておく。
    await page.addInitScript(() => {
      const fake = Object.assign(new EventTarget(), { offsetTop: 0, scale: 1, height: 0 });
      Object.defineProperty(fake, 'height', {
        get: () => window.innerHeight - ((window as { keyboard?: number }).keyboard ?? 0),
      });
      Object.defineProperty(window, 'visualViewport', { value: fake });
    });
    const personId = await threePartners(page);
    await openTree(page);
    await page.goto(`/?person=${personId}`);
    await page.getByRole('tab', { name: '家族' }).click();
    await button(page, '子を追加').click();
    const dialog = page.getByRole('dialog', { name: '子を追加' });
    const add = button(page, '追加');
    const cancel = dialog.getByRole('button', { name: 'やめる' });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(cancel).toBeInViewport({ ratio: 1 });

    // 上の問いを見ないまま押しても、答えていないと分かる。
    const given = page.getByLabel('名', { exact: true });
    await given.fill('窓の子');
    await dialog.getByRole('button', { name: 'ふりがな・生年月日も書く' }).click();
    await dialog.getByLabel('ふりがな（名）').focus();
    await add.click();
    await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByText('もう1人の親はだれですか？')).toBeInViewport({ ratio: 1 });

    // キーボードが出ても、書いている欄もボタンも、残った画面の中にあり、重ならない。
    for (const label of ['ふりがな（名）', '名']) {
      const field = dialog.getByLabel(label, { exact: true });
      await field.focus();
      await page.evaluate(() => {
        (window as { keyboard?: number }).keyboard = 300;
        window.visualViewport?.dispatchEvent(new Event('resize'));
      });
      await expect(async () => {
        const at = (await field.boundingBox())!;
        const below = (await add.boundingBox())!;
        expect(at.y).toBeGreaterThanOrEqual(0);
        expect(at.y + at.height).toBeLessThanOrEqual(below.y);
        expect(below.y + below.height).toBeLessThanOrEqual(size.height - 300);
      }).toPass({ timeout: 5000 });
    }
    await page.evaluate(() => {
      (window as { keyboard?: number }).keyboard = 0;
      window.visualViewport?.dispatchEvent(new Event('resize'));
    });

    await dialog.getByRole('radio', { name: '登録済みの人から' }).check();
    await expect(button(page, 'この人とつなぐ')).toBeInViewport({ ratio: 1 });
    await expect(cancel).toBeInViewport({ ratio: 1 });
  });
}

test('名前がないと足せず、ない日付は知らせる。元号でも書ける', async ({ page }) => {
  await openTree(page);
  await button(page, '人を追加').click();
  await button(page, '追加').click();
  await expect(page.getByRole('alert')).toContainText('名前を入れてください');

  await page.getByLabel('名', { exact: true }).fill('元号');
  await button(page, 'ふりがな・生年月日も書く').click();
  const birth = page.getByRole('group', { name: '生年月日' });
  await birth.getByLabel('暦').selectOption('昭和');
  await birth.getByLabel('年').fill('15');
  await birth.getByLabel('月').fill('2');
  await birth.getByLabel('日', { exact: true }).fill('30');
  await expect(birth.getByRole('alert')).toContainText('カレンダーにありません');
  await button(page, '追加').click();
  expect(created).toHaveLength(0);

  // 年を打ち直しても、月と日は消えない。
  await birth.getByLabel('日', { exact: true }).fill('3');
  await birth.getByLabel('年').fill('');
  await birth.getByLabel('年').fill('16');
  await button(page, '追加').click();
  await expect(page.getByRole('tabpanel', { name: '基本' })).toContainText('1941年2月3日');
});

test('書きかけのまま閉じようとすると、たずねる', async ({ page }) => {
  await startFamily(page, '書きかけ');
  await button(page, 'プロフィールを編集').click();
  await page.getByLabel('メモ').fill('まだ途中のメモ');

  await button(page, '編集を終える').click();
  await button(page, '編集にもどる').click();
  await expect(page.getByLabel('メモ')).toHaveValue('まだ途中のメモ');

  await button(page, '閉じる').click();
  await button(page, '保存せずに閉じる').click();
  await expect(page.getByLabel('メモ')).toHaveCount(0);
});

test('外したつながりは、その場で元に戻せる', async ({ page }) => {
  await startFamily(page, 'つなぎ直し');
  await addRelative(page, '子を追加', 'つなぎ直しの子');
  await button(page, 'プロフィールを編集').click();
  await button(page, 'この子とのつながりを外す').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'つながりを外す', exact: true })
    .click();
  const notice = page.getByRole('status').filter({ hasText: 'つながりを外しました' });
  await expect(notice).toBeVisible();
  await expect(button(page, 'この子とのつながりを外す')).toHaveCount(0);
  await notice.getByRole('button', { name: '元に戻す' }).click();
  await expect(button(page, 'この子とのつながりを外す')).toBeVisible();
});

test('エピソードを書いて、直して、消せる', async ({ page }) => {
  await startFamily(page, 'エピソード');
  await page.getByRole('tab', { name: 'エピソード' }).click();
  const panel = page.getByRole('tabpanel', { name: 'エピソード' });
  await panel.getByLabel('思い出を書く').fill('海で泳いだ話');
  // ほかのタブを見てきても、書きかけは残っている。
  await page.getByRole('tab', { name: '基本' }).click();
  await page.getByRole('tab', { name: 'エピソード' }).click();
  await expect(panel.getByLabel('思い出を書く')).toHaveValue('海で泳いだ話');
  await button(page, '思い出を書く').click();

  const story = panel.getByRole('listitem').filter({ hasText: '海で泳いだ話' });
  await story.getByRole('button', { name: '書き直す' }).click();
  await panel.getByRole('listitem').getByRole('textbox').fill('川で泳いだ話');
  await panel.getByRole('listitem').getByRole('button', { name: '保存' }).click();
  await expect(panel.getByText('川で泳いだ話')).toBeVisible();

  await button(page, 'このエピソードを消す').click();
  await button(page, '削除').click();
  await expect(panel.getByText('川で泳いだ話')).toHaveCount(0);
});

async function removePerson(page: Page, name: string): Promise<void> {
  await button(page, 'プロフィールを編集').click();
  await button(page, 'この人を削除').click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'この人を削除' }).click();
  await expect(page.getByText(`${name}さんを削除しました`)).toBeVisible();
}

test('削除した人は、その場で元に戻せる', async ({ page }) => {
  const name = `戻す人${Date.now()}`;
  await startFamily(page, name);
  await removePerson(page, name);
  await button(page, '元に戻す').click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

test('削除した人は、あとからでも一覧から戻せる', async ({ page }) => {
  const name = `あとで戻す人${Date.now()}`;
  await startFamily(page, name);
  await removePerson(page, name);
  await page.reload();
  await page.locator('.react-flow__node').first().waitFor();
  await button(page, '人を追加').click();
  await page.getByRole('radio', { name: '削除した人を戻す' }).click();
  await page.getByRole('button', { name }).click();
  await button(page, '元に戻す').click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

test('質問は開いた直後には出ず、日を置いてから小さな札で出る', async ({ page }) => {
  await page.clock.install();
  await openTree(page);
  const card = page.locator('[data-question-card]');
  await page.clock.fastForward('02:00');
  await expect(card).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('family-tree.next-question', '1'));
  await page.reload();
  await page.locator('.react-flow__node').first().waitFor();
  await expect(card).toHaveCount(0);
  await page.clock.fastForward('01:05');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('aria-expanded', 'false');

  // 一度出たら、読み込み直しても続けては出ない。
  await page.reload();
  await page.locator('.react-flow__node').first().waitFor();
  await page.clock.fastForward('02:00');
  await expect(card).toHaveCount(0);
});

test.describe('閲覧者', () => {
  test.use({ storageState: secondStateFile });
  test('人は足せず、直せるのは自分だけ。履歴のエラーも出ない', async ({ page }) => {
    const me = (await (await page.request.get('/api/v1/me')).json()) as { role: string };
    expect(me.role).toBe('viewer');
    await openTree(page);
    await expect(button(page, '人を追加')).toHaveCount(0);
    await page.locator('.react-flow__node').first().click();
    await page.getByRole('tab', { name: '基本' }).waitFor();
    await expect(button(page, 'プロフィールを編集')).toHaveCount(0);
    await expect(page.getByText('うまくいきませんでした')).toHaveCount(0);
    await page.getByRole('tab', { name: '家族' }).click();
    await expect(button(page, '子を追加')).toHaveCount(0);
    // 思い出は、だれでも書ける。
    await page.getByRole('tab', { name: 'エピソード' }).click();
    await expect(page.getByLabel('思い出を書く')).toBeVisible();
  });
});

test('もうつながっている子をもう一度つなぐと、もうつながっていると答え、二重に足さない', async ({
  page,
}) => {
  await startFamily(page, '二重本人');
  await addRelative(page, '子を追加', '二重長子');
  await button(page, '子を追加').click();
  const dialog = page.getByRole('dialog', { name: '子を追加' });
  await dialog.getByRole('radio', { name: '登録済みの人から' }).click();
  await dialog.getByRole('textbox').fill('二重長子');
  await dialog.getByRole('button', { name: /二重長子/ }).click();
  await button(page, 'この人とつなぐ').click();
  await expect(dialog.getByRole('alert')).toContainText('もう親子としてつながっています');
  await button(page, 'やめる').click();
  await expect(familyRow(page, '二重長子')).toHaveCount(1);
});

test('離婚は、図の印を押すと、だれとだれがいつ離婚したかを言葉で出す', async ({ page }) => {
  await startFamily(page, '離婚本人');
  await addRelative(page, '配偶者を追加', '離婚相手');
  const detail = (await (await page.request.get(`/api/v1/persons/${created[0]}`)).json()) as {
    spouses: { unionId: string; version: number }[];
  };
  const { unionId, version } = detail.spouses[0]!;
  const year = { year: 1990, qualifier: 'exact', calendar: 'gregorian' };
  const saved = await page.request.patch(`/api/v1/unions/${unionId}`, {
    data: { version, endReason: 'divorce', endDate: year },
  });
  expect(saved.ok()).toBe(true);
  await page.goto(`/?person=${created[0]}`);
  await expect(page.getByRole('heading', { name: '離婚本人' })).toBeVisible();
  await button(page, '閉じる').click();
  await page.getByRole('button', { name: /離婚本人.*離婚（1990年）/ }).click();
  await expect(page.getByRole('dialog')).toContainText('離婚（1990年）');
});
