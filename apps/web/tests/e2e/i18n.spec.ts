import { expect, type Page, test } from '@playwright/test';

/**
 * 言語のまざりの見張り（rnakaa/family-tree#16）。
 * 英語とロシア語の画面に日本語が出ていないか、日本語の画面に英語の既定の文言が残っていないかを見る。
 * 人名・地名・ユーザー名など、家族が入れたデータは言語に関係なく出るので、APIから集めて外す。
 */

const pages = [
  '/start',
  '/',
  '/timeline',
  '/map',
  '/people',
  '/settings',
  '/plaza',
  '/plaza/avatar',
  '/plaza/games',
  '/plaza/garden',
  '/plaza/achievements',
];

/** 画面の大きさで文言は変わらないので、PCだけで見る。 */
function onlyOnPc(): void {
  test.skip(test.info().project.name !== 'pc', 'PCだけで見れば十分');
}
const japanese = /[぀-ヿ一-鿿]/;

/**
 * 画面に出ている文（見えている文字と、読み上げ用のラベル）。
 * translate="no" の中（名前の頭文字など、家族のデータ）は数えない。
 */
async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const lines: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = node.textContent?.trim();
      if (!parent || !text) continue;
      if (parent.closest('[translate="no"],script,style')) continue;
      if (parent.getClientRects().length === 0) continue;
      lines.push(text);
    }
    for (const element of document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
      if (element.closest('[translate="no"]')) continue;
      for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = element.getAttribute(name);
        if (value) lines.push(value);
      }
    }
    return lines.join('\n');
  });
}

/** 家族が入れたデータ（翻訳しないもの）。 */
async function familyData(page: Page): Promise<string[]> {
  const get = async <T>(path: string): Promise<T | null> => {
    const response = await page.request.get(path);
    return response.ok() ? ((await response.json()) as T) : null;
  };
  const tree = await get<{ persons: Record<string, string | null>[] }>('/api/v1/tree');
  const timeline = await get<{ events: Record<string, string | null>[] }>('/api/v1/timeline');
  const places = await get<{ places: { name: string }[] }>('/api/v1/places/map');
  const users = await get<{ name: string }[]>('/api/v1/admin/users');
  const settings = await get<{ familyName?: string }>('/api/v1/settings');
  const data = [
    ...(tree?.persons ?? []).flatMap((person) => [
      person.family,
      person.given,
      person.calledBy,
      person.familyKana,
      person.givenKana,
    ]),
    ...(timeline?.events ?? []).flatMap((event) => [event.title, event.placeName, event.reason]),
    ...(places?.places ?? []).map((place) => place.name),
    ...(users ?? []).map((user) => user.name),
    // 家族が決めた一族の名前（既定のままなら、画面は各言語の名前を出すので外さない）。
    settings?.familyName !== 'わたしたちの家系図' ? settings?.familyName : null,
    // 言語の切り替えは、それぞれの言語で自分の名前を書く。
    '日本語',
  ];
  return (
    [...new Set(data.filter((value): value is string => !!value && japanese.test(value)))]
      // 長いものから外す（短い名前が長い名前の一部だと、長い方が残ってしまうため）。
      .sort((a, b) => b.length - a.length)
  );
}

test.describe('言語のまざり', () => {
  test.afterAll(async ({ request }) => {
    // 画面の言語に合わせて変わったアカウントの言語を戻す（ほかのテストのクイズの言語のため）。
    await request.patch('/api/v1/me', { data: { locale: 'ja' } });
  });

  for (const locale of ['en', 'ru'] as const) {
    test(`${locale} の画面に日本語が出ていない（家族のデータは除く）`, async ({ page }) => {
      onlyOnPc();
      test.setTimeout(180_000);
      await page.addInitScript((value) => localStorage.setItem('PARAGLIDE_LOCALE', value), locale);
      await page.goto('/');
      const data = await familyData(page);
      const leaks: string[] = [];
      for (const path of pages) {
        await page.goto(path);
        // ひろばは通信を開いたままにするので、通信が静まるのを待たず、描き終わるまで少し待つ。
        await page.waitForTimeout(2500);
        let text = await visibleText(page);
        for (const value of data) text = text.split(value).join('');
        for (const line of text.split('\n')) {
          if (japanese.test(line)) leaks.push(`${path}: ${line.trim().slice(0, 80)}`);
        }
      }
      expect([...new Set(leaks)]).toEqual([]);
    });
  }

  test('ログインの前の画面にも、ほかの言語が混ざっていない', async ({ browser }) => {
    onlyOnPc();
    for (const locale of ['en', 'ru'] as const) {
      // ログインしていない状態で開く。
      const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      const page = await context.newPage();
      await page.addInitScript((value) => localStorage.setItem('PARAGLIDE_LOCALE', value), locale);
      for (const path of ['/login', '/reset-password']) {
        await page.goto(path);
        await page.getByRole('button').first().waitFor();
        const text = (await visibleText(page)).split('日本語').join('');
        const leaks = text.split('\n').filter((line) => japanese.test(line));
        expect(leaks, `${locale} ${path}`).toEqual([]);
      }
      await context.close();
    }
  });

  test('日本語の画面に、地図の英語の既定の文言が残っていない', async ({ page }) => {
    onlyOnPc();
    await page.addInitScript(() => localStorage.setItem('PARAGLIDE_LOCALE', 'ja'));
    await page.goto('/map');
    await page.locator('.maplibregl-ctrl').first().waitFor({ timeout: 25_000 });
    const text = await visibleText(page);
    for (const english of ['Zoom in', 'Zoom out', 'Drag to rotate', 'Toggle attribution']) {
      expect(text).not.toContain(english);
    }
  });
});
