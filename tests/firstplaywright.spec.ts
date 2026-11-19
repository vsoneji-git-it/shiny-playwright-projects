import { test, expect } from '@playwright/test';

test('homepage has the correct title', async ({ page }) => {
  await page.goto('https://playwright.dev/');

  await expect(page).toHaveTitle(/Playwright/);
});

test('Login to hdfcbank', async ({ page }) => {
    await page.goto('https://netbanking.hdfcbank.com/netbanking/');

    await page.frameLocator('#login_page').getByRole('link', { name: 'CONTINUE TO NETBANKING' }).click();
    await page.frameLocator('#login_page').getByRole('textbox', { name: 'Customer ID' }).fill('123456789');
    await page.frameLocator('#login_page').getByRole('button', { name: 'Continue' }).click();
});