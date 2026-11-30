import { expect, test } from "@playwright/test";
import { collectErrors, expectNoHorizontalScroll, ready } from "./support";

for (const [width, height] of [
  [1920, 1080],
  [320, 568],
  [844, 390],
])
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    test("the toolbar fits and night flight is in reach", async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto("./");
      await ready(page);
      await expectNoHorizontalScroll(page);
      const toolbar = (await page.locator(".bottom-bar").boundingBox())!;
      expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(height);
      const night = page.getByRole("button", {
        name: "Night flight",
        exact: true,
      });
      await expect(night).toBeInViewport({ ratio: 1 });
      await night.click();
      await expect(night).toHaveAttribute("aria-pressed", "true");
      if (width === 320) {
        await page
          .getByRole("button", { name: "Go flying", exact: true })
          .click();
        const strip = (await page.locator(".world-caption").boundingBox())!;
        expect(strip.x).toBeGreaterThanOrEqual(0);
        expect(strip.x + strip.width).toBeLessThanOrEqual(width);
      }
      expect(errors).toEqual([]);
    });
  });
