import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Lo que se manda al celular tiene que ser liviano. zod (las validaciones de formularios)
// pesa ~90 KB comprimido y solo se usa en el servidor: ningún componente "use client"
// puede llegar a importarlo, ni directo ni a través de otro archivo.
// Si esta prueba falla: importar desde "@/lib/shared/<módulo>" en vez de "@/lib/<módulo>".

const SRC = path.resolve(__dirname, "..");
const PROHIBIDOS = ["zod", "@/lib/zod"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !f.endsWith(".test.ts") ? [p] : [];
  });
}

function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base + ".ts", base + ".tsx", path.join(base, "index.ts"), path.join(base, "index.tsx")]) if (existsSync(c)) return c;
  return null;
}

// Solo imports de valores: "import type" desaparece al compilar.
const IMPORT = /^\s*(?:import|export)\s+(?!type\s)(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/gm;

function chain(file: string, seen = new Map<string, string | null>()): string[] | null {
  if (seen.has(file)) return null;
  seen.set(file, null);
  const src = readFileSync(file, "utf8");
  // Las acciones del servidor ("use server") no viajan al navegador: solo se llaman.
  if (/^\s*["']use server["']/.test(src)) return null;
  for (const m of src.matchAll(IMPORT)) {
    const spec = m[1];
    if (PROHIBIDOS.includes(spec)) return [file, spec];
    const next = resolve(spec, file);
    if (next) {
      const c = chain(next, seen);
      if (c) return [file, ...c];
    }
  }
  return null;
}

describe("peso de la app en el navegador", () => {
  const clientes = files(SRC).filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));

  it("encuentra los componentes del navegador", () => {
    expect(clientes.length).toBeGreaterThan(20);
  });

  it("ningún componente del navegador carga zod", () => {
    const malos = clientes.map((f) => chain(f)).filter(Boolean).map((c) => c!.map((p) => (path.isAbsolute(p) ? path.relative(SRC, p) : p)).join(" → "));
    expect(malos).toEqual([]);
  });
});
