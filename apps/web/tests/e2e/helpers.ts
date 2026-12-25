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
