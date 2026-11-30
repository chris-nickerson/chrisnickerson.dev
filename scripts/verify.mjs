import { verifyAtlas } from "./verify-atlas.mjs";
import {
  loadingScreen,
  verifyNightFlight,
  verifyOpening,
  verifyStreamedSky,
} from "./verify-opening.mjs";
import {
  captureDir,
  channel,
  previewURL,
  saveRecording,
} from "./browser-check.mjs";
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import { isConfigured, profile } from "../src/profile.ts";
const displayName = isConfigured(profile.fullName) ? profile.fullName : "Chris";
const aboutHeading = `Hi, I’m ${displayName}.`;
const browser = await chromium.launch({ headless: true, channel });
const report = {
  date: new Date().toISOString(),
  platform: `${os.platform()} ${os.arch()}`,
  browser: await browser.version(),
  baseURL: previewURL,
  cases: [],
  failures: [],
  limitations: [
    "Phone viewports and touch input are emulated in the desktop browser.",
    "Physical audio output, native Safari, and physical mobile devices have not been verified. The WebKit engine has a separate check.",
    "Rendering FPS and recorded-video FPS are different; the recording is an evidence artifact.",
  ],
};
async function context(options = {}) {
  return browser.newContext(options);
}
async function ready(page) {
  await page.waitForFunction(
    () =>
      window.__AFTER_RAIN__?.stats().ready ||
      document.querySelector(".fallback-mode"),
    null,
    { timeout: 30000 },
  );
  expect(
    await page.evaluate(() => !!window.__AFTER_RAIN__?.stats().ready),
    "3D startup failed",
  ).toBe(true);
}
async function stats(page) {
  return page.evaluate(() => window.__AFTER_RAIN__.stats());
}
function watch(page) {
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => requests.push(r.url()));
  return { errors, requests };
}
async function shot(page, name) {
  await page.screenshot({
    path: `${captureDir}/${name}.png`,
    animations: "disabled",
  });
}
async function measure(page, duration = 4000) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let first = 0,
          last = 0;
        const frames = [];
        function tick(t) {
          if (last) frames.push(t - last);
          else first = t;
          last = t;
          if (t - first < ms) requestAnimationFrame(tick);
          else {
            const sorted = [...frames].sort((a, b) => a - b);
            resolve({
              frames: frames.length,
              averageFPS:
                1000 / (frames.reduce((a, b) => a + b, 0) / frames.length),
              p95FrameMs: sorted[Math.floor(sorted.length * 0.95)],
              worstFrameMs: sorted.at(-1),
            });
          }
        }
        requestAnimationFrame(tick);
      }),
    duration,
  );
}
async function run(name, fn) {
  try {
    const result = await fn();
    report.cases.push({ name, status: "passed", ...result });
    console.log("PASS", name, JSON.stringify(result));
  } catch (e) {
    report.failures.push({ name, error: String(e) });
    console.error("FAIL", name, String(e));
    for (const context of browser.contexts()) await context.close();
  }
}

await run("eclipse loading screen and profile during slow startup", () =>
  verifyOpening(browser),
);

await run("late storm sky appears during paused flight", () =>
  verifyStreamedSky(browser),
);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  await run(
    `standalone night flight at ${viewport.width}×${viewport.height}`,
    () => verifyNightFlight(browser, viewport),
  );
}

