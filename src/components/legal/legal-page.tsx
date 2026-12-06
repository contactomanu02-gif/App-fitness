import Link from "@/components/link";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { BRAND_NAME, Logo } from "@/components/brand/logo";

// Contacto para consultas de privacidad. Si cambia, se cambia solo acá.
export const LEGAL_UPDATED = "6 de diciembre de 2026";
export const LEGAL_CONTACT = "tu entrenador, por WhatsApp o en persona";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-[#0b0b0b] px-5 pt-[max(env(safe-area-inset-top),20px)] pb-6 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Logo size={48} className="h-12 w-12" />
          <p className="font-display text-xl font-bold tracking-wide uppercase">{BRAND_NAME}</p>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pt-6 pb-16">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
          <ChevronLeft size={16} /> Volver
        </Link>
        <h1 className="mt-3 font-display text-3xl uppercase">{title}</h1>
        <p className="mt-1 text-sm text-muted-fg">Última actualización: {LEGAL_UPDATED}</p>
        <div className="mt-6 space-y-3 text-[15px] leading-relaxed [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
          {children}
        </div>
      </main>
    </div>
  );
}

/** Sección plegada: se abre al tocar el título (así la página no es un texto larguísimo). */
export function LegalSection({ title, children, compact = false }: { title: string; children: React.ReactNode; compact?: boolean }) {
  if (compact)
    return (
      <section className="space-y-1.5">
        <h3 className="font-semibold uppercase">{title}</h3>
        {children}
      </section>
    );
  return (
    <details className="group rounded-2xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 font-display text-lg uppercase [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={20} className="shrink-0 text-muted-fg transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-border px-4 pt-3 pb-4">{children}</div>
    </details>
  );
}

/**
 * Casilla chiquita para alumnos nuevos: «Acepto los términos y condiciones», y debajo
 * «Leer términos y condiciones» que despliega el texto en letra chica (sin salir de la página).
 */
export function LegalConsent({ terms, privacy }: { terms: React.ReactNode; privacy: React.ReactNode }) {
  return (
    <div className="text-xs text-muted-fg">
      <label className="flex items-center gap-2">
        <input type="checkbox" name="consent" value="1" required className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
        <span>Acepto los términos y condiciones</span>
      </label>
      <details className="group mt-1 ml-6">
        <summary className="inline cursor-pointer list-none underline underline-offset-2 [&::-webkit-details-marker]:hidden">
          Leer términos y condiciones
        </summary>
        <div className="mt-2 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-border p-3 text-[11px] leading-snug [&_li]:ml-4 [&_li]:list-disc">
          <p className="font-semibold uppercase">Términos de uso</p>
          {terms}
          <p className="pt-2 font-semibold uppercase">Política de privacidad</p>
          {privacy}
        </div>
      </details>
    </div>
  );
}

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-muted-fg ${className}`}>
      <Link href="/terminos" className="underline-offset-2 hover:text-fg hover:underline">Términos de uso</Link>
      {" · "}
      <Link href="/privacidad" className="underline-offset-2 hover:text-fg hover:underline">Privacidad</Link>
    </p>
  );
}
