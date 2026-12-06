"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import type { ComponentProps, FocusEvent, MouseEvent, TouchEvent } from "react";

/**
 * Enlace de la app: igual que el de Next, pero precarga la pantalla de destino recién cuando hay
 * intención de tocarla (dedo apoyado, mouse encima o foco), no apenas el enlace aparece en pantalla.
 *
 * Por qué: el plan gratis de Cloudflare da muy poco cálculo por pedido y un margen chico para los
 * picos. Las listas largas (semáforo de alumnos, rutinas, calendarios) precargaban 15 a 25 pantallas
 * cada vez que se abrían; ese gasto agotaba el margen y Cloudflare frenaba la app unos minutos
 * (el cambio de sección tardaba segundos). El dedo apoyado llega unos 100-200 ms antes del toque,
 * así que la pantalla igual empieza a cargarse antes de soltar.
 *
 * `prefetch={true}` explícito mantiene la precarga apenas aparece (usar solo en enlaces sueltos).
 */
type Props = ComponentProps<typeof NextLink>;

const started = new Set<string>();

export default function Link({ prefetch, onTouchStart, onMouseEnter, onFocus, ...props }: Props) {
  const router = useRouter();
  const href = typeof props.href === "string" ? props.href : null;
  const eager = prefetch === true;

  function intent() {
    if (eager || !href || !href.startsWith("/") || props.target === "_blank") return;
    const key = href.split("#")[0];
    if (started.has(key)) return;
    started.add(key);
    // la precarga vence a los 30 s (staleTimes); se permite repetirla pasado ese tiempo
    setTimeout(() => started.delete(key), 30_000);
    router.prefetch(key, { kind: PrefetchKind.FULL });
  }

  return (
    <NextLink
      {...props}
      prefetch={eager ? true : false}
      onTouchStart={(e: TouchEvent<HTMLAnchorElement>) => {
        intent();
        onTouchStart?.(e);
      }}
      onMouseEnter={(e: MouseEvent<HTMLAnchorElement>) => {
        intent();
        onMouseEnter?.(e);
      }}
      onFocus={(e: FocusEvent<HTMLAnchorElement>) => {
        intent();
        onFocus?.(e);
      }}
    />
  );
}
