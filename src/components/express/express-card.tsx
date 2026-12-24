import Link from "@/components/link";
import { EXPRESS_TYPES } from "@/lib/shared/express";
import { ExpressIcon } from "./express-icon";

/** Rutinas Express en el inicio del alumno: un botón por tipo. `types` = los que tienen alguna rutina cargada. */
export function ExpressCard({ types }: { types: Set<string> }) {
  const shown = EXPRESS_TYPES.filter((t) => types.has(t.v));
  if (!shown.length) return null;
  return (
    <section className="notch-lg relative overflow-hidden rounded-2xl bg-[#0b0b0b] p-4 text-white" data-testid="rutinas-express" aria-labelledby="express-titulo">
      <div className="relative flex items-center justify-between gap-3">
        <h2 id="express-titulo" className="kicker text-[#ff3b3f]">
          Rutinas Express
        </h2>
        <Link href="/app/express" className="font-condensed text-[13px] font-bold tracking-[0.08em] text-white/80 uppercase hover:text-white">
          Ver todas
        </Link>
      </div>
      <p className="relative mt-1.5 text-sm text-white/75">Cortas y opcionales, para sumar cuando quieras.</p>
      <ul className="relative mt-3 grid grid-cols-3 gap-2">
        {shown.map((t) => (
          <li key={t.v}>
            <Link
              href={`/app/express#${t.v}`}
              aria-label={`Rutinas Express: ${t.label}`}
              className="flex h-full min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-lg bg-white/10 px-1 py-2.5 text-center transition hover:bg-white/15 active:scale-[0.97]"
            >
              <ExpressIcon type={t.v} size={24} className="text-[#ff3b3f]" />
              <span className="text-[12px] leading-tight font-semibold">{t.short}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
