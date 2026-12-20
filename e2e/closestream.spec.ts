import { expect, test } from '@playwright/test';

test.describe('CloseStream Core Flow', () => {
  test('registers a new account, sends a chat message, and opens a Watch Party', async ({
    page,
  }) => {
    const suffix = Date.now().toString().slice(-5);

    await page.goto('/register');
    await page.fill('#reg-display', `Viewer ${suffix}`);
    await page.fill('#reg-user', `viewer_${suffix}`);
    await page.fill('#reg-email', `viewer_${suffix}@closestream.app`);
    await page.fill('#reg-pass', 'CinemaLounge!26');
    await page.fill('#reg-confirm', 'CinemaLounge!26');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page).toHaveURL(/\/app/, { timeout: 10_000 });

    // Dismiss onboarding tour if opened on first run
    const skipTour = page.getByRole('button', { name: 'Skip tour' });
    if (await skipTour.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await skipTour.click();
    }

    // Navigate into Weekend Crew -> #general
    await page.getByRole('button', { name: /Weekend Crew/i }).first().click();
    const composer = page.locator('textarea[placeholder*="Message #general"]');
    await expect(composer).toBeVisible();

    const msgText = `Popcorn ready for screening ${suffix}`;
    await composer.fill(msgText);
    await composer.press('Enter');
    await expect(page.getByText(msgText)).toBeVisible();

    // Join Voice Lounge and open Watch Party theater
    await page.getByRole('button', { name: /Voice Lounge/i }).first().click();
    const startWatchBtn = page.getByRole('button', { name: /Watch Party|Join "/i }).first();
    await expect(startWatchBtn).toBeVisible();
    await startWatchBtn.click();

    await expect(page.getByText(/Up Next Queue|Theater Mode/i).first()).toBeVisible();
  });
});
