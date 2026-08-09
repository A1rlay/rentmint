import { test, expect } from '@playwright/test';

test('test', async ({ page }) => {
  await page.goto('https://rentmint.vercel.app/login');
  await expect(page.getByText("Correo")).toBeVisible();
  await page.getByTestId("email-input").click();
  await page.getByTestId("email-input").fill("REDACTED@example.invalid");
  await page.getByTestId("password-input").click();
  await page.getByTestId("password-input").fill("REDACTED_ROTATE_THIS");
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading')).toContainText('Tus Inquilinos');
});
