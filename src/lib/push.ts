import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateVapidKeys, sendPush, type PushMessage, type VapidKeys } from "@/lib/webpush";
import { addDays, mondayOf, todayISO } from "@/lib/dates";
import { newAthleteMessage } from "@/lib/push-messages";
import { fullName, siteUrl } from "@/lib/utils";

type Admin = ReturnType<typeof createAdminClient>;

let cached: VapidKeys | null = null;

/** Claves de la app para los avisos. La primera vez se crean y quedan guardadas en la base. */
export async function getVapidKeys(admin: Admin = createAdminClient()): Promise<VapidKeys> {
  if (cached) return cached;
  const read = async () => (await admin.from("app_secrets").select("value").eq("key", "vapid").maybeSingle()).data?.value;
  let value = await read();
  if (!value) {
    const fresh = await generateVapidKeys();
    await admin.from("app_secrets").upsert({ key: "vapid", value: JSON.stringify(fresh) }, { onConflict: "key", ignoreDuplicates: true });
    value = await read();
  }
  cached = JSON.parse(value!) as VapidKeys;
  return cached;
}

/** Manda un aviso a todos los celulares de esas personas. Nunca falla: si algo sale mal, sigue. */
export async function pushToUsers(userIds: string[], msg: PushMessage, admin: Admin = createAdminClient()) {
  if (!userIds.length) return 0;
  try {
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds);
    if (!subs?.length) return 0;
    const keys = await getVapidKeys(admin);
    const results = await Promise.all(subs.map((s) => sendPush(s, msg, keys, siteUrl())));
    const gone = subs.filter((_, i) => results[i] === "gone").map((s) => s.id);
    if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
    return results.filter((r) => r === "ok").length;
  } catch {
    return 0;
  }
}

/** Aviso a los entrenadores del espacio. */
export async function pushToStaff(orgId: string, msg: PushMessage) {
  try {
    const admin = createAdminClient();
    const { data: staff } = await admin.from("memberships").select("user_id").eq("org_id", orgId).in("role", ["owner", "coach"]);
    return await pushToUsers([...new Set((staff ?? []).map((m) => m.user_id))], msg, admin);
  } catch {
    return 0;
  }
}

/** Aviso a los entrenadores: un alumno creó su cuenta (con el código o con una invitación). Nunca frena el registro. */
export async function notifyNewAthlete(athleteId: string) {
  try {
    const { data: a } = await createAdminClient()
      .from("athletes")
      .select("id, org_id, first_name, last_name, sports!athletes_sport_id_fkey(name)")
      .eq("id", athleteId)
      .maybeSingle();
    if (!a) return 0;
    return await pushToStaff(a.org_id, newAthleteMessage({ athleteName: fullName(a), athleteId: a.id, sport: a.sports?.name ?? null }));
  } catch {
    return 0;
  }
}

/** Texto del aviso de la mañana según las sesiones del día (título elegido por Manu). */
export function dailyMessage(firstName: string, sessions: { id: string; name: string }[]): PushMessage {
  const [first] = sessions;
  const who = firstName ? `${firstName}, h` : "H";
  const body =
    sessions.length === 1
      ? `${who}oy te toca ${first.name}.`
      : `${who}oy tenés ${sessions.length} sesiones: ${sessions.map((s) => s.name).join(", ")}.`;
  return {
    title: "A entrenar!",
    body,
    url: sessions.length === 1 ? `/app/sesion/${first.id}` : "/app",
    tag: "sesion-hoy",
  };
}

/** Texto del recordatorio de la tarde, cuando la sesión de hoy todavía no está marcada (texto elegido por Manu). */
export function pendingMessage(firstName: string, sessions: { id: string; name: string }[]): PushMessage {
  const [first] = sessions;
  // Pedido de Manu (06/12): que pregunte si entrenó y recuerde cargar cómo le fue.
  const ask = firstName ? `${firstName}, ¿no entrenaste hoy?` : "¿No entrenaste hoy?";
  const body =
    sessions.length === 1
      ? `${ask} Si ya hiciste ${first.name}, recordá cargar cómo te fue: son 3 toques.`
      : `${ask} Te quedan ${sessions.length} sesiones: ${sessions.map((s) => s.name).join(", ")}. Si ya las hiciste, recordá cargar cómo te fue.`;
  return {
    title: "No me digas que no fuiste a entrenar! 😡",
    body,
    url: sessions.length === 1 ? `/app/sesion/${first.id}` : "/app",
    tag: "sesion-pendiente",
  };
}

