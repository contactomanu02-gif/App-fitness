"use client";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

// globals.css hereda la fuente en los select: el tamaño va en línea.
const PILL = { fontSize: 14 };

/** Buscador y botoncitos de equipamiento y origen: cambiar uno actualiza la galería al instante. */
export function ExerciseFilters({
  q,
  eq,
  origin,
  cat,
  equipment,
}: {
  q?: string;
  eq?: string;
  origin: string;
  cat?: string;
  equipment: readonly string[];
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const apply = () => {
    const qs = new URLSearchParams();
    for (const [k, v] of new FormData(form.current!)) {
      const val = String(v).trim();
      if (val && !(k === "origen" && val === "todos")) qs.set(k, val);
    }
    router.replace(`/panel/ejercicios${qs.size ? `?${qs}` : ""}`, { scroll: false });
  };
  const pill = (on: boolean) => cn("h-9 w-auto rounded-full pr-8 pl-3.5 text-sm font-medium", on && "border-ink bg-ink text-ink-fg");
  return (
    <form ref={form} role="search" onSubmit={(e) => (e.preventDefault(), apply())} className="mt-4 space-y-2">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-fg" />
        <Input name="q" defaultValue={q} placeholder="Buscar ejercicio" className="pl-10" aria-label="Buscar ejercicio" />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&>*]:shrink-0">
        <Select name="eq" defaultValue={eq ?? ""} onChange={apply} aria-label="Equipamiento" className={pill(!!eq)} style={PILL}>
          <option value="">Todo el equipamiento</option>
          {equipment.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </Select>
        <Select name="origen" defaultValue={origin} onChange={apply} aria-label="Origen" className={pill(origin !== "todos")} style={PILL}>
          <option value="todos">Catálogo y propios</option>
          <option value="propios">Solo mis ejercicios</option>
          <option value="catalogo">Solo catálogo</option>
        </Select>
      </div>
      {cat ? <input type="hidden" name="cat" value={cat} /> : null}
      <button type="submit" className="sr-only">Filtrar</button>
    </form>
  );
}
