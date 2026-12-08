import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";

const password = "PaySplit1!";
const newPassword = "NewPass2!";

function link(type: "email" | "recovery", email: string) {
  const hash = createHash("sha256").update(`${type}:${email}`).digest("hex");
  return `/auth/callback?type=${type}&token_hash=${hash}`;
}

async function submitLogin(page: Page, email: string, secret: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("registers, confirms, protects both sessions, and requires fresh login after recovery", async ({ page, browser, baseURL }) => {
  const email = `browser-${randomUUID()}@example.test`;
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.goto("/sign-up");
  await page.getByLabel("First name").fill("Sandbox");
  await page.getByLabel("Last name").fill("Customer");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/verify-email\?result=sent$/);

  await page.goto(link("email", email));
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.goto("/sign-in");
  await submitLogin(page, email, password);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");

  await page.goto(link("email", email));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page).toHaveURL(/\/sign-in\?result=confirmed$/);
  await submitLogin(page, email, password);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect.poll(() => page.locator('img[src$="welcome-check.svg"]').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const session = (await page.context().cookies()).find((cookie) => cookie.name === "paysplit-session");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("paysplit-session");
  await page.getByRole("link", { name: "Continue onboarding" }).click();
  await expect(page.getByRole("heading", { name: "Onboarding", exact: true })).toBeVisible();
  await page.goto(link("email", email));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("already used");

  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await other.goto("/sign-in");
    await submitLogin(other, email, password);
    await expect(other).toHaveURL(/\/dashboard$/);
    await page.goto("/forgot-password");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("reset link is on its way");
    await page.goto(link("recovery", email));
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page).toHaveURL(/\/sign-in\?result=reset$/);
    await other.reload();
    await expect(other).toHaveURL(/\/sign-in$/);
    await page.goto(link("recovery", email));
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("already used");
    await page.goto("/sign-in");
    await submitLogin(page, email, password);
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");
    await submitLogin(page, email, newPassword);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/sign-in$/);
  } finally {
    await otherContext.close();
  }
});

test("auth screens reflow at 320px and retain keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  for (const path of ["/sign-up", "/sign-in", "/verify-email", "/forgot-password", "/reset-password"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow, path).toBe(false);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations, path).toEqual([]);
  }
  await page.goto("/sign-in");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Back to PaySplit home")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
});

test("rejects an account command from a foreign browser origin", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.route("**/forgot-password", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    await route.continue({ headers: { ...request.headers(), origin: "https://foreign.example.test" } });
  });
  const rejected = page.waitForResponse((response) =>
    response.url().endsWith("/forgot-password") && response.request().method() === "POST");
  await page.getByLabel("Email", { exact: true }).fill(`origin-${randomUUID()}@example.test`);
  await page.getByRole("button", { name: "Send reset link" }).click();
  expect((await rejected).status()).toBeGreaterThanOrEqual(400);
  await expect(page.getByText("a reset link is on its way", { exact: false })).toHaveCount(0);
});
