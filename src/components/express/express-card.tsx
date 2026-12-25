import Link from "@/components/link";
import { EXPRESS_TYPES } from "@/lib/shared/express";
import { ExpressIcon } from "./express-icon";

/** Rutinas Express en el inicio del alumno: un botón por tipo. `covers` = los tipos con alguna rutina, con su imagen. */
export function ExpressCard({ covers }: { covers: Map<string, string | null> }) {
  const shown = EXPRESS_TYPES.filter((t) => covers.has(t.v));
  if (!shown.length) return null;
  return (
    <section className="notch-lg relative overflow-hidden rounded-2xl bg-[#0b0b0b] p-4 text-white" data-testid="rutinas-express" aria-labelledby="express-titulo">
      <div className="relative flex items-center justify-between gap-3">
        <h2 id="express-titulo" className="kicker text-[#ff3b3f]">
          Rutinas Express
        </h2>
        <Link href="/app/express" className="text-[15px] font-semibold text-white/85 hover:text-white">
          Ver todas
        </Link>
      </div>
      <p className="relative mt-1 text-[15px] text-white/75">Cortas y opcionales, para sumar cuando quieras.</p>
      <ul className="relative mt-3 grid grid-cols-2 gap-2">
        {shown.map((t) => (
          <li key={t.v}>
            <Link
              href={`/app/express#${t.v}`}
              aria-label={`Rutinas Express: ${t.label}`}
              className="relative flex h-[104px] flex-col justify-end overflow-hidden rounded-lg bg-white/10 p-2.5 transition active:scale-[0.97]"
            >
              {covers.get(t.v) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={covers.get(t.v)!} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              ) : null}
              <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
              <span className="relative flex items-end gap-1.5 text-[14px] leading-tight font-semibold">
                <ExpressIcon type={t.v} size={18} className="shrink-0 text-[#ff5a5d]" />
                {t.short}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
