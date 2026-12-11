import { expect, test, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { accessibilityViolations } from "./accessibility";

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
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Resend confirmation link" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Too many attempts");

  await page.goto(link("email", email));
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resend confirmation link" })).toHaveCount(0);
  await page.goto("/sign-in");
  await submitLogin(page, email, password);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");

  await page.goto(link("email", email));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page).toHaveURL(/\/sign-in\?result=confirmed$/);
  await page.goto("/verify-email");
  await expect(page).toHaveURL(/\/sign-in\?result=confirmed$/);
  await submitLogin(page, email, password);
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 15000 });
  await expect.poll(() => page.locator('img[src$="welcome-check.svg"]').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const session = (await page.context().cookies()).find((cookie) => cookie.name === "paysplit-session");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("paysplit-session");
  await page.getByRole("link", { name: "Continue onboarding" }).click();
  await expect(page.getByRole("heading", { name: "Onboarding", exact: true })).toBeVisible();
  await page.goto(link("email", email));
  await expect(page).toHaveURL(/\/dashboard$/);

  const otherContext = await browser.newContext({ baseURL });
  const recoveryContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await other.goto(link("email", email));
    await other.getByRole("button", { name: "Verify email" }).click();
    await expect(other.getByRole("main").getByRole("alert")).toContainText("already used");
    await expect(other.getByRole("link", { name: "Request a fresh confirmation link" })).toBeVisible();
    await other.goto("/sign-in");
    await submitLogin(other, email, password);
    await expect(other).toHaveURL(/\/dashboard$/);
    const recovery = await recoveryContext.newPage();
    await recovery.goto("/forgot-password");
    await recovery.getByLabel("Email", { exact: true }).fill(email);
    await recovery.getByRole("button", { name: "Send reset link" }).click();
    await expect(recovery.getByRole("main").getByRole("status").filter({ hasText: "reset link is on its way" })).toBeVisible();
    await recovery.goto(link("recovery", email));
    await recovery.getByLabel("Password", { exact: true }).fill(newPassword);
    await recovery.getByLabel("Confirm password", { exact: true }).fill(newPassword);
    await recovery.getByRole("button", { name: "Save new password" }).click();
    await expect(recovery).toHaveURL(/\/sign-in\?result=reset$/);
    await page.reload();
    await expect(page).toHaveURL(/\/sign-in$/);
    await other.reload();
    await expect(other).toHaveURL(/\/sign-in$/);
    await recovery.goto(link("recovery", email));
    await recovery.getByLabel("Password", { exact: true }).fill(newPassword);
    await recovery.getByLabel("Confirm password", { exact: true }).fill(newPassword);
    await recovery.getByRole("button", { name: "Save new password" }).click();
    await expect(recovery.getByRole("main").getByRole("alert")).toContainText("already used");
    await page.goto("/sign-in");
    await submitLogin(page, email, password);
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");
    await submitLogin(page, email, newPassword);
    await expect(page).toHaveURL(/\/dashboard$/);
    const profile = page.getByRole("button", { name: "Open profile" });
    await profile.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Account profile" })).toBeVisible();
    await page.getByRole("button", { name: "Log out" }).click();
    const signOut = page.getByRole("dialog", { name: "Sign out of PaySplit?" });
    await signOut.getByRole("button", { name: "Cancel" }).click();
    await expect(profile).toBeFocused();
    await profile.click();
    await page.getByRole("button", { name: "Log out" }).click();
    await signOut.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/sign-in$/);
  } finally {
    await Promise.all([otherContext.close(), recoveryContext.close()]);
  }
});

