import Link from "next/link";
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
export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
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

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-muted-fg ${className}`}>
      <Link href="/terminos" className="underline-offset-2 hover:text-fg hover:underline">Términos de uso</Link>
      {" · "}
      <Link href="/privacidad" className="underline-offset-2 hover:text-fg hover:underline">Privacidad</Link>
    </p>
  );
}
