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

/** アニメーションと書体の読み込みを待って、見た目の差分比較を安定させる。 */
export async function freeze(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}
