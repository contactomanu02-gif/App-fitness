import { ThemeToggle } from "@/components/theme";

/** Pantalla para una cuenta que no puede entrar a la app: explica por qué y deja salir. */
export function AccountNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex justify-end px-5 pt-[max(env(safe-area-inset-top),16px)]"><ThemeToggle /></header>
      <main className="flex flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl">{title}</h1>
          <p className="mt-2 text-muted-fg">{children}</p>
          <form action="/auth/salir" method="post" className="mt-6">
            <button className="w-full rounded-xl border border-border py-3 text-sm font-medium hover:bg-muted">Cerrar sesión</button>
          </form>
        </div>
      </main>
    </div>
  );
}
