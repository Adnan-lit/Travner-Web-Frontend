import { expect, test } from '@playwright/test';
import { mockApi, regularUser } from './mocks';

const accepted = (message: string) => ({
  status: 202,
  contentType: 'application/json',
  body: JSON.stringify({ success: true, message, data: null }),
});

test.describe('account recovery and email verification', () => {
  test('forgot password is linked from signin and never reveals whether the email exists', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    let body: unknown;
    await page.route('**/api/auth/forgot-password', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill(accepted('ok'));
    });

    await page.goto('/signin');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);

    await page.locator('#email').fill('  Someone@Example.com ');
    await page.getByRole('button', { name: 'Send reset link' }).click();

    await expect(page.locator('.success-message')).toContainText('If an account uses someone@example.com');
    expect(body).toEqual({ email: 'someone@example.com' });
  });

  test('reset password posts the token and returns to signin with a confirmation', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    let body: unknown;
    await page.route('**/api/auth/reset-password', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: null }),
      });
    });

    await page.goto('/reset-password?token=abc123');
    await page.locator('#password').fill('new-password');
    await page.locator('#confirm').fill('new-password');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page).toHaveURL(/\/signin\?reset=success/);
    await expect(page.getByText('Your password was updated')).toBeVisible();
    expect(body).toEqual({ token: 'abc123', newPassword: 'new-password' });
  });

  test('reset password explains an expired link', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.route('**/api/auth/reset-password', (route) =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, code: 'VALIDATION_FAILED', message: 'internal detail' }),
      }),
    );

    await page.goto('/reset-password?token=stale');
    await page.locator('#password').fill('new-password');
    await page.locator('#confirm').fill('new-password');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByRole('alert')).toContainText('invalid or has expired');
    await expect(page.getByRole('alert')).not.toContainText('internal detail');
  });

  test('reset password blocks mismatched passwords without calling the API', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    let called = false;
    await page.route('**/api/auth/reset-password', async (route) => {
      called = true;
      await route.abort();
    });

    await page.goto('/reset-password?token=abc123');
    await page.locator('#password').fill('new-password');
    await page.locator('#confirm').fill('different');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByText("Passwords don't match.")).toBeVisible();
    expect(called).toBe(false);
  });

  test('verify email consumes the token from the link', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    let body: unknown;
    await page.route('**/api/auth/verify-email', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: null }),
      });
    });

    await page.goto('/verify-email?token=verify-me');

    await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
    expect(body).toEqual({ token: 'verify-me' });
  });

  test('an unverified user sees a banner and can resend the email', async ({ page }) => {
    await mockApi(page, { authenticated: true, user: { ...regularUser, emailVerified: false } });
    let resent = false;
    await page.route('**/api/auth/resend-verification', async (route) => {
      resent = true;
      await route.fulfill(accepted('ok'));
    });

    await page.goto('/dashboard');
    const banner = page.locator('.verify-banner');
    await expect(banner).toContainText('Please verify your email address');
    await banner.getByRole('button', { name: 'Resend email' }).click();

    await expect(banner).toContainText('Check your inbox');
    expect(resent).toBe(true);
  });
});
