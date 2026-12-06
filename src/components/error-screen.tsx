"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, startTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

// Si se publicó una versión nueva mientras la app estaba abierta, el celular puede pedir
// un archivo que ya no existe. Eso se arregla solo recargando: lo hacemos una vez, sin preguntar.
const RELOAD_KEY = "fa-recarga-version";
const isNewVersion = (e: Error) => /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(`${e.name} ${e.message}`);

/** Pantalla amable cuando algo falla al cargar (en vez del error en inglés de Next). */
export function ErrorScreen({ error, reset, home = "/" }: { error: Error & { digest?: string }; reset: () => void; home?: string }) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
    if (!isNewVersion(error)) return;
    try {
      if (sessionStorage.getItem(RELOAD_KEY)) return;
      sessionStorage.setItem(RELOAD_KEY, "1");
    } catch {
      return;
    }
    window.location.reload();
  }, [error]);

  function retry() {
    try {
      sessionStorage.removeItem(RELOAD_KEY);
    } catch {}
    // Vuelve a pedir los datos al servidor y a dibujar la pantalla.
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <div role="alert" className="mx-auto flex min-h-[60dvh] max-w-sm flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="font-display text-2xl uppercase">No se pudo cargar</h1>
      <p className="text-sm text-muted-fg">Puede ser la conexión o un problema momentáneo. Tus datos están guardados.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button onClick={retry}>Reintentar</Button>
        <Link href={home} className={buttonVariants({ variant: "outline" })}>
          Ir al inicio
        </Link>
      </div>
      {error.digest ? <p className="mt-2 text-xs text-muted-fg">Código: {error.digest}</p> : null}
    </div>
  );
}
