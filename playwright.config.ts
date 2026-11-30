import { defineConfig } from "@playwright/test";

const port = 4173;

export default defineConfig({
  testDir: "e2e",
  // Each test starts the renderer, and several fly a full approach.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: "chromium",
      // Full Chromium in headless mode renders on the GPU; the default headless shell falls back to software.
      use: { browserName: "chromium", channel: "chromium" },
    },
    {
      name: "webkit",
      use: { browserName: "webkit" },
      // Touch input, GPU-context loss and the visual references need Chromium's DevTools protocol or its renderer.
      testMatch: ["opening.spec.ts", "night.spec.ts", "landing.spec.ts"],
    },
  ],
});
