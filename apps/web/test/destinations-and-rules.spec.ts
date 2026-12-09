import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect as browserExpect, test, type Page } from "@playwright/test";

const password = "PaySplit1!";
const expect = browserExpect.configure({ timeout: 15_000 });

async function capture(page: Page, name: string) {
  const folder = process.env.PAY_SPLIT_DESIGN_CAPTURE_DIR;
  if (folder) await page.screenshot({ path: resolve(folder, `module-04-${name}-browser.png`), fullPage: true });
}

async function registerCustomer(page: Page) {
  const email = `wallet-${randomUUID()}@example.test`;
  await page.goto("/sign-up");
  await page.getByLabel("First name").fill("Sandbox");
  await page.getByLabel("Last name").fill("Wallet");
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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/(dashboard|welcome)$/);
}

test("an email-verified customer can save, edit and remove a Wallet at mobile width", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/wallets");
  await expect(page).toHaveURL(/\/sign-in$/);
  await registerCustomer(page);

  await page.goto("/wallets");
  await expect(page.getByText("No Wallets yet.")).toBeVisible();
  await page.getByRole("link", { name: "Create Wallet", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Create Wallet" })).toBeVisible();
  await capture(page, "wallet-form-mobile-review");
  await page.getByLabel("Wallet name").fill("Rainy day");
  await page.getByLabel("Category").selectOption("Emergency");
  await page.getByLabel("Target amount").fill("0.001");
  await page.getByRole("button", { name: "Save Wallet", exact: true }).click();
  await expect(page.getByText("Enter a positive amount with up to two decimal places.")).toBeVisible();
  await expect(page.getByLabel("Wallet name")).toHaveValue("Rainy day");
  await expect(page.getByLabel("Category")).toHaveValue("Emergency");
  await page.getByLabel("Target amount").fill("10000.50");
  await page.getByRole("button", { name: "Save Wallet", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Rainy day" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Wallets" })).toBeVisible();
  await expect(page.getByText("₦0", { exact: true })).toBeVisible();
  await expect(page.getByText("No Wallet activity yet.")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Wallet target progress" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "wallet-detail-mobile");
  await page.setViewportSize({ width: 1440, height: 1008 });
  await capture(page, "wallet-detail-desktop");
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations).toEqual([]);

  await page.getByRole("link", { name: "Edit Wallet", exact: true }).click();
  await page.getByLabel("Target amount").clear();
  await page.getByRole("button", { name: "Save Wallet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rainy day" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Wallet target progress" })).toHaveCount(0);
  await page.getByText("Remove Wallet", { exact: true }).focus();
  await page.keyboard.press("Enter");
  const remove = page.getByRole("button", { name: "Confirm removal" });
  await expect(remove).toBeVisible();
  await remove.press("Enter");
  await expect(page.getByText("No Wallets yet.")).toBeVisible();

  await page.getByRole("link", { name: "Create Wallet", exact: true }).click();
  await page.getByLabel("Wallet name").fill("Holiday");
  await page.getByLabel("Category").selectOption("Travel");
  await page.getByRole("button", { name: "Save and create rule", exact: true }).click();
  await expect(page).toHaveURL(/\/split-rules\/new\?destination=/);
  await expect(page.getByLabel("Destination").locator("option:checked")).toHaveText("Holiday (wallet)");
  await page.getByLabel("Rule name").fill("Travel allocation");
  await page.getByLabel("Amount (₦)").fill("0.01");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Travel allocation" })).toBeVisible();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
});

test("reviews and confirms an external rule and pauses it when the Beneficiary bank changes", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await registerCustomer(page);
  await page.goto("/beneficiaries/new");
  await expect(page.getByRole("dialog", { name: "Add Beneficiary" })).toBeVisible();
  await page.getByLabel("Beneficiary name").fill("Family rent");
  await page.getByLabel("Category").selectOption("Family");
  await page.getByLabel("Bank", { exact: true }).selectOption("001");
  await page.getByLabel("Account number", { exact: true }).fill("0001000042");
  await page.getByRole("button", { name: "Look up account" }).click();
  await expect(page.getByRole("status")).toContainText("Sandbox Recipient");
  await expect(page.getByLabel("Category")).toHaveValue("Family");
  await capture(page, "beneficiary-form-mobile");
  await expect(page.getByText("0001000042", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Save and create rule" }).click();
  await expect(page.getByLabel("Destination").locator("option:checked")).toHaveText("Family rent (beneficiary)");
  await page.getByLabel("Rule name").fill("Rent allocation");
  await page.getByLabel("Amount (₦)").fill("20000");
  await expect(page.getByRole("button", { name: "Review & activate" })).toHaveCount(0);
  await capture(page, "split-rule-create-mobile-review");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rent allocation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review activation" })).toHaveCount(0);
  const ruleUrl = page.url();

  await page.goto("/onboarding");
  await page.getByLabel("Country", { exact: true }).selectOption("NG");
  await page.getByLabel("Mobile phone number").fill("08023456789");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.route("https://verify.didit.me/session/**", (route) => route.fulfill({ status: 200, body: "Sandbox capture fixture" }));
  await page.getByRole("button", { name: "Start verification" }).click();
  await expect(page).toHaveURL(/^https:\/\/verify\.didit\.me\/session\//);
  await page.goto("/onboarding/return");
  await expect(page.getByRole("heading", { name: "Approved", exact: true })).toBeVisible({ timeout: 25_000 });

  await page.goto(ruleUrl);
  await page.getByText("Remove rule", { exact: true }).click();
  await page.getByRole("button", { name: "Confirm removal" }).click();
  await expect(page).toHaveURL(/\/split-rules$/);
  await page.goto("/beneficiaries");
  await page.getByRole("link", { name: "View Beneficiary Family rent" }).click();
  await page.getByRole("link", { name: "Create split rule" }).click();
  await page.getByLabel("Rule name").fill("Rent allocation");
  await page.getByLabel("Amount (₦)").fill("20000");
  await page.getByRole("button", { name: "Review & activate" }).click();
  const review = page.getByRole("dialog", { name: "Review split rule" });
  await expect(review).toBeVisible();
  await expect(review.getByText("₦20,000", { exact: true })).toBeVisible();
  await capture(page, "split-rule-confirm-mobile-review");
  await page.getByLabel("Current password").fill("incorrect");
  await page.getByRole("button", { name: "Confirm activation" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");
  await page.getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Confirm activation" }).press("Enter");
  await expect(page.getByRole("button", { name: "Pause rule" })).toBeVisible();

  await page.getByRole("link", { name: "Edit rule" }).click();
  await page.getByLabel("Amount (₦)").fill("50000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Confirm change" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("₦20,000", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Edit rule" }).click();
  await page.getByLabel("Amount (₦)").fill("50000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Confirm change" }).click();
  await expect(page.getByText("₦50,000", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause rule" }).click();
  await page.getByRole("button", { name: "Review resumption" }).click();
  await page.getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Confirm resumption" }).click();
  await expect(page.getByRole("button", { name: "Pause rule" })).toBeVisible();

  await page.goto("/beneficiaries");
  await page.getByRole("link", { name: "View Beneficiary Family rent" }).click();
  await expect(page.getByText("******0042", { exact: true })).toBeVisible();
  await capture(page, "beneficiary-detail-mobile-review");
  await page.getByRole("link", { name: "Change bank account" }).click();
  await page.getByLabel("Bank", { exact: true }).selectOption("001");
  await page.getByLabel("Account number", { exact: true }).fill("0001000043");
  await page.getByRole("button", { name: "Look up account" }).click();
  await page.getByRole("button", { name: "Review bank change" }).click();
  await page.getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Confirm bank change" }).click();
  await expect(page.getByText("******0043", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Rent allocation" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.goto("/split-rules");
  await expect(page.getByText("Rent allocation")).toBeVisible();
  await capture(page, "split-rules-mobile");
  await page.setViewportSize({ width: 1440, height: 1226 });
  await expect(page.getByRole("table", { name: "Salary rules" }).getByRole("columnheader", { name: "Rule name" })).toBeVisible();
  await capture(page, "split-rules-desktop");

  await page.goto("/wallets/new");
  await page.getByLabel("Wallet name").fill("Savings");
  await page.getByLabel("Category").selectOption("Savings");
  await page.getByRole("button", { name: "Save and create rule" }).click();
  await page.getByLabel("Rule name").fill("Savings draft");
  await page.getByLabel("Amount (₦)").fill("3000");
  await page.getByRole("button", { name: "Review & activate" }).click();
  await expect(review).toBeVisible();
  await review.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/split-rules$/);
  await expect(page.getByRole("row", { name: /Savings draft/ })).toContainText("draft");
});
