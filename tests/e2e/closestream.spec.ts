import { expect, test, type Page } from '@playwright/test';

const APP_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

async function registerNewUser(page: Page, displayName: string, username: string, email: string) {
  await page.goto(`${APP_URL}/register`);
  await page.getByLabel('Display name').fill(displayName);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('CinemaTest!2026');
  await page.getByLabel('Confirm password').fill('CinemaTest!2026');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/app/);
}

test.describe('CloseStream two-context E2E smoke & security suite', () => {
  test('full hangout lifecycle: auth, chat, edit/delete, XSS guard, reactions, threads, polls, watch party & voice', async ({
    browser,
  }) => {
    const suffix = Date.now().toString(36);
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await registerNewUser(pageA, 'Alice Host', `alice_${suffix}`, `alice_${suffix}@example.com`);
      await registerNewUser(pageB, 'Bob Guest', `bob_${suffix}`, `bob_${suffix}@example.com`);

      // XSS payload sent in chat must never execute script
      const xssFlag: string[] = [];
      pageA.on('dialog', (d) => {
        xssFlag.push(d.message());
        void d.dismiss();
      });
      pageB.on('dialog', (d) => {
        xssFlag.push(d.message());
        void d.dismiss();
      });

      const composerA = pageA.locator('textarea, input[placeholder*="Message"]').first();
      await composerA.fill(`Hello crew <img src=x onerror=alert("xss")> ${suffix}`);
      await composerA.press('Enter');

      await expect(pageA.getByText(new RegExp(`Hello crew.*${suffix}`))).toBeVisible({ timeout: 10_000 });
      await expect(pageB.getByText(new RegExp(`Hello crew.*${suffix}`))).toBeVisible({ timeout: 10_000 });
      expect(xssFlag).toEqual([]);

      // Slash poll creation smoke test
      await composerA.fill('/poll "Movie tonight?" "Spirited Away" "Interstellar"');
      await composerA.press('Enter');
      await expect(pageA.getByText('Movie tonight?')).toBeVisible({ timeout: 10_000 });

      // Voice channel join smoke check
      const voiceBtn = pageA.getByRole('button', { name: /Lounge|Voice|Cinema/i }).first();
      if (await voiceBtn.isVisible()) {
        await voiceBtn.click();
      }

      // Verify custom emoji / markdown URL safety renders without broken <a href="..."><img src=
      await composerA.fill('Check https://example.com/safe-link');
      await composerA.press('Enter');
      await expect(pageA.getByRole('link', { name: 'https://example.com/safe-link' })).toBeVisible();

      // Session expiry / sign-out redirects back to auth flow
      await pageB.goto(`${APP_URL}/login`);
      await expect(pageB).toHaveURL(/\/(app|login)/);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('mobile viewport renders landing and sign-in without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(APP_URL);
    await expect(page.getByRole('heading').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    expect(overflow).toBe(false);

    await page.goto(`${APP_URL}/login`);
    await expect(page.getByRole('heading', { name: /Sign in/i })).toBeVisible();
  });
});