test("auth history replaces sign-in and rechecks Back and restored pages", async ({ page, request, browser, baseURL }) => {
  const email = `salary-${randomUUID()}@example.test`;
  expect((await request.post(`http://127.0.0.1:4911/fixture/verified-customer/${encodeURIComponent(email)}`)).ok()).toBe(true);
  const restoredContext = await browser.newContext({ baseURL });
  try {
    const restored = await restoredContext.newPage();
    await restored.goto("/forgot-password");
    await expect(restored.getByRole("heading", { name: "Forgot password?" })).toBeVisible();

    await page.goto("/sign-up");
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    const historyLength = await page.evaluate(() => history.length);
    await submitLogin(page, email, password);
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
    expect(await page.evaluate(() => history.length)).toBe(historyLength);

    const backRequest = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).pathname === "/sign-up");
    await page.goBack();
    await backRequest;
    await expect(page.getByRole("heading", { name: /Good (Morning|Afternoon|Evening)/ })).toBeVisible();

    for (const path of ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/verify-email", "/resend-confirmation"]) {
      const response = await page.request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(307);
      expect(response.headers().location, path).toBe("/dashboard");
      expect(response.headers()["cache-control"], path).toContain("no-store");
    }
    expect((await page.request.get("/admin/sign-in", { maxRedirects: 0 })).status()).toBe(200);

    const session = (await page.context().cookies()).find((cookie) => cookie.name === "paysplit-session");
    if (!session) throw new Error("Expected a local customer session");
    await restoredContext.addCookies([session]);
    const restoredRequest = restored.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).pathname === "/forgot-password");
    await restored.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await restoredRequest;
    await expect(restored).toHaveURL(/\/dashboard$/);

    await page.getByRole("button", { name: "Open profile" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await page.getByRole("dialog", { name: "Sign out of PaySplit?" }).getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    // The other context still has the revoked cookie. Fresh and restored guest screens must stay accessible.
    await restored.goto("/reset-password");
    await expect(restored.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    const revokedReload = restored.waitForNavigation({ url: "**/reset-password" });
    await restored.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await revokedReload;
    await expect(restored.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  } finally {
    await restoredContext.close();
  }
});

test("closes an unassigned account from Profile & Settings", async ({ page, request, baseURL }) => {
  const email = `salary-${randomUUID()}@example.test`;
  const fixture = `http://127.0.0.1:4911/fixture/verified-customer/${encodeURIComponent(email)}?session=yes`;
  const response = await request.post(fixture);
  expect(response.ok()).toBe(true);
  const { credential } = await response.json() as { credential: string };
  await page.context().addCookies([{ name: "paysplit-session", value: credential, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Open profile" }).click();
  await page.getByRole("link", { name: "View Profile", exact: true }).click();
  await page.getByRole("link", { name: "Close account", exact: true }).click();
  const closure = page.getByRole("dialog", { name: "Close your account" });
  await closure.getByLabel("Current password").fill(password);
  await closure.getByRole("button", { name: "Permanently close account" }).click();
  await expect(page).toHaveURL(/\/sign-in\?result=closed$/);
  await expect(page.getByText("Your PaySplit account was closed.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("the landing header shows the dashboard link only for a valid customer session", async ({ page, request, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  const header = page.getByRole("navigation", { name: "Account access" });
  await expect(header.getByRole("link")).toHaveText(["Login", "Get Started"]);

  const email = `salary-${randomUUID()}@example.test`;
  const account = await request.post(`http://127.0.0.1:4911/fixture/verified-customer/${encodeURIComponent(email)}?session=yes`);
  expect(account.ok()).toBe(true);
  const { credential } = await account.json() as { credential: string };
  await page.context().addCookies([{ name: "paysplit-session", value: credential, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
  const landing = await page.reload();
  expect(landing?.headers()["cache-control"]).toContain("no-store");
  await expect(header.getByRole("link")).toHaveText(["Continue to Dashboard"]);
  const dashboard = header.getByRole("link", { name: "Continue to Dashboard" });
  await expect(dashboard).toHaveCSS("background-color", "rgb(51, 167, 245)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await dashboard.click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
  await page.goBack();
  await expect(header.getByRole("link")).toHaveText(["Continue to Dashboard"]);
});

test("auth screens reflow at 320px and retain keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  const getStarted = page.getByRole("link", { name: "Get Started", exact: true });
  await expect(getStarted).toHaveCSS("background-color", "rgb(51, 167, 245)");
  await expect(getStarted).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(getStarted).toHaveCSS("text-shadow", "none");
  await expect(getStarted.locator("img")).toHaveCount(0);
  for (const path of ["/sign-up", "/sign-in", "/verify-email", "/forgot-password", "/reset-password"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow, path).toBe(false);
    expect(await accessibilityViolations(page), path).toEqual([]);
  }
  await page.goto("/sign-in");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Back to PaySplit home")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
});

test("shows live password requirements and toggles the password by touch at both iPhone sizes", async ({ browser, baseURL }) => {
  for (const viewport of [{ width: 375, height: 667 }, { width: 414, height: 896 }]) {
    const page = await browser.newPage({ baseURL, viewport, hasTouch: true });
    try {
      await page.goto("/sign-up");
      const input = page.getByLabel("Password", { exact: true });
      await expect(input).toHaveCSS("border-top-width", "0px");
      await expect(input).toHaveCSS("background-color", "rgb(241, 244, 247)");
      const checklist = page.getByRole("list", { name: "Password requirements" });
      await expect(checklist.locator('[data-status="pending"]')).toHaveCount(5);
      await input.fill("lower");
      await expect(input).toHaveCSS("box-shadow", "rgb(8, 110, 176) 0px 0px 0px 2px inset");
      await expect(checklist.locator('[data-status="met"]')).toHaveCount(1);
      await page.getByLabel("Confirm password", { exact: true }).focus();
      await expect(checklist.locator('[data-status="unmet"]')).toHaveCount(4);
      await input.fill(password);
      await expect(checklist.locator('[data-status="met"]')).toHaveCount(5);
      const show = page.getByRole("button", { name: "Show password", exact: true });
      await expect(show.locator("img")).toHaveAttribute("src", "/brand/eye-off.svg");
      await show.tap();
      await expect(input).toHaveAttribute("type", "text");
      await expect(input).toHaveValue(password);
      const hide = page.getByRole("button", { name: "Hide password", exact: true });
      await expect(hide.locator("img")).toHaveAttribute("src", "/brand/show-password.svg");
      await hide.tap();
      await expect(input).toHaveAttribute("type", "password");
      await expect(show.locator("img")).toHaveAttribute("src", "/brand/eye-off.svg");
    } finally {
      await page.context().close();
    }
  }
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

test("unknown URLs return the PaySplit 404 page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "404 — Page not found" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL(/\/$/);
});
