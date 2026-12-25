import { expect, type Page } from '@playwright/test';

export const account = {
  email: process.env.E2E_EMAIL ?? 'owner@example.com',
  password: process.env.E2E_PASSWORD ?? 'familytree1',
};

export const stateFile = 'tests/e2e/.auth/state.json';

/**
 * ひろばで「2人が互いに見える」を確かめるための2人目。
 * いなければ、1人目（オーナー）が招待して作る。
 */
export const secondAccount = {
  email: process.env.E2E_EMAIL_2 ?? 'e2e-plaza@example.com',
  password: process.env.E2E_PASSWORD_2 ?? 'familytree-plaza',
  name: 'ひろばの相手',
};

export const secondStateFile = 'tests/e2e/.auth/state-2.json';

/**
 * ひろばにつながるまで待つ長さ。3Dはソフトウェア描画（SwiftShader）で、2人目の画面は
 * 1人目の画面の描画と取り合いになり、つながったという知らせが届くまで20秒以上かかることがある。
 */
export const PLAZA_OPEN_MS = 60_000;

/** 保存したセッションで家系図を開く（前にゲームの側にいても、家系図から始める）。 */
export async function openTree(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('family-tree.side', 'family'));
  await page.goto('/');
  await page.locator('.react-flow__node').first().waitFor({ state: 'visible' });
}

/**
 * ページの切り替え（View Transitions）が終わるのを待つ。
 * 切り替えの最中はブラウザが画面を写し絵に差し替えているので、押しても中身に届かない。
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some((animation) =>
          (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
            '::view-transition',
          ),
        ),
  );
}

/** アニメーションと書体の読み込みを待って、見た目の差分比較を安定させる。 */
export async function freeze(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/**
 * 家系図とつながっていない人が初めて家系図を開くと、案内の前に
 * 「家系図の中の、あなたはどなたですか？」とたずねる。「あとで」で閉じる。
 */
export async function answerLater(page: Page): Promise<void> {
  const ask = page.getByTestId('claim-choose');
  await ask.getByRole('button', { name: 'あとで' }).click({ timeout: 30_000 });
  await expect(ask).toHaveCount(0);
}

/**
 * アカウントを、親のいる生きている人とつなぐ。すでにつながっていれば、そのまま使う。
 * 返した関数で、もとに戻す。
 */
export async function linkAccount(page: Page): Promise<() => Promise<void>> {
  const get = async (path: string) => (await page.request.get(`/api/v1${path}`)).json();
  if (((await get('/me')) as { personId: string | null }).personId) return async () => {};
  const tree = (await get('/tree')) as {
    persons: { id: string; isLiving: boolean; deathYear: number | null }[];
    unions: { children: { personId: string }[] }[];
  };
  const taken = new Set(((await get('/me/person/taken')) as { personIds: string[] }).personIds);
  const children = new Set(
    tree.unions.flatMap((union) => union.children.map((child) => child.personId)),
  );
  const someone = tree.persons.find(
    (person) =>
      person.isLiving && !person.deathYear && children.has(person.id) && !taken.has(person.id),
  );
  const linked = await page.request.put('/api/v1/me/person', { data: { personId: someone?.id } });
  expect(linked.ok()).toBe(true);
  return async () => {
    expect((await page.request.delete('/api/v1/me/person')).ok()).toBe(true);
  };
}

/**
 * 毎日のスタンプカード（#23）が出ていれば閉じる。出るかどうかが決まるまで待つ。
 * その日に初めてひろばに入ると出て、画面をふさぐ（?date= で日付を変えたときも出る）。
 */
export async function closeStampCard(page: Page): Promise<void> {
  const plaza = page.locator('[data-daily]');
  await expect(plaza).not.toHaveAttribute('data-daily', 'loading', { timeout: 30_000 });
  if ((await plaza.getAttribute('data-daily')) === 'shown') {
    await page.getByTestId('stamp-close').click();
    await expect(plaza).toHaveAttribute('data-daily', 'done');
  }
}
