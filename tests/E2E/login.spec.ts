import { test, expect } from "@playwright/test";

/**
 * Credentials come from the environment, never from this file.
 *
 * This test previously hard-coded a real production email and password, which
 * were committed and pushed to a public repository. Treat that password as
 * burned regardless of what happens to git history — the commit was readable
 * for days and may already be cloned or indexed.
 *
 * Set these in `.env.local` (already gitignored) or the CI secret store:
 *   E2E_BASE_URL   default http://localhost:3000
 *   E2E_EMAIL
 *   E2E_PASSWORD
 */
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;

test.describe("inicio de sesión", () => {
  // Skip rather than fail: a contributor without credentials should get a
  // clear "not configured" signal, not a red suite they cannot fix.
  test.skip(
    !EMAIL || !PASSWORD,
    "Set E2E_EMAIL and E2E_PASSWORD to run the login test."
  );

  test("un propietario puede entrar y ver su cartera", async ({ page }) => {
    await page.goto(`${BASE_URL}/login`);
    await expect(page.getByText("Correo")).toBeVisible();

    await page.getByTestId("email-input").fill(EMAIL!);
    await page.getByTestId("password-input").fill(PASSWORD!);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();

    // The heading follows the account's vertical (lib/verticals.ts): a
    // landlord reads "Tus inquilinos", a dealership "Tus clientes". Assert the
    // possessive stem so the test does not break when the vertical changes.
    await expect(page.getByRole("heading").first()).toContainText(/^Tus /);
  });
});
