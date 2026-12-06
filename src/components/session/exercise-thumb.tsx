"use client";
import { Play } from "lucide-react";

/** Miniatura del video (o foto) del ejercicio: al tocarla abre «Cómo se hace» con el video. */
export function ExerciseThumb({ src, targetId, label, badge, badgeClass }: { src: string; targetId: string; label: string; badge: string; badgeClass: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        const d = document.getElementById(targetId) as HTMLDetailsElement | null;
        if (!d) return;
        d.open = true;
        d.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }}
      aria-label={`Ver cómo se hace ${label}`}
      className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-[#151515]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-85" />
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white">
          <Play size={13} fill="currentColor" aria-hidden />
        </span>
      </span>
      <span className={`absolute top-0 left-0 rounded-br-md px-1.5 py-0.5 font-display text-[12px] leading-none font-extrabold italic ${badgeClass}`}>{badge}</span>
    </button>
  );
}
