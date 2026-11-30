import { expect, test } from "@playwright/test";
import { collectErrors, expectNoHorizontalScroll, ready } from "./support";

test.use({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});

test("the relief atlas relights, inspects each berth and restores its light", async ({
  page,
  baseURL,
}) => {
  const errors = collectErrors(page);
  const resources = () =>
    page.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => entry.name),
    );
  // Leaving the flight while it still loads makes WebKit log the cancelled requests as errors.
  async function settled() {
    await ready(page);
    await page.waitForFunction(
      () => window.__AFTER_RAIN__!.stats().rainbow.ready,
    );
  }
  await page.goto("./");
  const entry = page.getByRole("link", { name: "Relief atlas", exact: true });
  await expect(entry).toBeVisible();
  await settled();
  expect(
    (await resources()).filter((url) => /relief-(west|east)/.test(url)),
    "the flight loads no atlas plates",
  ).toEqual([]);
  await page.addInitScript(() => {
    const counted = window as unknown as { atlasFrames: number };
    counted.atlasFrames = 0;
    const schedule = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      counted.atlasFrames++;
      return schedule(callback);
    };
  });

  await entry.click();
  await expect(page).toHaveURL(new URL("atlas/", baseURL).href);
  const plate = page.getByRole("img", { name: /oblique relief/i });
  await plate.evaluate((img: HTMLImageElement) => img.decode());
  expect(
    await plate.evaluate((img: HTMLImageElement) => img.currentSrc),
  ).toMatch(/relief-west-small/);
  expect(
    (await resources()).filter((url) =>
      /relief-east|\/three-|\/simulation-/.test(url),
    ),
    "the atlas loads neither the eastern plate nor the renderer",
  ).toEqual([]);
  await expectNoHorizontalScroll(page);
  await expect(page.locator("canvas")).toHaveCount(0);

  const map = page.locator("[data-map]");
  const west = await map.screenshot();
  const light = page.getByRole("slider", { name: "Raking light" });
  await light.press("End");
  await expect(light).toHaveAttribute("aria-valuetext", "East");
  await page
    .locator("img.east")
    .evaluate((img: HTMLImageElement) => img.decode());
  expect(
    west.equals(await map.screenshot()),
    "the plate changes under eastern light",
  ).toBe(false);

  for (const berth of ["Field station", "Workshop", "Quiet dock"]) {
    await page.getByRole("button", { name: `Locate ${berth}` }).press("Enter");
    await expect(
      page.getByRole("button", { name: berth, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("figcaption")).toContainText(berth);
    const pin = (await page
      .getByRole("button", { name: `Locate ${berth}` })
      .boundingBox())!;
    const bounds = (await map.boundingBox())!;
    // The magnified view centres the pin's tip on the plate.
    expect(
      Math.abs(pin.x + pin.width / 2 - (bounds.x + bounds.width / 2)),
    ).toBeLessThan(2);
    expect(
      Math.abs(pin.y + pin.height - (bounds.y + bounds.height / 2)),
    ).toBeLessThan(2);
    await page.getByRole("button", { name: "Whole inlet" }).click();
  }
  expect(
    await page.evaluate(
      () => (window as unknown as { atlasFrames: number }).atlasFrames,
    ),
    "the atlas animates with CSS alone",
  ).toBe(0);

  await page.getByRole("link", { name: "Back to flight" }).click();
  await expect(page).toHaveURL(baseURL!);
  await settled();
  await page.goBack();
  const restored = await light.inputValue();
  expect(["0", "100"]).toContain(restored);
  await expect(light).toHaveAttribute(
    "aria-valuetext",
    restored === "100" ? "East" : "West",
  );
  await expect(page.locator("img.east")).toHaveCSS(
    "opacity",
    restored === "100" ? "1" : "0",
  );
  await light.press("End");
  await page.reload();
  await expect(light).toHaveValue("0");
  await expect(light).toHaveAttribute("aria-valuetext", "West");
  // A browser restoring the page from history can set the slider without an input event.
  await light.evaluate((input: HTMLInputElement) => {
    input.value = "100";
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await expect(light).toHaveAttribute("aria-valuetext", "East");
  await expect(page.locator("img.east")).toHaveCSS("opacity", "1");

  await page.setViewportSize({ width: 320, height: 568 });
  await expectNoHorizontalScroll(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect
    .poll(() => plate.evaluate((img: HTMLImageElement) => img.currentSrc))
    .toMatch(/\/relief-west(?:-(?!small)[^/?]+)?\.webp(?:\?|$)/);
  await plate.evaluate((img: HTMLImageElement) => img.decode());
  expect(errors).toEqual([]);
});
