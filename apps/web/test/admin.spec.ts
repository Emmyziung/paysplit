import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { accessibilityViolations } from "./accessibility";

const fixture = "http://127.0.0.1:4911";

async function signIn(page: Page, canPayIn: boolean) {
  const email = `operator-${randomUUID()}@example.test`;
  const provisioned = await page.request.post(`${fixture}/fixture/admin/${email}?operator=${canPayIn ? "yes" : "no"}`);
  expect(provisioned.status()).toBe(204);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await page.getByLabel("Email address").fill(email);
  const password = page.getByLabel("Password", { exact: true });
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await password.fill("BrowserAdmin1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Authenticator code").fill("123456");
  const historyLength = await page.evaluate(() => history.length);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("heading", { name: "Admin overview" })).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  const cookie = (await page.context().cookies()).find(item => item.name === "paysplit-admin-session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  return email;
}

test("admin pay-in review, Demo Bank handoff, and verified split result", async ({ page }, testInfo) => {
  await signIn(page, true);
  await page.screenshot({ path: testInfo.outputPath("admin-overview-desktop.png"), fullPage: true });
  const customer = await page.request.post(`${fixture}/fixture/admin-pay-in-customer`);
  expect(customer.status()).toBe(200);
  const { id, email } = await customer.json();
  await page.getByRole("navigation").getByRole("link", { name: "Manage Users", exact: true }).click();
  await page.getByRole("searchbox").fill(email);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: "Admin test Customer" }).click();
  await page.getByLabel("Salary amount in naira").fill("1000");
  await page.getByRole("button", { name: "Review test pay-in" }).click();
  await expect(page.getByText("₦1,000 to Test Bank •••• 0042")).toBeVisible();
  await page.getByLabel("Current admin password").fill("BrowserAdmin1!");
  await page.getByLabel("Authenticator code").fill("123456");
  await page.getByRole("button", { name: "Confirm test pay-in" }).click();
  await expect(page.getByRole("link", { name: "Open Paystack Demo Bank" })).toHaveAttribute("href", "https://demobank.paystackintegrations.com/");
  await page.getByRole("link", { name: "View pay-in run" }).click();
  await expect(page.getByRole("heading", { name: "Awaiting confirmation" })).toBeVisible();
  expect((await page.request.post(`${fixture}/fixture/admin-pay-in-verify/${id}`)).status()).toBe(204);
  await page.getByRole("button", { name: "Refresh status" }).click();
  await expect(page.getByRole("heading", { name: "Deposit confirmed" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Rule outcomes" }).getByText("Rent savings")).toBeVisible();
  await expect(page.getByText("₦700", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const scrollRegion = page.getByRole("region", { name: "Rule outcomes table" });
  await scrollRegion.focus();
  await expect(scrollRegion).toBeFocused();
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("admin-pay-in-mobile.png"), fullPage: true });
});

test("inspection-only admin sees information and can sign out without a pay-in form", async ({ page }) => {
  await signIn(page, false);
  for (const path of ["/admin/sign-in", "/admin/forgot-password", "/admin/reset-password"]) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers().location, path).toBe("/admin");
  }
  expect((await page.request.get("/sign-in", { maxRedirects: 0 })).status()).toBe(200);
  const customer = await page.request.post(`${fixture}/fixture/admin-pay-in-customer`);
  const { id } = await customer.json();
  await page.goto(`/admin/users/${id}`);
  await expect(page.getByText("This admin account has inspection access.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review test pay-in" })).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("First name").fill("Changed name");
  await page.getByLabel("Phone number").fill("+2348023456789");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await page.goto("/admin/pay-ins");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
});
