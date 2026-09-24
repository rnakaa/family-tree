import { expect, test } from '@playwright/test';

/** アバター作り（rnakaa/family-tree#3）。 */
test('パーツを選んで保存すると、ひろばへ戻り、選んだ顔が残る', async ({ page }) => {
  test.slow();
  await page.goto('/plaza/avatar');
  await expect(page.getByRole('heading', { name: 'アバターをつくる' })).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'アバターをつくる' });
  await tabs.getByRole('button', { name: '目', exact: true }).click();
  const choice = page.getByRole('button', { name: '目 5', exact: true });
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');

  await tabs.getByRole('button', { name: '髪', exact: true }).click();
  const hair = page.getByRole('button', { name: '髪型 10', exact: true });
  await hair.click();
  await expect(hair).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('avatar-save').click();
  await page.waitForURL(/\/plaza$/);

  const saved = (await (await page.request.get('/api/v1/plaza/avatar')).json()) as {
    avatar: { parts: { eyes: number; hair: number } };
    saved: boolean;
  };
  expect(saved.saved).toBe(true);
  expect(saved.avatar.parts.eyes).toBe(4);
  expect(saved.avatar.parts.hair).toBe(9);
});

test('おまかせで見た目が変わり、元に戻せる', async ({ page }) => {
  await page.goto('/plaza/avatar');
  const reset = page.getByRole('button', { name: '元に戻す' });
  await expect(reset).toBeDisabled();
  await page.getByTestId('avatar-random').click();
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(reset).toBeDisabled();
});
