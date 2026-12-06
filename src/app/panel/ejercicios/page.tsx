import Link from "@/components/link";
import { Play, Plus } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { CategoryDot, categoryColor } from "@/components/category-badge";
import { Card, EmptyState } from "@/components/ui/card";
import { CATEGORIES, EQUIPMENT, parseVideoUrl } from "@/lib/exercises";
import { labelOf } from "@/lib/shared/athletes";
import { ExerciseFilters } from "./filters";
import { cn } from "@/lib/utils";

export const metadata = { title: "Ejercicios" };

type SP = { q?: string; cat?: string; eq?: string; origen?: string; archivados?: string };

function href(sp: SP, patch: Partial<SP>) {
  const next = { ...sp, ...patch };
  const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
  return `/panel/ejercicios${qs ? `?${qs}` : ""}`;
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase, org } = await requireStaff();
  const origin = sp.origen === "propios" || sp.origen === "catalogo" ? sp.origen : "todos";
  const showArchived = sp.archivados === "1";

  let query = supabase
    .from("exercises")
    .select("id, org_id, name, category, equipment, muscle_groups, video_url, archived, exercise_media(storage_path, sort_order)")
    .eq("archived", showArchived)
    .order("name")
    .limit(300);
  if (origin === "propios" || showArchived) query = query.eq("org_id", org.id);
  else if (origin === "catalogo") query = query.is("org_id", null);
  if (sp.cat) query = query.eq("category", sp.cat);
  if (sp.eq) query = query.contains("equipment", [sp.eq]);
  const term = (sp.q ?? "").trim().replace(/[%,()]/g, "");
  if (term) query = query.ilike("name", `%${term}%`);
  const { data: exercises } = await query;

  const thumbs = (exercises ?? [])
    .map((e) => [...e.exercise_media].sort((a, b) => a.sort_order - b.sort_order)[0]?.storage_path)
    .filter(Boolean) as string[];
  const signed = thumbs.length ? (await supabase.storage.from("exercise-media").createSignedUrls(thumbs, 3600)).data ?? [] : [];
  const urlFor = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[40px] leading-none">Ejercicios</h1>
          <p className="mt-1 text-sm text-muted-fg">
            <b className="font-display text-lg font-extrabold text-fg">{exercises?.length ?? 0}</b>{" "}
            {showArchived ? "archivados" : "en la biblioteca"}
          </p>
        </div>
        <Link
          href="/panel/ejercicios/nuevo"
          aria-label="Nuevo ejercicio"
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-lg shadow-accent/30 transition-transform hover:scale-105"
        >
          <Plus size={28} strokeWidth={2.5} aria-hidden />
        </Link>
      </div>

      <ExerciseFilters q={sp.q} eq={sp.eq} origin={origin} cat={sp.cat} equipment={EQUIPMENT} />

      <div className="mt-2 -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 text-sm [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        <Link href={href(sp, { cat: undefined })} className={cn("shrink-0 rounded-full px-3.5 py-1.5 font-semibold", !sp.cat ? "bg-ink text-ink-fg" : "bg-muted text-muted-fg hover:text-fg")}>
          Todas
        </Link>
        {CATEGORIES.map((c) => (
          <Link key={c.v} href={href(sp, { cat: c.v })} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold whitespace-nowrap", sp.cat === c.v ? "bg-ink text-ink-fg" : "bg-muted text-muted-fg hover:text-fg")}>
            <CategoryDot category={c.v} />
            {c.label}
          </Link>
        ))}
      </div>

      {exercises?.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {exercises.map((e) => {
            const photo = [...e.exercise_media].sort((a, b) => a.sort_order - b.sort_order)[0]?.storage_path;
            const vid = parseVideoUrl(e.video_url);
            const img = (photo ? urlFor.get(photo) : null) ?? (vid?.provider === "youtube" ? `https://i.ytimg.com/vi/${vid.id}/mqdefault.jpg` : null);
            return (
              <li key={e.id}>
                <Link href={`/panel/ejercicios/${e.id}`} className="group block h-full overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-fg/30">
                  <div className="relative aspect-video overflow-hidden bg-ink">
                    {/* La letra queda debajo: si la miniatura no carga, se ve la letra y no un ícono roto. */}
                    <span className="absolute inset-0 grid place-items-center font-display text-4xl font-extrabold text-ink-fg/25" aria-hidden>
                      {e.name[0]}
                    </span>
                    {img ? (
                      <span
                        className="absolute inset-0 bg-cover bg-center opacity-90 transition-transform group-hover:scale-105"
                        style={{ backgroundImage: `url("${img}")` }}
                        aria-hidden
                      />
                    ) : null}
                    {e.video_url ? (
                      <span className="absolute inset-0 grid place-items-center" aria-hidden>
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                          <Play size={16} fill="currentColor" className="ml-0.5" />
                        </span>
                      </span>
                    ) : null}
                    {e.org_id ? (
                      <span className="absolute top-1.5 left-1.5 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent-fg uppercase">
                        Propio
                      </span>
                    ) : null}
                    <span className={cn("absolute inset-x-0 bottom-0 h-1", categoryColor(e.category))} aria-hidden />
                  </div>
                  <p className="line-clamp-2 px-2.5 pt-2 pb-2.5 text-[14px] leading-tight font-semibold">{e.name}</p>
                  <span className="sr-only">{labelOf(CATEGORIES, e.category)}{e.video_url ? ", con video" : ""}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card className="mt-4">
          <EmptyState
            title={showArchived ? "No hay ejercicios archivados" : "Sin resultados"}
            text={showArchived ? "Los ejercicios propios que archives aparecen acá." : "Probá con otra búsqueda o creá un ejercicio nuevo."}
          />
        </Card>
      )}

      <p className="mt-6 text-center text-sm">
        <Link href={showArchived ? "/panel/ejercicios" : "/panel/ejercicios?archivados=1"} className="text-muted-fg hover:text-fg hover:underline">
          {showArchived ? "Volver a la biblioteca" : "Ver ejercicios archivados"}
        </Link>
      </p>
    </div>
  );
}