type Pending = Map<string, { athleteId: string; firstName: string; sessions: { id: string; name: string }[] }>;

/** Alumnos con cuenta y sesión de hoy sin marcar, agrupados por usuario. */
async function pendingToday(admin: Admin, today: string, athleteIds?: string[]): Promise<Pending> {
  let q = admin
    .from("scheduled_workouts")
    .select("id, status, workouts(name), programs(status), athletes!inner(id, first_name, user_id, status)")
    .eq("date", today)
    .eq("status", "planned")
    .not("athletes.user_id", "is", null);
  if (athleteIds) q = q.in("athlete_id", athleteIds);
  const { data } = await q;
  const byUser: Pending = new Map();
  for (const s of data ?? []) {
    const a = s.athletes as unknown as { id: string; first_name: string; user_id: string; status?: string };
    const program = s.programs as unknown as { status: string } | null;
    if (program && program.status !== "active") continue;
    if (a.status && a.status !== "active") continue;
    const entry = byUser.get(a.user_id) ?? { athleteId: a.id, firstName: a.first_name, sessions: [] };
    entry.sessions.push({ id: s.id, name: (s.workouts as unknown as { name: string } | null)?.name ?? "tu sesión" });
    byUser.set(a.user_id, entry);
  }
  return byUser;
}

/** Aviso de la mañana a cada alumno con sesión pendiente hoy. */
export async function sendDailyReminders(today = todayISO()) {
  const admin = createAdminClient();
  const byUser = await pendingToday(admin, today);
  let sent = 0;
  for (const [userId, e] of byUser) sent += await pushToUsers([userId], dailyMessage(e.firstName, e.sessions), admin);
  return { athletes: byUser.size, sent };
}

/**
 * Recordatorio de la tarde: a la hora que eligió el entrenador, en la hora local de cada alumno,
 * a quien todavía no lo recibió hoy. Primero la base marca a quién le toca (si llama dos veces, no se repite).
 */
export async function sendPendingReminders() {
  const admin = createAdminClient();
  const { data: claimed } = await admin.rpc("claim_pending_reminders");
  if (!claimed?.length) return { athletes: 0, sent: 0 };
  // Casi siempre es una sola fecha (todos en Argentina); con alumnos en otros países puede haber dos.
  const byDate = new Map<string, Set<string>>();
  for (const c of claimed) byDate.set(c.local_date, (byDate.get(c.local_date) ?? new Set()).add(c.athlete_id));
  let athletes = 0;
  let sent = 0;
  for (const [today, ids] of byDate) {
    const r = await sendPendingFor(admin, today, ids);
    athletes += r.athletes;
    sent += r.sent;
  }
  return { athletes, sent };
}

async function sendPendingFor(admin: Admin, today: string, athleteIds: Set<string>) {
  const byUser = await pendingToday(admin, today, [...athleteIds]);
  // Semana de torneo: registrar es opcional, así que no se le recuerda «no la marcaste».
  if (byUser.size) {
    const monday = mondayOf(today);
    const { data: comps } = await admin
      .from("calendar_events")
      .select("athlete_id")
      .eq("kind", "torneo")
      .in("athlete_id", [...byUser.values()].map((e) => e.athleteId))
      .gte("end_date", monday)
      .lte("start_date", addDays(monday, 6));
    const inTorneo = new Set((comps ?? []).map((c) => c.athlete_id));
    for (const [userId, e] of byUser) if (inTorneo.has(e.athleteId)) byUser.delete(userId);
  }
  let sent = 0;
  for (const [userId, e] of byUser) sent += await pushToUsers([userId], pendingMessage(e.firstName, e.sessions), admin);
  return { athletes: byUser.size, sent };
}
