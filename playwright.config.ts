import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // sin-desborde corre aparte (iPhone y Android chico): playwright.desborde.config.ts
  testIgnore: "sin-desborde.spec.ts",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "off", locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    { name: "celular", use: { ...devices["Pixel 7"] } },
  ],
});
