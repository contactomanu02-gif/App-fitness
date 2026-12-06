import Link from "@/components/link";
import { Pencil, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

/** Selector «Editar | Vista alumno» arriba de una sesión o planificación del entrenador. */
export function ViewToggle({ editHref, studentHref, student }: { editHref: string; studentHref: string; student: boolean }) {
  const item = (on: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors",
      on ? "bg-fg text-bg shadow-card" : "text-muted-fg hover:text-fg",
    );
  return (
    <nav aria-label="Cómo ver la rutina" className="inline-flex rounded-lg border border-border bg-card p-1">
      <Link href={editHref} className={item(!student)} aria-current={!student ? "page" : undefined} scroll={false}>
        <Pencil size={14} /> Editar
      </Link>
      <Link href={studentHref} className={item(student)} aria-current={student ? "page" : undefined} scroll={false}>
        <Smartphone size={14} /> Vista alumno
      </Link>
    </nav>
  );
}
