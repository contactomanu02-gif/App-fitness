import { Fragment, type ReactNode } from "react";
import { Clock, PlayCircle } from "lucide-react";
import { parseVideoUrl } from "@/lib/shared/exercises";
import { ExerciseThumb } from "@/components/session/exercise-thumb";
import { CategoryBadge } from "@/components/category-badge";
import { Badge, Card } from "@/components/ui/card";
import { VideoEmbed } from "@/components/exercises/video-embed";
import { displayLabels, prescription } from "@/lib/programs";
import { splitBlocks, toneOf } from "@/lib/blocks";
import { BlockPause, BlockSection } from "@/components/session/block-parts";
import { LoadHint } from "@/components/session/intensity-guide";
import type { LoadTip } from "@/lib/intensity";

/** Lo mínimo de un ejercicio de la sesión para mostrarlo como lo ve el alumno. */
export type ViewItem = {
  id: string;
  group_label: string | null;
  sets: number | null;
  reps: string | null;
  load: string | null;
  rest_sec: number | null;
  tempo: string | null;
  rpe: number | string | null;
  notes: string | null;
  exercises: {
    id: string;
    name: string;
    category: string | null;
    video_url: string | null;
    instructions: string | null;
    coaching_cues: string | null;
  } | null;
};

/** Etiquetas de arriba de la sesión (intensidad, duración, cantidad de ejercicios, foco). */
export function SessionBadges({ pct, minutes, count, focus, children }: { pct: number | null; minutes: number | null; count: number; focus: string[]; children?: ReactNode }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {pct ? <Badge tone="accent">Intensidad {pct}%</Badge> : null}
      {minutes ? (
        <Badge>
          <Clock size={12} /> {minutes} min
        </Badge>
      ) : null}
      <Badge>{count} ejercicios</Badge>
      {focus.map((f) => (
        <CategoryBadge key={f} category={f} />
      ))}
      {children}
    </div>
  );
}

/**
 * Los bloques numerados con sus ejercicios, tal cual los ve el alumno.
 * Lo usan la sesión del alumno y la «Vista alumno» del entrenador (solo lectura).
 */
export function SessionBlocks<T extends ViewItem>({
  items,
  photoOf,
  tipFor,
  below,
  footer,
  aside,
  preview = false,
}: {
  items: T[];
  photoOf: (it: T) => string | null;
  tipFor: (it: T) => LoadTip | null;
  /** Lo que va debajo de las indicaciones del ejercicio (variante, lo que anotó). */
  below?: (it: T) => ReactNode;
  /** Lo que va al pie de la tarjeta (botón «¿No podés hacerlo?»). */
  footer?: (it: T) => ReactNode;
  /** Lo que va arriba a la derecha de la tarjeta (recuadro de kilos del alumno). */
  aside?: (it: T) => ReactNode;
  /** Vista del entrenador: los enlaces a pantallas del alumno no se pueden tocar. */
  preview?: boolean;
}) {
  const labels = displayLabels(items.map((i) => i.group_label));
  const blocks = splitBlocks(items.map((it) => ({ ...it, category: it.exercises?.category ?? null })));
  return (
    <div className="space-y-3">
      {blocks.map((b, n) => (
        <Fragment key={b.key}>
          {n > 0 ? <BlockPause next={b.letter} nextN={n} /> : null}
          <BlockSection n={n} letter={b.letter} title={b.title} rounds={b.rounds} count={b.items.length}>
            {b.items.map(({ item, index: i }) => {
              const it = item as unknown as T;
              const ex = it.exercises;
              const url = photoOf(it);
              const tip = tipFor(it);
              const vid = parseVideoUrl(ex?.video_url);
              const thumb = url ?? (vid?.provider === "youtube" ? `https://i.ytimg.com/vi/${vid.id}/mqdefault.jpg` : null);
              const hasHow = Boolean(ex && (ex.video_url || ex.instructions || ex.coaching_cues || url));
              return (
                <Card key={it.id} className="overflow-hidden" data-testid="ejercicio">
                  <div className="flex gap-3 p-3">
                    {thumb ? (
                      <ExerciseThumb src={thumb} targetId={`como-${it.id}`} label={ex?.name ?? ""} badge={labels[i] || String(i + 1)} badgeClass={`${toneOf(n).solid}`} />
                    ) : (
                      <span className={`grid h-9 min-w-10 shrink-0 -skew-x-[8deg] place-items-center rounded-md px-1.5 font-display text-lg font-extrabold ${toneOf(n).soft} ${toneOf(n).text}`}>
                        {labels[i] || i + 1}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] leading-snug font-semibold">
                        {ex?.name}
                      </p>
                      <p className="mt-0.5 font-display text-[22px] leading-none font-bold text-accent">
                        {prescription({ ...it, rpe: it.rpe === null ? null : Number(it.rpe) }) || "Según indicación"}
                      </p>
                      {it.tempo ? <p className="text-xs text-muted-fg">Tempo {it.tempo}</p> : null}
                      {tip ? <LoadHint tip={tip} fixedLoad={Boolean(it.load)} preview={preview} /> : null}
                      {it.notes ? <p className="mt-1.5 text-sm whitespace-pre-line">{it.notes}</p> : null}
                      {below?.(it)}
                    </div>
                    {aside?.(it)}
                  </div>
                  {hasHow ? (
                    <details id={`como-${it.id}`} className="border-t border-border px-3 py-2">
                      <summary className="flex w-fit cursor-pointer items-center gap-1.5 font-condensed text-[13px] font-bold tracking-[0.08em] text-accent uppercase">
                        <PlayCircle size={15} aria-hidden /> Cómo se hace
                      </summary>
                      <div className="mt-3 space-y-3 text-sm">
                        {url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={url} alt={`Foto de ${ex?.name}`} className="max-h-64 w-full rounded-lg object-cover" />
                        ) : null}
                        <VideoEmbed url={ex!.video_url} title={ex!.name} />
                        {ex!.instructions ? <p className="whitespace-pre-line">{ex!.instructions}</p> : null}
                        {ex!.coaching_cues ? <p className="whitespace-pre-line text-muted-fg">{ex!.coaching_cues}</p> : null}
                      </div>
                    </details>
                  ) : null}
                  {footer?.(it)}
                </Card>
              );
            })}
          </BlockSection>
        </Fragment>
      ))}
    </div>
  );
}

/** Tarjeta de las notas de la sesión. */
export function SessionNotes({ notes }: { notes: string | null }) {
  return notes ? <Card className="p-4 text-sm whitespace-pre-line">{notes}</Card> : null;
}
