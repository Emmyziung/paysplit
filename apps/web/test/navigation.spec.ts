import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

async function holdNavigation(page: Page, matches: (url: URL) => boolean) {
  const response = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  await page.route(matches, async (route) => {
    const headers = route.request().headers();
    if (!headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"]) {
      started.resolve();
      await response.promise;
    }
    await route.continue();
  });
  return { started: started.promise, release: response.resolve };
}

test("ignores duplicate navigation and locks filters without a top loading badge", async ({ page, request, baseURL }) => {
  const email = `salary-${randomUUID()}@example.test`;
  const account = await request.post(`http://127.0.0.1:4911/fixture/verified-customer/${encodeURIComponent(email)}?session=yes`);
  expect(account.ok()).toBe(true);
  const { credential } = await account.json() as { credential: string };
  await page.context().addCookies([{ name: "paysplit-session", value: credential, url: baseURL, httpOnly: true, sameSite: "Lax" }]);

  const initial = await holdNavigation(page, (url) => url.pathname === "/transactions" && !url.searchParams.has("search"));
  await page.goto("/dashboard");
  const transactions = page.getByRole("navigation", { name: "Account navigation" }).getByRole("link", { name: "Transactions" });
  const ledger = page.getByRole("link", { name: "View Full Ledger" });
  const badge = page.getByText("Loading next page…", { exact: true });
  try {
    await transactions.click();
    await initial.started;
    await expect(transactions.locator("[data-navigation-pending]")).toHaveCount(1);
    await expect(badge).toHaveCount(0);
    await expect(transactions).not.toHaveCSS("cursor", "progress");
    await transactions.press("Enter");
    await ledger.click();
    await expect(ledger).not.toHaveCSS("cursor", "progress");
    await expect(ledger.locator("[data-navigation-pending]")).toHaveCount(0);
  } finally {
    initial.release();
  }

  const table = page.getByRole("table", { name: "Transactions and splits history" });
  await expect(table).toBeVisible();

  const filtering = await holdNavigation(page, (url) => url.pathname === "/transactions" && url.searchParams.get("search") === "Example");
  const search = page.getByRole("button", { name: "Search", exact: true });
  try {
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Example");
    await search.click();
    await filtering.started;
    await expect(search).toBeDisabled();
    await expect(badge).toHaveCount(0);
  } finally {
    filtering.release();
  }
  await expect(page).toHaveURL(/\/transactions\?search=Example$/);
  await expect(search).toBeEnabled();

  await page.reload();
  const dashboard = await holdNavigation(page, (url) => url.pathname === "/dashboard");
  try {
    await page.getByRole("navigation", { name: "Account navigation" }).getByRole("link", { name: "Dashboard", exact: true }).click();
    await dashboard.started;
    await expect(page.getByRole("status").filter({ hasText: "Loading Dashboard" })).toHaveCount(0);
  } finally {
    dashboard.release();
  }
  await expect(page.getByRole("heading", { name: /Good (Morning|Afternoon|Evening)/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Salary Account Balance" })).toBeVisible();
});
