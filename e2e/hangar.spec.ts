import { expect, test } from "@playwright/test";
import { collectErrors, ready, stats } from "./support";

for (const [width, height] of [
  [1440, 900],
  [320, 568],
]) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: width < 600 });

    test("each aircraft flies in, and the choice survives a reload", async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await page.goto("./");
      await ready(page);
      const hangar = page.getByRole("button", { name: "Hangar", exact: true });
      await expect(hangar).toBeEnabled();
      expect((await stats(page)).aircraftId).toBe("survey");
      for (const [id, place] of [
        ["survey", "memory"],
        ["alder", "workshop"],
        ["marlin", "dock"],
      ]) {
        await hangar.click();
        const dialog = page.getByRole("dialog", { name: "The hangar" });
        const options = dialog.locator("[data-aircraft]");
        await expect(options).toHaveCount(3);
        if (id === "survey")
          // Exactly what scripts/render-hangar-previews.ts writes, so a hand-edited preview is noticed.
          for (const option of await options.all())
            await expect(option.locator("img")).toHaveJSProperty(
              "naturalWidth",
              840,
            );
        const before = await stats(page);
        await dialog.locator(`[data-aircraft="${id}"]`).click();
        const after = await stats(page);
        expect(after.aircraftId).toBe(id);
        expect(after.onWater, "choosing does not move the flight").toBe(
          before.onWater,
        );
        expect(after.arrival?.place).toBe(before.arrival?.place);
        await page
          .getByRole("button", { name: "Meet Chris", exact: true })
          .click();
        await page.locator(`[data-visit="${place}"]`).click();
        await page.waitForFunction(
          (place) => window.__AFTER_RAIN__!.stats().arrival?.place === place,
          place,
        );
        await expect(page.locator("#place-panel")).toBeVisible({
          timeout: 16_000,
        });
        const landed = await stats(page);
        expect(landed.aircraftId).toBe(id);
        expect(landed.arrival?.place).toBe(place);
        expect(landed.onWater).toBe(true);
        expect(landed.position[1]).toBeLessThan(8);
      }

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      await expect(hangar).toBeEnabled();
      expect((await stats(page)).aircraftId).toBe("marlin");
      await hangar.click();
      await expect(
        page.locator('[aria-pressed="true"][data-aircraft]'),
      ).toContainText("Marlin Twin");
      await page.getByRole("button", { name: /Alder Courier/ }).click();
      expect(
        (await stats(page)).paused,
        "closing the hangar keeps a reduced-motion flight paused",
      ).toBe(true);
      await page.goto("./?fallback");
      await expect(hangar).toBeDisabled();
      expect(errors).toEqual([]);
    });
  });
}
