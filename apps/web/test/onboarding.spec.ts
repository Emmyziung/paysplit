import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";

test("saves and resumes onboarding across Didit, verifies server status and retains financial restrictions", async ({ page }) => {
  test.setTimeout(90_000);
  const email = `onboarding-${randomUUID()}@example.test`;
  const password = "PaySplit1!";
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/sign-up");
  await page.getByLabel("First name").fill("Sandbox");
  await page.getByLabel("Last name").fill("Customer");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/verify-email\?result=sent$/);
  const proof = createHash("sha256").update(`email:${email}`).digest("hex");
  await page.goto(`/auth/callback?type=email&token_hash=${proof}`);
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page).toHaveURL(/\/sign-in\?result=confirmed$/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Continue onboarding" }).click();
  await expect(page.getByRole("heading", { name: "Profile Basics" })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations).toEqual([]);

  await page.getByLabel("Country", { exact: true }).selectOption("US");
  await page.getByLabel("Mobile phone number").fill("+2348023456789");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Enter a valid phone number for the selected country.")).toBeVisible();
  await page.getByLabel("Mobile phone number").fill("2025550173");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start verification" })).toBeVisible();

  await page.route("https://verify.didit.me/session/**", (route) => route.fulfill({
    status: 200,
    body: "Hosted verification fixture",
  }));
  await page.getByRole("button", { name: "Start verification" }).click();
  await expect(page).toHaveURL(/^https:\/\/verify\.didit\.me\/session\//);
  const hosted = page.url();
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Resume verification" }).click();
  await expect(page).toHaveURL(hosted);

  await page.goto("/onboarding/return?status=Approved&session_id=untrusted");
  await expect(page).toHaveURL(/\/onboarding\?returned=1$/);
  await expect(page.getByRole("heading", { name: "Approved", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pending review", exact: true })).toBeVisible({ timeout: 12_000 });
  await expect(page.getByRole("heading", { name: "Approved", exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Identity verified" })).toBeVisible();
  await expect(page.getByText("Salary accounts and transfers are unavailable for your country.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