await run(
  "desktop 1440×900: profile, keyboard, simulation, persistence, travel",
  async () => {
    const ctx = await context({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      recordVideo: { dir: captureDir, size: { width: 1440, height: 900 } },
    });
    const page = await ctx.newPage(),
      logs = watch(page);
    const start = Date.now();
    await page.goto(previewURL);
    await ready(page);
    const readyMs = Date.now() - start;
    await expect(loadingScreen(page)).toBeHidden();
    await page.waitForTimeout(2500);
    await shot(page, "final-desktop");
    const performance = await measure(page);
    await page
      .getByRole("button", { name: "About Chris", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: aboutHeading }),
    ).toBeVisible();
    const aboutMe = isConfigured(profile.aboutMe)
      ? profile.aboutMe
      : "I work across most of the stack.";
    await expect(page.locator("#about-personal")).toHaveText(aboutMe, {
      useInnerText: true,
    });
    await shot(page, "final-about");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "My links", exact: true })
      .first()
      .click();
    await expect(
      page.locator("#contact-links a, #contact-note:not([hidden])").first(),
    ).toBeVisible();
    await shot(page, "final-contact");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Go flying", exact: true }).click();
    const before = await stats(page);
    const scene = page.locator("#scene");
    await scene.dispatchEvent("keydown", { key: "=", code: "Equal" });
    await page.waitForFunction(
      (start) => window.__AFTER_RAIN__.stats().throttle > start,
      before.throttle,
    );
    await scene.dispatchEvent("keyup", {
      key: "+",
      code: "Equal",
      shiftKey: true,
    });
    const released = await stats(page);
    await page.waitForFunction(
      (at) => window.__AFTER_RAIN__.stats().elapsed > at + 0.2,
      released.elapsed,
    );
    expect((await stats(page)).throttle).toBe(released.throttle);
    await page.keyboard.down("d");
    await page.keyboard.down("s");
    await page.waitForTimeout(1800);
    await page.keyboard.up("d");
    await page.keyboard.up("s");
    const after = await stats(page);
    expect(after.assisted).toBe(false);
    expect(after.position[0]).not.toBe(before.position[0]);
    await page.locator("#water").click();
    await page.locator("#scene").focus();
    await page.keyboard.press("Space");
    const toggledAt = (await stats(page)).elapsed;
    await page.waitForFunction(
      (at) => window.__AFTER_RAIN__.stats().elapsed > at + 0.4,
      toggledAt,
    );
    await expect(page.locator("#water")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.locator("#water").click();
    await page.locator("#scene").focus();
    await page.keyboard.down("Space");
    await page.waitForTimeout(1200);
    await page.keyboard.up("Space");
    await expect(page.locator("#water")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await shot(page, "final-piloting");
    await page.keyboard.press("Escape");
    expect((await stats(page)).assisted).toBe(true);
    await page.keyboard.press("p");
    const paused = await stats(page);
    await page.waitForTimeout(800);
    expect((await stats(page)).elapsed).toBe(paused.elapsed);
    await page.keyboard.press("p");
    await page.keyboard.press("m");
    await expect(
      page.getByRole("heading", { name: "The watershed" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Watch it grow/ }).click();
    const groundBefore = await stats(page);
    await page.waitForTimeout(13000);
    const growth = await stats(page);
    expect(growth.groundTime - groundBefore.groundTime).toBeGreaterThan(120);
    // The opening now crosses open water. Spray there feeds sea discharge.
    expect(growth.delivered).toBeGreaterThan(0);
    await shot(page, "final-watershed");
    const delivered = growth.delivered;
    await page.reload();
    await ready(page);
    expect((await stats(page)).delivered).toBeGreaterThanOrEqual(delivered);
    const persistence = "survived reload";
    await page.getByRole("button", { name: "Meet Chris", exact: true }).click();
    await shot(page, "final-places");
    await page.locator('[data-story="memory"]').first().click();
    await expect(
      page.getByRole("heading", { name: "A little about me." }),
    ).toBeVisible();
    await shot(page, "final-story");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Meet Chris", exact: true }).click();
    await page.locator('[data-visit="memory"]').first().click();
    await page.waitForTimeout(1800);
    await shot(page, "final-approach");
    await page.waitForFunction(
      () => window.__AFTER_RAIN__.stats().arrival?.stage === "water",
      null,
      { timeout: 45000 },
    );
    await page.waitForTimeout(3000);
    await shot(page, "final-field-station");
    const arrivalPerformance = await measure(page, 2500);
    for (const id of ["workshop", "dock"]) {
      await page
        .getByRole("button", { name: "Meet Chris", exact: true })
        .click();
      await page.locator(`[data-visit="${id}"]`).click();
      await page.waitForFunction((id) => {
        const arrival = window.__AFTER_RAIN__.stats().arrival;
        return arrival?.place === id && arrival.stage === "water";
      }, id);
      await shot(page, `final-${id}`);
      expect((await stats(page)).arrival.place).toBe(id);
    }
    await page
      .locator("#place-panel")
      .getByRole("button", { name: "Back to the sky", exact: true })
      .click();
    await page.waitForTimeout(700);
    expect((await stats(page)).arrival).toBe(null);
    await expect(
      page.getByRole("button", { name: "Go flying", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "How this world works", exact: true })
      .click();
    await page.getByLabel("Rendering", { exact: true }).selectOption("low");
    expect((await stats(page)).pixelRatio).toBe(0.8);
    await shot(page, "final-field-notes");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Enable sound", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Disable sound", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("button", { name: "Disable sound", exact: true })
      .click();
    expect(logs.errors).toEqual([]);
    const externalRequests = logs.requests.filter(
      (url) =>
        !url.startsWith(new URL(previewURL).origin) && !url.startsWith("data:"),
    );
    expect(externalRequests).toEqual([]);
    const final = await stats(page);
    const video = page.video();
    await ctx.close();
    await saveRecording(video, `${captureDir}/final-desktop.webm`);
    return {
      readyMs,
      performance,
      arrivalPerformance,
      persistence,
      consoleErrors: logs.errors,
      externalRequests,
      final,
    };
  },
);
await run(
  "phone 390×844 DPR 2: touch flight and portrait composition",
  async () => {
    const ctx = await context({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      recordVideo: { dir: captureDir, size: { width: 390, height: 844 } },
    });
    const page = await ctx.newPage(),
      logs = watch(page);
    await page.goto(previewURL);
    await ready(page);
    await page.waitForTimeout(2500);
    await shot(page, "final-phone");
    const performance = await measure(page, 3500);
    await page.getByRole("button", { name: "Go flying", exact: true }).click();
    const stick = await page.locator("#joystick").boundingBox();
    const client = await ctx.newCDPSession(page);
    const x = stick.x + stick.width / 2,
      y = stick.y + stick.height / 2;
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + 30, y: y + 22 }],
    });
    const knob = page.locator("#joystick i");
    const held = await knob.evaluate((el) => el.style.transform);
    expect(held).toContain("translate");
    await page
      .locator("#joystick")
      .dispatchEvent("pointercancel", { pointerId: 9876 });
    expect(await knob.evaluate((el) => el.style.transform)).toBe(held);
    await page.waitForTimeout(1500);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    expect((await stats(page)).assisted).toBe(false);
    await shot(page, "final-phone-piloting");
    await page.getByRole("button", { name: "Let it fly", exact: true }).click();
    expect((await stats(page)).assisted).toBe(true);
    await page.getByRole("button", { name: "Watershed", exact: true }).click();
    const opened = (await stats(page)).elapsed;
    await page.waitForFunction(
      (t) => window.__AFTER_RAIN__.stats().elapsed > t + 4,
      opened,
    );
    const map = await page.evaluate(() => {
      const s = window.__AFTER_RAIN__.stats();
      const { view, projection } = s.camera;
      const apply = (m, [x, y, z, w]) =>
        [0, 1, 2, 3].map(
          (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w,
        );
      const screen = (x, y, z) => {
        const clip = apply(projection, apply(view, [x, y, z, 1]));
        return [
          ((clip[0] / clip[3] + 1) / 2) * innerWidth,
          ((1 - clip[1] / clip[3]) / 2) * innerHeight,
        ];
      };
      // The route records a vertex every 0.8 s; 13 span the last ten seconds.
      const recent = s.route.recent.slice(-39),
        route = [];
      for (let i = 0; i < recent.length; i += 3)
        route.push(screen(...recent.slice(i, i + 3)));
      return {
        aircraftBottom: ((1 - s.aircraftBounds.bottom) / 2) * innerHeight,
        route,
        width: innerWidth,
        routeVisible: s.route.visible,
        panelTop: document
          .getElementById("watershed-panel")
          .getBoundingClientRect().top,
      };
    });
    expect(map.routeVisible).toBe(true);
    expect(map.route.length).toBeGreaterThanOrEqual(5);
    expect(map.aircraftBottom).toBeLessThan(map.panelTop);
    for (const [x, y] of map.route) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(map.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(map.panelTop);
    }
    await expect(page.locator("#persistence-note")).toBeInViewport({
      ratio: 1,
    });
    await shot(page, "final-phone-watershed");
    await page.getByRole("button", { name: "Back to flight" }).click();
    await page.getByRole("button", { name: "Meet Chris", exact: true }).click();
    await page.locator('[data-visit="dock"]').click();
    await page.waitForFunction((id) => {
      const arrival = window.__AFTER_RAIN__.stats().arrival;
      return arrival?.place === id && arrival.stage === "water";
    }, "dock");
    await shot(page, "final-phone-dock");
    await page.getByRole("button", { name: "Read more", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Away from the keyboard." }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !window.__AFTER_RAIN__.stats().paused);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    expect(logs.errors).toEqual([]);
    const final = await stats(page),
      video = page.video();
    await ctx.close();
    await saveRecording(video, `${captureDir}/final-phone.webm`);
    return { performance, consoleErrors: logs.errors, final };
  },
);
for (const [width, height] of [
  [1920, 1080],
  [320, 568],
  [844, 390],
])
  await run(`layout ${width}×${height}`, async () => {
    const ctx = await context({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage(),
      logs = watch(page);
    await page.goto(previewURL);
    await ready(page);
    await page.waitForTimeout(1700);
    await shot(page, `final-${width}x${height}`);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    const toolbar = await page.locator(".bottom-bar").boundingBox();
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
      const strip = await page.locator(".world-caption").boundingBox();
      expect(strip.x).toBeGreaterThanOrEqual(0);
      expect(strip.x + strip.width).toBeLessThanOrEqual(width);
    }
    expect(logs.errors).toEqual([]);
    await ctx.close();
    return { consoleErrors: logs.errors };
  });
await run("reduced motion: still first frame and keyboard access", async () => {
  const ctx = await context({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.goto(previewURL);
  await ready(page);
  const first = await stats(page);
  await page.waitForTimeout(1000);
  const second = await stats(page);
  expect(first.paused).toBe(true);
  expect(second.elapsed).toBe(first.elapsed);
  await shot(page, "final-reduced-motion");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: aboutHeading })).toBeVisible();
  await page.keyboard.press("Escape");
  expect((await stats(page)).paused).toBe(true);
  await ctx.close();
  return { elapsed: first.elapsed, paused: second.paused };
});
await run(
  "rainbow: primary bow in spectral order on a still frame",
  async () => {
    const ctx = await context({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage(),
      logs = watch(page);
    // Hold the optics until the camera faces the bow, so only their arrival can repaint the still frame.
    let deliver;
    const held = new Promise((resolve) => (deliver = resolve));
    await page.route(/rainbow-worker/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${previewURL}?seed=42`);
    await ready(page);
    // The storm panorama arrives on its own and redraws the paused frame; let it land before the baseline.
    await page.waitForFunction(() => window.__AFTER_RAIN__.stats().skyReady);
    // 1300 px of drag turns the camera 2.9 radians, from the clearing toward the antisolar point.
    await page.mouse.move(100, 450);
    await page.mouse.down();
    await page.mouse.move(1400, 450, { steps: 40 });
    await page.mouse.up();
    expect((await stats(page)).rainbow.strength).toBe(0);
    const before = await page.screenshot();
    deliver();
    await page.waitForFunction(
      () => window.__AFTER_RAIN__.stats().rainbow.strength === 1,
    );
    const { rainbow } = await stats(page);
    const probe = rainbow.probes.find((p) =>
      Object.values(p).every((point) => point.visible),
    );
    expect(probe, "a flank of the primary bow is on screen").toBeTruthy();
    const reflection = rainbow.reflections.find(
      (p) => p.red.visible && p.violet.visible,
    );
    expect(reflection, "a flank's reflection is on screen").toBeTruthy();
    const after = await page.screenshot({
      path: `${captureDir}/final-rainbow.png`,
    });
    // Mean colour of a square around each point: 5 × 5 px for the sky, 9 × 9 px for rippled water.
    const sample = (png, points) =>
      page.evaluate(
        async ({ data, points }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = new OffscreenCanvas(image.width, image.height);
          const g = canvas.getContext("2d");
          g.drawImage(image, 0, 0);
          return points.map(({ x, y, r }) => {
            const size = 2 * r + 1;
            const d = g.getImageData(
              Math.round(x) - r,
              Math.round(y) - r,
              size,
              size,
            );
            const mean = [0, 0, 0];
            for (let i = 0; i < d.data.length; i += 4)
              for (let c = 0; c < 3; c++)
                mean[c] += d.data[i + c] / (size * size);
            return mean;
          });
        },
        { data: png.toString("base64"), points },
      );
    const sky = (p) => ({ ...p, r: 2 }),
      water = (p) => ({ ...p, r: 4 });
    const [red, violet, inside, band] = await sample(after, [
      sky(probe.red),
      sky(probe.violet),
      sky(probe.inside),
      sky(probe.band),
    ]);
    // The same still frame before the optics arrived separates the shower's reflected light (veil and bow)
    // from the water beneath.
    const mirrored = [water(reflection.red), water(reflection.violet)];
    const [mirroredRed, mirroredViolet] = await sample(after, mirrored);
    const [plainRed, plainViolet] = await sample(before, mirrored);
    const added = (lit, plain) => lit.map((v, c) => v - plain[c]);
    const reflectedRed = added(mirroredRed, plainRed),
      reflectedViolet = added(mirroredViolet, plainViolet);
    const warmth = ([r, , b]) => r - b;
    expect(
      warmth(red) - warmth(band),
      "red at 42° stands out from Alexander's band",
    ).toBeGreaterThan(8);
    expect(
      warmth(red) - warmth(violet),
      "violet lies inside red",
    ).toBeGreaterThan(12);
    expect(
      warmth(inside) - warmth(violet),
      "violet is bluer than the paler sky 2° inside it",
    ).toBeGreaterThan(2);
    expect(
      warmth(reflectedRed) - warmth(reflectedViolet),
      "the water mirrors the bow, red outside violet",
    ).toBeGreaterThan(0.5);
    expect(
      reflectedRed.reduce((a, b) => a + b),
      "the water reflects the bow's red edge",
    ).toBeGreaterThan(6);
    expect(
      reflectedViolet.reduce((a, b) => a + b),
      "the water reflects the bow's violet edge",
    ).toBeGreaterThan(4);
    await page.locator("#night-flight").click();
    await page.waitForFunction(() => window.__AFTER_RAIN__.stats().night);
    expect(
      (await stats(page)).rainbow.strength,
      "the bow goes out under the moon",
    ).toBe(0);
    expect(logs.errors).toEqual([]);
    await ctx.close();
    return { red, violet, inside, band, reflectedRed, reflectedViolet };
  },
);
await run("cross-tab progress survives a focus handoff", async () => {
  const ctx = await context();
  try {
    const flight = await ctx.newPage();
    await flight.goto(previewURL);
    await ready(flight);
    const writer = await ctx.newPage();
    await writer.goto(new URL("?fallback", previewURL).href);
    await writer.evaluate(() => {
      localStorage.setItem(
        "after-rain.watershed.v1",
        JSON.stringify({
          version: 1,
          moisture: Array(128 * 128).fill(0),
          delivered: 31,
        }),
      );
    });
    await flight.waitForFunction(
      () => window.__AFTER_RAIN__.stats().delivered === 31,
    );
    await flight.bringToFront();
    await flight
      .getByRole("button", { name: "Go flying", exact: true })
      .click();
    await flight.locator("#water").click();
    await flight.waitForFunction(
      () => window.__AFTER_RAIN__.stats().delivered > 31,
    );
    const delivered = await flight.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      return window.__AFTER_RAIN__.stats().delivered;
    });
    expect(
      await writer.evaluate(
        () =>
          JSON.parse(localStorage.getItem("after-rain.watershed.v1")).delivered,
      ),
    ).toBe(delivered);
    return { delivered };
  } finally {
    await ctx.close();
  }
});
await run("storage denied: world remains usable", async () => {
  const ctx = await context();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    Storage.prototype.getItem = function () {
      throw new DOMException("Blocked", "SecurityError");
    };
    Storage.prototype.setItem = function () {
      throw new DOMException("Blocked", "SecurityError");
    };
  });
  await page.goto(previewURL);
  await ready(page);
  expect((await stats(page)).storageAvailable).toBe(false);
  await page.getByRole("button", { name: "Watershed", exact: true }).click();
  await expect(
    page.getByText("This browser can’t save soil moisture between visits."),
  ).toBeVisible();
  await ctx.close();
  return { graceful: true };
});
await run(
  "lost GPU context while the flight starts: chart and profile",
  async () => {
    const ctx = await context();
    await ctx.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        const gl = getContext.call(this, type, ...options);
        if (type === "webgl2") {
          this.addEventListener("webglcontextlost", () => {
            window.__lostWhileStarting = !window.__AFTER_RAIN__;
            window.__lostAt = performance.now();
          });
          setTimeout(() =>
            gl?.getExtension("WEBGL_lose_context")?.loseContext(),
          );
        }
        return gl;
      };
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(previewURL);
    await expect(page.locator("#fallback-note")).toBeVisible();
    await expect(page.locator(".flight-chart")).toBeVisible();
    await expect(page.locator(".loading-screen")).toBeHidden();
    const settledMs = await page.evaluate(
      () => performance.now() - window.__lostAt,
    );
    expect(settledMs, "the chart waited for the eight-second cap").toBeLessThan(
      7000,
    );
    await expect(page.locator("#scene canvas")).toHaveCount(0);
    await expect(page.locator('[data-visit="memory"]')).toBeDisabled();
    expect(await page.evaluate(() => window.__lostWhileStarting)).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
    return { settledMs };
  },
);
await run("lost GPU context: illustration and biography survive", async () => {
  const ctx = await context();
  const page = await ctx.newPage();
  await page.goto(previewURL);
  await ready(page);
  await page.getByRole("button", { name: "Go flying", exact: true }).click();
  await page.getByRole("button", { name: "Enable sound" }).click();
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Night flight", exact: true }).click();
  await page.locator("#water").click();
  await page.locator("#pause").click();
  await expect(page.locator("#water")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#pause")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#scene").focus();
  await expect(page.locator("#scene")).toBeFocused();
  const canvasRef = await page.evaluateHandle(() => {
    const canvas = document.querySelector("#scene canvas");
    canvas
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext();
    return new WeakRef(canvas);
  });
  await expect(page.locator("#fallback-note")).toBeVisible();
  await expect(page.locator("#fallback")).toBeVisible();
  await expect(page.locator(".loading-screen")).toBeHidden();
  await expect(page.locator(".flight-chart")).toBeVisible();
  for (const id of ["pause", "water", "night-flight"]) {
    await expect(page.locator(`#${id}`)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  for (const id of ["pause", "water", "sound", "night-flight", "quality"])
    await expect(page.locator(`#${id}`)).toBeDisabled();
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#sound")).toHaveAccessibleName("Enable sound");
  await expect(page.locator("#pilot-power")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Get to know me" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-visit="memory"]')).toBeDisabled();
  await page.locator('[data-story="memory"]').first().click();
  await expect(page.locator("#story")).toBeVisible();
  await expect(page.locator("#story-visit")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#world-status")).toHaveText("Static view");
  const s = await stats(page);
  expect(s.ready).toBe(false);
  await expect(page.locator("#scene canvas")).toHaveCount(0);
  const cdp = await ctx.newCDPSession(page);
  await expect
    .poll(async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return canvasRef.evaluate((ref) => Boolean(ref.deref()));
    })
    .toBe(false);
  await canvasRef.dispose();
  await cdp.detach();
  await page.getByRole("button", { name: "About Chris", exact: true }).click();
  await expect(page.getByRole("heading", { name: aboutHeading })).toBeVisible();
  await ctx.close();
  return { graceful: true };
});
await run(
  "an open profile sheet keeps keyboard focus after graphics loss",
  async () => {
    const ctx = await context();
    const page = await ctx.newPage();
    await page.goto(previewURL);
    await ready(page);
    await page.getByRole("button", { name: "Meet Chris", exact: true }).click();
    await page.locator('[data-visit="dock"]').focus();
    await page.evaluate(() =>
      document
        .querySelector("#scene canvas")
        .getContext("webgl2")
        .getExtension("WEBGL_lose_context")
        .loseContext(),
    );
    await expect(page.locator("#places .close")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#places")).toBeHidden();
    await ctx.close();
    return { keptFocus: true };
  },
);
for (const action of ["fly-in", "departure", "rain run"])
  await run(
    `context loss during ${action} cancels pending travel`,
    async () => {
      const ctx = await context();
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(previewURL);
      await ready(page);
      let trigger;
      if (action === "rain run") {
        await page.locator("#help").click();
        await page.locator("#rain-invitation").click();
        trigger = page.locator("#start-run");
      } else {
        await page
          .getByRole("button", { name: "Meet Chris", exact: true })
          .click();
        trigger = page.locator('[data-visit="dock"]');
        if (action === "departure") {
          await trigger.click();
          trigger = page.locator("#leave-place");
        }
      }
      await expect(trigger).toBeVisible({ timeout: 20000 });
      const now = new Date();
      await page.clock.install({ time: now });
      await page.clock.pauseAt(new Date(now.getTime() + 1000));
      const flight = await page.evaluateHandle(() => window.__AFTER_RAIN__);
      const before = await flight.evaluate((api) => api.stats());
      await trigger.evaluate((button) => {
        button.click();
        document
          .querySelector("#scene canvas")
          .getContext("webgl2")
          .getExtension("WEBGL_lose_context")
          .loseContext();
      });
      await expect(page.locator("#fallback-note")).toBeVisible();
      const stopped = await flight.evaluate((api) => api.stats());
      expect(stopped.paused).toBe(false);
      await page.clock.runFor(500);
      await expect(page.locator("#travel-veil")).not.toHaveClass(/cover/);
      const after = await flight.evaluate((api) => api.stats());
      await flight.dispose();
      expect(after.elapsed).toBe(stopped.elapsed);
      if (action === "rain run") expect(after.rainRun).toBeNull();
      else expect(after.arrival?.place).toBe(before.arrival?.place);
      expect(errors).toEqual([]);
      await ctx.close();
      return { canceled: action };
    },
  );
await run("Relief atlas lighting and berth inspection", () =>
  verifyAtlas(browser),
);
await browser.close();
const noGL = await chromium.launch({
  headless: true,
  channel,
  args: ["--disable-webgl"],
});
await run("WebGL unavailable: flight chart and direct profile", async () => {
  const page = await noGL.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(previewURL);
  await expect(page.locator("#fallback-note")).toBeVisible();
  await expect(page.locator("#fallback")).toBeVisible();
  await expect(page.locator(".loading-screen")).toBeHidden();
  await expect(page.locator(".flight-chart")).toBeVisible();
  for (const id of ["sound", "pause", "night-flight", "quality"])
    await expect(page.locator(`#${id}`)).toBeDisabled();
  await shot(page, "final-no-webgl");
  await page.getByRole("button", { name: "About Chris", exact: true }).click();
  await expect(page.getByRole("heading", { name: aboutHeading })).toBeVisible();
  await page.close();
  return { graceful: true };
});
await noGL.close();
await fs.writeFile(
  `${captureDir}/verification.json`,
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    passed: report.cases.length,
    failed: report.failures.length,
    failures: report.failures,
  }),
);
if (report.failures.length) process.exitCode = 1;
