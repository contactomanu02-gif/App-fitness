import { parseVideoUrl } from "@/lib/shared/exercises";

/** Imagen de una rutina: la del video de su primer ejercicio que tenga uno. */
export function coverOf(items: { sort_order: number; exercises: { video_url: string | null } | null }[]) {
  for (const it of [...items].sort((a, b) => a.sort_order - b.sort_order)) {
    const vid = parseVideoUrl(it.exercises?.video_url);
    if (vid?.provider === "youtube") return `https://i.ytimg.com/vi/${vid.id}/mqdefault.jpg`;
  }
  return null;
}
