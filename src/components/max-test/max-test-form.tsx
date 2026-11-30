"use client";
import { useState } from "react";
import { Info, Plus, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { useFormAction } from "@/components/use-form-action";
import { MAX_TEST_REPS, testMax } from "@/lib/max-test";
import { fmtKg } from "@/lib/shared/progress";

type State = { error?: string } | undefined;
export type TestRow = { id: string; name: string; kg: number | null; reps: number | null; prev?: { max: number; date: string } | null };

const num = (v: string) => Number(v.trim().replace(",", "."));

export function MaxTestForm({
  action,
  initial,
  library,
  submitLabel = "Guardar test",
}: {
  action: (s: State, f: FormData) => Promise<State>;
  initial: { date: string; notes: string | null; rows: TestRow[] };
  library: { id: string; name: string }[];
  submitLabel?: string;
}) {
  const { state, onSubmit, pending } = useFormAction(action);
  const [rows, setRows] = useState(() => initial.rows.map((r) => ({ ...r, kgText: r.kg ? String(r.kg).replace(".", ",") : "", repsText: r.reps ? String(r.reps) : "" })));
  const [adding, setAdding] = useState("");
  const inList = new Set(rows.map((r) => r.id));
  const options = library.filter((e) => !inList.has(e.id));

  const set = (id: string, patch: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => {
    const ex = library.find((e) => e.id === adding);
    if (!ex) return;
    setRows((rs) => [...rs, { id: ex.id, name: ex.name, kg: null, reps: null, prev: null, kgText: "", repsText: "" }]);
    setAdding("");
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Card className="grid gap-4 p-5 sm:grid-cols-[200px_1fr]">
        <Field label="Fecha del test" htmlFor="date">
          <Input id="date" name="date" type="date" defaultValue={initial.date} required />
        </Field>
        <Field label="Notas (opcional)" htmlFor="notes">
          <Textarea id="notes" name="notes" defaultValue={initial.notes ?? ""} className="min-h-11" maxLength={1000} placeholder="Ej.: buena técnica, molestia leve en rodilla derecha" />
        </Field>
      </Card>

      <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
        <Info size={16} className="mt-0.5 shrink-0 text-accent" />
        <span>
          Anotá los kilos y las repeticiones que hizo <b>bien ejecutadas</b>. Con 1 repetición es su máximo real; con 2 a {MAX_TEST_REPS} lo calculo (lo más preciso es entre 3 y 5). Los ejercicios que no hizo, dejalos vacíos.
        </span>
      </p>

      <Card className="overflow-hidden">
        <ul className="divide-y divide-border">
          {rows.map((r) => {
            const kg = num(r.kgText);
            const reps = r.repsText.trim() ? Number(r.repsText) : 1;
            const ok = kg > 0 && kg <= 500 && Number.isInteger(reps) && reps >= 1 && reps <= MAX_TEST_REPS;
            const max = ok ? testMax(kg, reps) : null;
            const diff = max && r.prev ? Math.round((max - r.prev.max) * 10) / 10 : null;
            return (
              <li key={r.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-testid="fila-maximo">
                <input type="hidden" name="ex" value={r.id} />
                <input type="hidden" name={`name_${r.id}`} value={r.name} />
                <div className="min-w-0">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-sm text-muted-fg">
                    {max ? (
                      <>
                        Máximo: <b className="text-fg tabular-nums">{fmtKg(max)} kg</b>
                        {reps > 1 ? " (estimado)" : " (real)"}
                        {diff !== null ? <span className={diff > 0 ? "text-success" : diff < 0 ? "text-danger" : ""}> · {diff > 0 ? "+" : ""}{fmtKg(diff)} kg vs. el anterior</span> : null}
                      </>
                    ) : r.prev ? (
                      <>Anterior: {fmtKg(r.prev.max)} kg</>
                    ) : (
                      "Sin cargar"
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-sm">
                    <Input
                      name={`kg_${r.id}`}
                      inputMode="decimal"
                      aria-label={`Kilos de ${r.name}`}
                      placeholder="0"
                      className="w-20 text-right tabular-nums"
                      value={r.kgText}
                      onChange={(e) => set(r.id, { kgText: e.target.value })}
                    />
                    kg
                  </label>
                  <span className="text-muted-fg">×</span>
                  <label className="flex items-center gap-1.5 text-sm">
                    <Input
                      name={`reps_${r.id}`}
                      inputMode="numeric"
                      aria-label={`Repeticiones de ${r.name}`}
                      placeholder="1"
                      className="w-14 text-right tabular-nums"
                      value={r.repsText}
                      onChange={(e) => set(r.id, { repsText: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                    />
                    rep.
                  </label>
                  <button
                    type="button"
                    aria-label={`Quitar ${r.name}`}
                    onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                    className="rounded-lg p-1.5 text-muted-fg hover:bg-muted hover:text-fg"
                  >
                    <X size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
          <Select aria-label="Sumar ejercicio" value={adding} onChange={(e) => setAdding(e.target.value)} className="min-w-0 flex-1 sm:max-w-sm">
            <option value="">Sumar otro ejercicio…</option>
            {options.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
          <Button type="button" variant="outline" size="sm" onClick={add} disabled={!adding}>
            <Plus size={15} /> Sumar
          </Button>
        </div>
      </Card>

      <FormError message={state?.error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Guardando…" : submitLabel}
      </Button>
    </form>
  );
}
