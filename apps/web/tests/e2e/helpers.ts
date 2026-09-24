import type { Page } from '@playwright/test';

export const account = {
  email: process.env.E2E_EMAIL ?? 'owner@example.com',
  password: process.env.E2E_PASSWORD ?? 'familytree1',
};

export const stateFile = 'tests/e2e/.auth/state.json';

/** 保存したセッションで家系図を開く。 */
export async function openTree(page: Page): Promise<void> {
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
