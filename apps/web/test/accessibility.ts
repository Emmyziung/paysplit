import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

export async function accessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const violations = [];
  for (const violation of results.violations) {
    if (violation.id !== "color-contrast") {
      violations.push(violation);
      continue;
    }

    // The approved plain white on logo blue palette is the only contrast exception.
    const unexpected = await Promise.all(violation.nodes.map(async (node) => {
      const [selector] = node.target;
      if (node.target.length !== 1 || typeof selector !== "string") return node;
      const matchesApprovedPalette = await page.locator(selector).evaluate((element) => {
        const action = element.closest(".primary-action");
        if (!action) return false;
        const label = getComputedStyle(element);
        return getComputedStyle(action).backgroundColor === "rgb(51, 167, 245)" &&
          label.color === "rgb(255, 255, 255)" && label.textShadow === "none";
      });
      return matchesApprovedPalette ? undefined : node;
    }));
    const nodes = unexpected.filter((node) => node !== undefined);
    if (nodes.length) violations.push({ ...violation, nodes });
  }
  return violations;
}
