import { expect, test } from "@playwright/test";
import { profile } from "../src/profile";
import {
  collectErrors,
  expectAircraftInFrame,
  expectNoHorizontalScroll,
  ready,
  stats,
} from "./support";

const stories = [
  ["memory", "A little about me."],
  ["workshop", "A few things I’ve built."],
  ["dock", "Away from the keyboard."],
] as const;

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [320, 568],
  [844, 390],
]) {
  const phone = width < 600;
  // One viewport also checks that reduced motion keeps the flight paused behind every sheet.
  const still = width === 320;
  test.describe(`stories at ${width}×${height}`, () => {
    test.use({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: still ? "reduce" : "no-preference",
    });

    test("each story reads from the top, pauses the flight and returns focus", async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await page.goto("./");
      await ready(page);
      await expect(page.locator("#title")).toHaveText("Chris.");
      await expect(page).toHaveTitle("Chris Nickerson");
      await expectNoHorizontalScroll(page);
      const introduction = page.getByRole("button", {
        name: "Get to know me",
        exact: true,
      });
      await introduction.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#places")).toBeVisible();
      for (const stop of await page.locator("#places article").all())
        await expect(stop.getByRole("button")).toHaveText([
          "Fly in",
          "Read now",
        ]);

      for (const [id, heading] of stories) {
        if (id !== "memory")
          await page
            .getByRole("button", { name: "Meet Chris", exact: true })
            .click();
        await page.locator(`[data-story="${id}"]`).first().click();
        const story = page.locator("#story");
        await expect(page.locator("#story-heading")).toHaveText(heading);
        await expect(story).toHaveJSProperty("scrollTop", 0);
        if (id === "memory") {
          const { beforeLink, link, afterLink } = profile.bio;
          await expect(page.locator("#story-body .bio")).toHaveText(
            beforeLink + link.label + afterLink,
          );
          const writer = story.getByRole("link", {
            name: "Writer",
            exact: true,
          });
          await expect(writer).toHaveAttribute("href", "https://writer.com/");
          await expect(writer).toHaveAttribute("target", "_blank");
          await expect(page.locator("#story-body .personal-copy p")).toHaveText(
            profile.aboutMe.split(/\n\s*\n/),
          );
        }
        if (id === "workshop") {
          await expect(
            page.getByRole("heading", { name: "GhostHost", exact: true }),
          ).toBeVisible();
          // The screenshot shows, and has at least as many pixels as it is drawn across.
          await expect(page.locator("#story-body img")).toBeVisible();
          await expect
            .poll(() =>
              page
                .locator("#story-body img")
                .evaluate(
                  (img: HTMLImageElement) =>
                    img.complete && img.naturalWidth >= img.clientWidth,
                ),
            )
            .toBe(true);
        }
        if (id === "dock") {
          await expect(page.locator("#story-body > p")).toHaveText(
            profile.personalNotes.split(/\n\s*\n/),
          );
          const photos = story.getByRole("region", { name: "Travel photos" });
          await expect(photos.locator("figcaption")).toHaveText([
            "Japan",
            "Alaska",
          ]);
          const images = photos.locator("img");
          await expect(images).toHaveCount(2);
          for (const photo of await images.all()) {
            await photo.scrollIntoViewIfNeeded();
            await photo.evaluate((img: HTMLImageElement) => img.decode());
          }
          const japan = photos.getByRole("button", {
            name: "Enlarge Japan photo",
          });
          const thumbnail = (await japan.boundingBox())!;
          await japan.press("Enter");
          const viewer = page.getByRole("dialog", {
            name: "Japan",
            exact: true,
          });
          const enlargedPhoto = viewer.getByRole("img");
          await expect(enlargedPhoto).toHaveAttribute(
            "src",
            /trip-japan\.webp$/,
          );
          await enlargedPhoto.evaluate((img: HTMLImageElement) => img.decode());
          expect((await enlargedPhoto.boundingBox())!.width).toBeGreaterThan(
            thumbnail.width,
          );
          await expect(
            viewer.getByRole("button", { name: "Close photo" }),
          ).toBeFocused();
          await page.keyboard.press("Escape");
          await expect(viewer).toBeHidden();
          await expect(japan).toBeFocused();
          const alaska = photos.getByRole("button", {
            name: "Enlarge Alaska photo",
          });
          await alaska.click();
          const alaskaViewer = page.getByRole("dialog", {
            name: "Alaska",
            exact: true,
          });
          await expect(alaskaViewer.getByRole("img")).toHaveAttribute(
            "src",
            /trip-alaska\.webp$/,
          );
          await page.mouse.click(1, 1);
          await expect(alaskaViewer).toBeHidden();
          await expect(alaska).toBeFocused();
          await expect(story).toBeVisible();
          expect(
            await page
              .locator("#story-body a")
              .evaluateAll((anchors) =>
                anchors.map((a) => (a as HTMLAnchorElement).href),
              ),
          ).toEqual(profile.links.map(({ url }) => new URL(url).href));
        }
        await story.evaluate((sheet) => (sheet.scrollTop = sheet.scrollHeight));
        await expect(story.locator(".close")).toBeInViewport({ ratio: 1 });
        await expect(page.locator("#pause")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await page.keyboard.press("Escape");
        if (id === "memory") await expect(introduction).toBeFocused();
        await expect(page.locator("#pause")).toHaveAttribute(
          "aria-pressed",
          String(still),
        );
      }

      await page
        .getByRole("button", { name: "How this world works", exact: true })
        .click();
      await page.getByRole("button", { name: /Try a rain run/ }).click();
      await expect(page.locator("#rain-brief")).toBeVisible();
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Go flying", exact: true })
        .click();
      expect((await stats(page)).assisted).toBe(false);
      expect(errors).toEqual([]);
    });
  });
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  const phone = width < 600;
  test.describe(`arrivals at ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: phone, isMobile: phone });

    test("each fly-in lands in frame and opens its story", async ({
      page,
      browserName,
    }) => {
      const errors = collectErrors(page);
      await page.goto("./");
      await ready(page);
      for (const [id] of stories) {
        await page
          .getByRole("button", { name: "Meet Chris", exact: true })
          .click();
        await page.locator(`[data-visit="${id}"]`).click();
        await page.waitForFunction(
          (id) => window.__AFTER_RAIN__!.stats().arrival?.place === id,
          id,
        );
        await page.waitForTimeout(650);
        expectAircraftInFrame(await stats(page));
        await expect(page.locator("#place-panel")).toBeVisible({
          timeout: 8000,
        });
        await expect(
          page.getByRole("button", { name: "Back to the sky", exact: true }),
        ).toHaveCount(1);
        await expect(page.locator("#autopilot")).toBeHidden();
        const landed = await stats(page);
        expect(landed.onWater).toBe(true);
        expect(landed.position[1]).toBeLessThan(8);

        await page.locator("#place-read").click();
        await expect(page.locator("#story")).toBeVisible();
        if (phone && id === "workshop") {
          // Turning on reduced motion while a story is open keeps the flight paused when it closes.
          // Close only after the page has seen the change, so the open sheet has to remember it.
          await page.evaluate(() =>
            matchMedia("(prefers-reduced-motion: reduce)").addEventListener(
              "change",
              () => Object.assign(window, { motionChanged: true }),
              { once: true },
            ),
          );
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.waitForFunction(() => "motionChanged" in window);
          await expect(page.locator("#story")).toBeVisible();
          await page.keyboard.press("Escape");
          // Safari does not focus a button when it is clicked, so there it has no focus to return.
          if (browserName === "chromium")
            await expect(page.locator("#place-read")).toBeFocused();
          await expect(page.locator("#pause")).toHaveAttribute(
            "aria-pressed",
            "true",
          );
        } else await page.keyboard.press("Escape");
      }
      expect(errors).toEqual([]);
    });
  });
}
