import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

// Versión de esta publicación (el código guardado en GitHub). Va adentro de la app y en
// public/version.json: la app abierta en el celular compara las dos para saber si hay una nueva
// (ver src/components/app-updater.tsx). version.json es un archivo fijo: no gasta cálculo del servidor.
function appVersion() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || "local";
  } catch {
    return "local";
  }
}
const APP_VERSION = appVersion();
try {
  writeFileSync("public/version.json", JSON.stringify({ version: APP_VERSION }) + "\n");
} catch {}

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: APP_VERSION },
  experimental: {
    // Navegación más rápida entre secciones:
    // - dynamic: una sección ya visitada se reusa 30 segundos al volver a ella.
    // - static: las secciones del menú se precargan y se reusan hasta 1 minuto.
    // Todo lo que guarda el usuario (crear, asignar, cerrar sesión) refresca la página igual.
    staleTimes: { dynamic: 30, static: 60 },
  },
};

export default nextConfig;
