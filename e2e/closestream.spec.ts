import { expect, test } from '@playwright/test';

test.describe('CloseStream Core Flow', () => {
  test('registers a new account, persists session on reload, sends a chat message, and opens a Watch Party', async ({
    page,
  }) => {
    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const email = `viewer_${suffix}@closestream.app`;
    const password = 'CinemaLounge!26';

    await page.goto('/register');
    await expect(page.locator('#reg-display')).toBeVisible({ timeout: 10_000 });
    await page.fill('#reg-display', `Viewer ${suffix}`);
    await page.fill('#reg-user', `viewer_${suffix}`);
    await page.fill('#reg-email', email);
    await page.fill('#reg-pass', password);
    await page.fill('#reg-confirm', password);
    await page.getByRole('button', { name: /Create account/i }).click();

    await expect(page).toHaveURL(/\/app/, { timeout: 15_000 });

    // Dismiss onboarding tour if opened on first run
    const skipTour = page.getByRole('button', { name: /Skip tour/i });
    if (await skipTour.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await skipTour.click();
    }

    // Reload to verify session persistence (httpOnly refresh cookie in real mode)
    await page.reload();
    await expect(page).toHaveURL(/\/app/, { timeout: 15_000 });

    // Ensure a server exists — create one if running against a fresh isolated backend
    const weekendCrew = page.getByRole('button', { name: /Weekend Crew/i }).first();
    if (await weekendCrew.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await weekendCrew.click();
    } else {
      const createServerBtn = page.getByRole('button', { name: /Create or join a server/i }).first();
      await expect(createServerBtn).toBeVisible({ timeout: 10_000 });
      await createServerBtn.click();
      await page.locator('#crew-name').fill(`E2E Lounge ${suffix}`);
      await page.getByRole('button', { name: /^Create Crew$/i }).last().click();
    }

    const composer = page.locator('textarea[placeholder*="Message #general"]').first();
    await expect(composer).toBeVisible({ timeout: 10_000 });

    const msgText = `Popcorn ready for screening ${suffix}`;
    await composer.fill(msgText);
    await composer.press('Enter');
    await expect(page.getByText(msgText)).toBeVisible({ timeout: 10_000 });

    // Open Watch Party theater via the channel header Watch button
    const watchHeaderBtn = page.getByRole('button', { name: /^Watch$/i }).first();
    if (await watchHeaderBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await watchHeaderBtn.click();
    } else {
      await page.getByRole('button', { name: /Voice Lounge/i }).first().click();
      const startWatchBtn = page
        .getByRole('button', { name: /start watch party|watch party|join "/i })
        .first();
      await expect(startWatchBtn).toBeVisible({ timeout: 10_000 });
      await startWatchBtn.click();
    }

    await expect(page.getByText(/Up Next|Theater|Watch party|Start a screening/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
