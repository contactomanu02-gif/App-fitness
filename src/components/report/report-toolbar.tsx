"use client";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";

type Month = { v: string; label: string };

export function MonthSelect({ month, months, basePath }: { month: string; months: Month[]; basePath: string }) {
  const router = useRouter();
  return (
    <label className="w-full sm:w-52">
      <span className="mb-1 block text-xs font-medium text-muted-fg">Mes</span>
      <Select value={month} onChange={(e) => router.push(`${basePath}?mes=${e.target.value}`)} aria-label="Mes del informe">
        {months.map((m) => (
          <option key={m.v} value={m.v}>
            {m.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** Título y mes del informe. */
export function ReportToolbar(props: { month: string; months: Month[]; basePath: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-[34px]">Informe mensual</h1>
      <MonthSelect {...props} />
    </div>
  );
}

/** «Descargar PDF» abre la ventana del navegador para guardar la hoja completa como PDF. */
export function PdfBar() {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-display text-[22px] leading-none font-extrabold uppercase">Informe completo</h2>
        <p className="mt-1 text-xs text-muted-fg">
          Con faltas, molestias y evaluación. Para el PDF: en «Destino» elegí <b>Guardar como PDF</b>; en el celular, Compartir o Imprimir.
        </p>
      </div>
      <Button variant="outline" className="w-full sm:w-auto" onClick={() => window.print()}>
        <Download size={16} /> Descargar PDF
      </Button>
    </div>
  );
}
