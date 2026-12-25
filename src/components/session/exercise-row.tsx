"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown, Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Un ejercicio de la sesión en un renglón: video, nombre, series y kilos.
 * Al tocarlo se abre el resto: el video, el peso sugerido, las indicaciones y «¿No podés hacerlo?».
 */
export function ExerciseRow({ name, sets, thumb, badge, badgeClass, softClass, aside, always, children }: { name: string; sets: string; thumb: string | null; badge: string; badgeClass: string; softClass: string; aside?: ReactNode; always?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="overflow-hidden" data-testid="ejercicio">
      <div className="flex items-center gap-2 p-2.5">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          {thumb ? (
            <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-[#151515]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute right-1 bottom-1 grid h-6 w-6 place-items-center rounded-full bg-black/65 text-white">
                <Play size={11} fill="currentColor" aria-hidden />
              </span>
              <span className={cn("absolute top-0 left-0 rounded-br-md px-1.5 py-0.5 font-display text-[13px] leading-none font-extrabold italic", badgeClass)}>{badge}</span>
            </span>
          ) : (
            <span className={cn("grid h-9 min-w-10 shrink-0 -skew-x-[8deg] place-items-center rounded-md px-1.5 font-display text-lg font-extrabold", softClass)}>{badge}</span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] leading-tight font-semibold">{name}</span>
            <span className="mt-1.5 flex items-center gap-1.5">
              <span className="font-display text-[25px] leading-none font-bold text-accent">{sets}</span>
              <ChevronDown size={18} className={cn("text-muted-fg transition-transform", open && "rotate-180")} aria-hidden />
            </span>
          </span>
        </button>
        {aside}
      </div>
      {always}
      {open ? <div className="space-y-3 border-t border-border px-3 pt-3 pb-1 text-[15px]">{children}</div> : null}
    </Card>
  );
}
