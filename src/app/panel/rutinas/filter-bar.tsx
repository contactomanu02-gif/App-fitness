"use client";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { DURATIONS, TAG_GROUPS, anyFilter, daysLabel, type RoutineFilters } from "@/lib/routine-tags";

// globals.css hereda la fuente en los select: el tamaño va en línea.
const PILL = { fontSize: 14 };
const SHORT: Record<string, string> = { momento: "Momento", nivel: "Nivel", lugar: "Dónde", deporte: "Deporte" };

/**
 * Buscador y filtros de Rutinas. Cambiar un filtro actualiza la lista al instante (queda en la dirección).
 * `days`: cantidades de días por semana que hay en las planificaciones (sin `days` no se muestra ese filtro).
 */
export function RoutineFilterBar({ tab, filters, days }: { tab?: string; filters: RoutineFilters; days?: number[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const apply = () => {
    const data = new FormData(form.current!);
    const qs = new URLSearchParams();
    if (tab) qs.set("tab", tab);
    for (const [k, v] of data) if (String(v).trim()) qs.set(k, String(v).trim());
    router.replace(`/panel/rutinas${qs.size ? `?${qs}` : ""}`, { scroll: false });
  };
  const selected = (key: string) => TAG_GROUPS.find((g) => g.key === key)!.tags.find((t) => filters.tags.includes(t.v))?.v ?? "";
  const any = anyFilter(filters);
  const showDays = !!days?.length;
  const pill = (on: boolean) => cn("h-9 w-auto rounded-full pr-8 pl-3.5 text-sm font-medium", on && "border-ink bg-ink text-ink-fg");

  return (
    <form
      ref={form}
      onSubmit={(e) => (e.preventDefault(), apply())}
      // Buscador arriba y los filtros como botoncitos en una fila que se desliza.
      className="mt-4 space-y-2"
      aria-label="Filtros de rutinas"
    >
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-fg" />
        <Input name="q" defaultValue={filters.q} placeholder="Buscar por nombre" className="pl-9" aria-label="Buscar rutina" />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>*]:shrink-0">
      {showDays ? (
        <Select name="dias" defaultValue={filters.dias ? String(filters.dias) : ""} onChange={apply} aria-label="Días por semana" className={pill(!!filters.dias)} style={PILL}>
          <option value="">Días: todos</option>
          {(filters.dias && !days!.includes(filters.dias) ? [...days!, filters.dias] : days!).map((d) => (
            <option key={d} value={d}>
              {daysLabel(d)}
            </option>
          ))}
        </Select>
      ) : null}
      {TAG_GROUPS.map((g) => (
        <Select key={g.key} name={g.key} defaultValue={selected(g.key)} onChange={apply} aria-label={g.label} className={pill(!!selected(g.key))} style={PILL}>
          <option value="">{SHORT[g.key]}: todos</option>
          {g.tags.map((t) => (
            <option key={t.v} value={t.v}>
              {t.label}
            </option>
          ))}
        </Select>
      ))}
      <Select name="dur" defaultValue={filters.dur ?? ""} onChange={apply} aria-label="Duración" className={pill(!!filters.dur)} style={PILL}>
        <option value="">Duración: todas</option>
        {DURATIONS.map((d) => (
          <option key={d.v} value={d.v}>
            {d.label}
          </option>
        ))}
      </Select>
      {any ? (
        <button
          type="button"
          onClick={() => router.replace(`/panel/rutinas${tab ? `?tab=${tab}` : ""}`, { scroll: false })}
          className="inline-flex h-9 items-center justify-center gap-1 rounded-full px-3 text-sm font-medium text-muted-fg hover:text-fg"
        >
          <X size={15} /> Limpiar
        </button>
      ) : null}
      </div>
    </form>
  );
}
