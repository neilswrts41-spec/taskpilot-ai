import { test, expect } from '@playwright/test';

test('sign-in screen renders and account-mode switch works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({
    content: '*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; scroll-behavior: auto !important; }',
  });

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();

  await page.getByRole('button', { name: 'Create an account' }).click({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await expect(page.getByLabel('Your name')).toBeVisible();

  await page.getByRole('button', { name: 'Sign in' }).click({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('API health endpoint is reachable from the browser test runner', async ({ request }) => {
  const response = await request.get('http://localhost:8787/api/health');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ ok: true });
});
