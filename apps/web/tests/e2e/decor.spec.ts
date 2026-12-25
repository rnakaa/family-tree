import { expect, type Page, test } from '@playwright/test';
import { jstParts, seasonOf } from '../../../../packages/plaza/src/decor';
import { closeStampCard, PLAZA_OPEN_MS } from './helpers';

/**
 * 季節と誕生日の飾り（rnakaa/family-tree#10）。
 * 3Dの飾りそのものは画面写真で確かめ、ここでは、サーバーが決めた飾りが
 * 左上の札（data-season など）と誕生日の知らせに出ることを確かめる。
 */

async function openPlaza(page: Page, date?: string): Promise<void> {
  await page.goto(date ? `/plaza?date=${date}` : '/plaza');
  await expect(page.locator('[data-plaza-status="open"]')).toBeVisible({ timeout: PLAZA_OPEN_MS });
  // 日付を変えると、その日のスタンプカードが出ることがある。
  await closeStampCard(page);
}

// 日付を変えるたびに、ひろばを描き直す。GPU のない CI では1回に5〜7秒かかり、
// 日ごとのスタンプカードも合わせると、いつもの45秒には収まらないことがある。
test.beforeEach(() => test.slow());

test('開発用の日付の切り替えで、4つの季節とお正月を見比べられる', async ({ page }) => {
  await openPlaza(page, '2026-04-06');
  const decor = page.getByTestId('plaza-decor');
  const dateSwitch = page.getByTestId('plaza-date-switch');
  await expect(decor).toHaveAttribute('data-season', 'spring');
  await expect(dateSwitch).toContainText('2026-04-06');

  await dateSwitch.getByRole('link', { name: '夏' }).click();
  await expect(decor).toHaveAttribute('data-season', 'summer');
  await closeStampCard(page);
  // 夏の見本は夕方（ほたるが飛ぶ）。
  await expect(decor).toHaveAttribute('data-evening', 'true');

  await dateSwitch.getByRole('link', { name: '秋' }).click();
  await expect(decor).toHaveAttribute('data-season', 'autumn');
  await closeStampCard(page);

  await dateSwitch.getByRole('link', { name: '冬' }).click();
  await expect(decor).toHaveAttribute('data-season', 'winter');
  await expect(decor).toHaveAttribute('data-new-year', 'false');
  await closeStampCard(page);

  await dateSwitch.getByRole('link', { name: 'お正月' }).click();
  await expect(decor).toHaveAttribute('data-new-year', 'true');
  await expect(decor).toContainText('お正月');
  await closeStampCard(page);

  // 今日に戻すと、切り替えは消えて、今日（日本時間）の季節になる。
  await dateSwitch.getByRole('link', { name: '今日に戻す' }).click();
  await expect(dateSwitch).toBeHidden();
  await expect(decor).toHaveAttribute('data-season', seasonOf(jstParts(new Date()).month));
});

test('誕生日は生きている家族だけを祝い、亡くなった方には反応しない', async ({ page }) => {
  const suffix = Date.now().toString(36).slice(-4);
  const living = `ひかり${suffix}`;
  const passed = `しずか${suffix}`;
  const birthDate = { month: 6, day: 9, calendar: 'gregorian', qualifier: 'exact' };
  const created: string[] = [];
  try {
    for (const body of [
      { given: living, family: '誕生日', isLiving: true, birthDate: { ...birthDate, year: 1990 } },
      {
        given: passed,
        family: '誕生日',
        isLiving: false,
        birthDate: { ...birthDate, year: 1920 },
        deathDate: { year: 1999, month: 1, day: 1, calendar: 'gregorian', qualifier: 'exact' },
      },
    ]) {
      const response = await page.request.post('/api/v1/persons', { data: body });
      expect(response.status()).toBe(201);
      created.push(((await response.json()) as { id: string }).id);
    }

    await openPlaza(page, '2026-06-09');
    const birthday = page.getByTestId('plaza-birthday');
    await expect(birthday).toContainText(`${living}さん`);
    await expect(birthday).not.toContainText(passed);

    // 前の日には、誰の誕生日の知らせにも2人は出ない。
    await openPlaza(page, '2026-06-08');
    await expect(page.getByTestId('plaza-decor')).toHaveAttribute('data-season', 'summer');
    await expect(page.getByText(living)).toHaveCount(0);
  } finally {
    for (const id of created) await page.request.delete(`/api/v1/persons/${id}`);
  }
});
