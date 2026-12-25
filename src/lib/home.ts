import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Pantalla de inicio de cada persona según su rol: el entrenador en el panel, el alumno en su app. */
export type Home = "/panel" | "/app" | "/bienvenida";

export function homeOf(roles: string[]): Home {
  if (roles.some((r) => r === "owner" || r === "coach")) return "/panel";
  if (roles.includes("athlete")) return "/app";
  return "/bienvenida";
}

/**
 * Consulta mínima (solo el rol). Devuelve null si la base no respondió.
 * Un alumno archivado también sale con /app: esa pantalla lo manda a /pausada.
 */
export async function loadHome(supabase: SupabaseClient<Database>, userId: string): Promise<Home | null> {
  const { data, error } = await supabase.from("memberships").select("role").eq("user_id", userId);
  return error ? null : homeOf(data.map((m) => m.role));
}

// El celular recuerda cuál es su inicio, para abrir la app sin preguntarle a la base cada vez.
// Va atado a la persona (si entra otra cuenta no vale) y vence al mes. No da permisos: cada
// pantalla sigue verificando quién es.
export const HOME_COOKIE = "fa-inicio";
export const HOME_MAX_AGE = 60 * 60 * 24 * 30;

export function homeCookie(userId: string, home: Home) {
  return `${userId}.${home.slice(1)}`;
}

/** Lee el inicio guardado. «Bienvenida» no se guarda: es un paso que se hace una sola vez. */
export function readHomeCookie(value: string | undefined, userId: string): Home | null {
  if (value === homeCookie(userId, "/panel")) return "/panel";
  if (value === homeCookie(userId, "/app")) return "/app";
  return null;
}
