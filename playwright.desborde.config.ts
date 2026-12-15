import { defineConfig, devices } from "@playwright/test";

// Ninguna pantalla puede correrse hacia los costados: se recorren todas las pantallas del
// entrenador y del alumno en iPhone (Safari/WebKit) y en un Android de pantalla chica.
export default defineConfig({
  testDir: "e2e",
  testMatch: "sin-desborde.spec.ts",
  timeout: 400_000,
  workers: 1,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "off", locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" },
  projects: [
    { name: "iphone-se", use: { ...devices["iPhone SE (3rd gen)"] } },
    { name: "iphone-15", use: { ...devices["iPhone 15"] } },
    { name: "android-chico", use: { ...devices["Galaxy S9+"], viewport: { width: 360, height: 740 } } },
  ],
});
