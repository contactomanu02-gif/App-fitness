import Link from "@/components/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronLeft, ClipboardCheck, Dumbbell, FileDown, Flag, LineChart as LineChartIcon, MessageCircle, Pencil, ScanLine, Trophy } from "lucide-react";
import { addDays, mondayOf, shortDate, todayISO, tzOf } from "@/lib/dates";
import { PROGRAM_STATUS } from "@/lib/programs";
import { requireStaff } from "@/lib/session";
import { photoUrls } from "@/lib/athlete-photo";
import { PhotoPicker } from "@/components/athletes/photo-picker";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/confirm-action";
import { InvitePanel } from "@/components/athletes/invite-panel";
import { ResetLinkPanel } from "@/components/athletes/reset-link-panel";
import { InjuryForm } from "@/components/athletes/injury-form";
import { InjuryList } from "@/components/athletes/injury-list";
import { DAYS, LEVELS, labelOf } from "@/lib/athletes";
import { emailConfigured } from "@/lib/email";
import { retestStatus } from "@/lib/max-test";
import { ageFrom, cn, formatDate, fullName, initials } from "@/lib/utils";
import {
  addInjury,
  createResetLink,
  deleteAthlete,
  deleteInjury,
  inviteAthlete,
  removeSwap,
  setAthleteStatus,
  setInjuryStatus,
  unlinkAthlete,
} from "../actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireStaff();
  const { data } = await supabase.from("athletes").select("first_name, last_name").eq("id", id).maybeSingle();
  return { title: data ? fullName(data) : "Alumno" };
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-fg">{label}</dt>
      <dd className="text-right font-medium">{value || <span className="font-normal text-muted-fg">—</span>}</dd>
    </div>
  );
}

function Tile({ value, unit, label, warn }: { value: React.ReactNode; unit?: string; label: string; warn?: boolean }) {
  return (
    <div className={cn("rounded-xl border px-2 py-3 text-center", warn ? "border-accent/30 bg-accent-soft text-accent" : "border-border bg-card")}>
      <dd className="font-display text-[26px] leading-none font-extrabold tabular-nums">
        {value}
        {unit ? <span className="text-xs font-semibold text-muted-fg"> {unit}</span> : null}
      </dd>
      <dt className={cn("mt-1 text-[10px] font-semibold tracking-wider uppercase", warn ? "" : "text-muted-fg")}>{label}</dt>
    </div>
  );
}

/** Botón redondo de la botonera: ícono grande y nombre corto; el nombre completo va en aria-label. */
function Action({ href, icon: Icon, short, name, tone = "dark", dot, external }: { href: string; icon: typeof Flag; short: string; name: string; tone?: "dark" | "red" | "green" | "light"; dot?: string; external?: boolean }) {
  return (
    <Link href={href} aria-label={dot ? `${name} (${dot})` : name} className="group flex flex-col items-center gap-1 text-center" {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      <span
        className={cn(
          "relative grid h-12 w-12 place-items-center rounded-full transition-transform group-hover:scale-105",
          tone === "red" ? "bg-accent text-white" : tone === "green" ? "bg-emerald-600 text-white" : tone === "light" ? "border border-border bg-card text-fg" : "bg-ink text-ink-fg",
        )}
      >
        <Icon size={20} aria-hidden />
        {dot ? <span className="absolute -top-1 -right-1 rounded-[3px] bg-warn px-1 text-[9px] font-bold text-white uppercase">{dot}</span> : null}
      </span>
      <span className="text-[11px] leading-tight font-medium" aria-hidden>{short}</span>
    </Link>
  );
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireStaff();
  // Hoy en Argentina para buscar; después, «hoy» en la hora del alumno (puede vivir en otro país).
  const arToday = todayISO();
  const monday = mondayOf(arToday);
  const [{ data: a }, { data: nearby }, { data: programs }, { data: swaps }, { data: lastTest }, { data: week }, { data: weekComps }] = await Promise.all([
    supabase
      .from("athletes")
      .select(
        "*, sports!athletes_sport_id_fkey(id, name, sport_fields(key, label, field_type, unit, sort_order)), athlete_sport_profiles(sport_id, values), injuries(*), athlete_private_notes(notes), invitations(created_at, accepted_at, revoked_at, expires_at), group_members(athlete_groups(id, name))",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("scheduled_workouts")
      .select("id, workout_id, date, status, workouts(name)")
      .eq("athlete_id", id)
      .gte("date", addDays(arToday, -1))
      .order("date")
      .limit(6),
    supabase.from("programs").select("id, name, status, start_date").eq("athlete_id", id).order("start_date", { ascending: false }),
    supabase
      .from("exercise_swaps")
      .select("id, reason, note, created_at, original:exercises!exercise_swaps_original_exercise_id_fkey(name), replacement:exercises!exercise_swaps_replacement_exercise_id_fkey(name)")
      .eq("athlete_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("max_tests").select("tested_on").eq("athlete_id", id).order("tested_on", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("scheduled_workouts").select("date, status").eq("athlete_id", id).gte("date", monday).lte("date", addDays(monday, 6)),
    // ¿Semana de torneo? Registrar es opcional: lo no hecho no se pinta en rojo.
    supabase.from("calendar_events").select("id").eq("athlete_id", id).eq("kind", "torneo").gte("end_date", monday).lte("start_date", addDays(monday, 6)).limit(1),
  ]);
  const torneoWeek = Boolean(weekComps?.length);
  if (!a) notFound();
  const today = todayISO(undefined, tzOf(a));
  const upcoming = (nearby ?? []).filter((u) => u.date >= today).slice(0, 5);
  // Test de máximos: avisa en el botón cuando toca el re-test (o si nunca se lo tomó).
  const retest = retestStatus(lastTest?.tested_on ?? null, today);
  const photos = await photoUrls(supabase, [a.photo_path]);

  const age = ageFrom(a.birth_date);
  const sportValues = (a.athlete_sport_profiles.find((p) => p.sport_id === a.sport_id)?.values ?? {}) as Record<string, unknown>;
  const sportFields = [...(a.sports?.sport_fields ?? [])].sort((x, y) => x.sort_order - y.sort_order);
  const pendingInvite = a.invitations
    .filter((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date())
    .sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  const injuries = [...a.injuries]
    .sort((x, y) => Number(x.status === "resuelta") - Number(y.status === "resuelta") || y.created_at.localeCompare(x.created_at))
    .map((i) => ({ ...i, reported_by_athlete: Boolean(a.user_id && i.created_by === a.user_id) }));
  const archived = a.status === "archived";
  const phone = a.phone?.replace(/\D/g, "") ?? "";
  // Con «+» adelante ya trae el código de país (ej. Guatemala +502); si no, se asume Argentina.
  const whatsapp = phone.length >= 8 ? `https://wa.me/${a.phone?.trim().startsWith("+") || phone.startsWith("54") ? phone : `549${phone.replace(/^0/, "")}`}` : null;
  const activeInjuries = a.injuries.filter((i) => i.status !== "resuelta").length;
  const stats = [
    age !== null ? { label: "Años", value: age } : null,
    a.height_cm ? { label: "Altura", value: (a.height_cm / 100).toFixed(2).replace(".", ",") } : null,
    a.weight_kg ? { label: "Peso", value: a.weight_kg, unit: "kg" } : null,
    a.sessions_per_week ? { label: "Días/sem", value: a.sessions_per_week } : a.training_days.length ? { label: "Días/sem", value: a.training_days.length } : null,
    ...sportFields
      .filter((f) => f.field_type !== "long_text" && sportValues[f.key] !== undefined && sportValues[f.key] !== "")
      .map((f) => ({ label: f.label, value: String(sportValues[f.key]), unit: f.unit ?? undefined })),
    { label: activeInjuries === 1 ? "Lesión" : "Lesiones", value: activeInjuries, warn: activeInjuries > 0 },
  ].filter(Boolean) as { label: string; value: React.ReactNode; unit?: string; warn?: boolean }[];
  const weekDue = (week ?? []).filter((w) => !torneoWeek || w.status === "done" || w.status === "partial" || (w.date >= today && w.status === "planned")).length;
  const weekDone = (week ?? []).filter((w) => w.status === "done" || w.status === "partial").length;

  return (
    <div>
      <Link href="/panel/alumnos" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> Alumnos
      </Link>

      <div className="mt-3 flex items-center gap-4">
        <PhotoPicker
          orgId={a.org_id}
          athleteId={a.id}
          initials={initials(a.first_name, a.last_name)}
          url={a.photo_path ? (photos.get(a.photo_path) ?? null) : null}
          compact
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-[36px] leading-none">{fullName(a)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-fg">
            {[a.sports?.name, labelOf(LEVELS, a.level)].filter(Boolean).join(" · ") || "Ficha incompleta"}
            {archived ? <Badge>Archivado</Badge> : null}
            {a.user_id ? <Badge tone="accent">Con cuenta</Badge> : pendingInvite ? <Badge tone="warn">Invitado</Badge> : <Badge>Sin invitar</Badge>}
          </p>
        </div>
      </div>

      <nav aria-label="Acciones del alumno" className="mt-5 grid grid-cols-5 gap-x-1 gap-y-4 sm:grid-cols-6 lg:grid-cols-10">
        <Action href={`/panel/alumnos/${id}/seguimiento`} icon={LineChartIcon} short="Seguim." name="Seguimiento" tone="red" />
        <Action href={`/panel/alumnos/${id}/calendario`} icon={CalendarDays} short="Calendario" name="Calendario" />
        <Action href={`/panel/alumnos/${id}/competencias`} icon={Flag} short="Torneos" name="Plan a torneos" />
        <Action href={`/panel/alumnos/${id}/progreso`} icon={Trophy} short="Progreso" name="Progreso" />
        {whatsapp ? (
          <Action href={whatsapp} icon={MessageCircle} short="WhatsApp" name={`Escribirle por WhatsApp a ${a.first_name}`} tone="green" external />
        ) : (
          <Action href={`/panel/alumnos/${id}/informe`} icon={FileDown} short="Informe" name="Informe PDF" />
        )}
        {whatsapp ? <Action href={`/panel/alumnos/${id}/informe`} icon={FileDown} short="Informe" name="Informe PDF" tone="light" /> : null}
        <Action href={`/panel/alumnos/${id}/evaluaciones`} icon={ClipboardCheck} short="Evaluación" name="Evaluación" tone="light" />
        <Action href={`/panel/alumnos/${id}/maximos`} icon={Dumbbell} short="Máximos" name="Test de máximos" tone="light" dot={retest.due ? (retest.never ? "Sin test" : "Re-test") : undefined} />
        <Action href={`/panel/alumnos/${id}/tpi`} icon={ScanLine} short="TPI" name="Test TPI" tone="light" />
        <Action href={`/panel/alumnos/${id}/editar`} icon={Pencil} short="Editar" name="Editar ficha" tone="light" />
      </nav>

      <dl className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Ficha deportiva">
        {stats.map((t) => (
          <Tile key={t.label} value={t.value} unit={t.unit} label={t.label} warn={t.warn} />
        ))}
      </dl>

      <Card className="mt-3 p-4" data-testid="semana-alumno">
        <div className="flex items-baseline justify-between">
          <h2 className="kicker text-accent">Esta semana</h2>
          {weekDue ? <span className="font-display text-xl font-extrabold tabular-nums">{weekDone}/{weekDue}</span> : <span className="text-sm text-muted-fg">Sin sesiones</span>}
        </div>
        {torneoWeek ? (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-fg">
            <Trophy size={13} className="text-amber-500" aria-hidden /> Semana de torneo: registrar es opcional
          </p>
        ) : null}
        <ol className="mt-2 grid grid-cols-7 gap-1.5">
          {DAYS.map((d, i) => {
            const date = addDays(monday, i);
            const list = (week ?? []).filter((w) => w.date === date);
            const done = list.length > 0 && list.every((w) => w.status === "done" || w.status === "partial");
            const missed = list.length > 0 && !done && (date < today || list.some((w) => w.status === "skipped"));
            const optional = missed && torneoWeek;
            const tone = done ? "bg-emerald-600" : optional ? "bg-muted" : missed ? "bg-accent" : list.length ? "bg-ink" : "bg-muted";
            const text = done ? "hecho" : optional ? "torneo, registrar es opcional" : missed ? "no lo hizo" : list.length ? "le toca" : "libre";
            return (
              <li key={d.v} className="flex flex-col items-center gap-1" aria-label={`${d.label}: ${text}`}>
                <span className="text-[10px] font-bold text-muted-fg">{d.label[0]}</span>
                <span className={cn("grid h-7 w-full -skew-x-[8deg] place-items-center rounded-[3px]", tone, date === today && "outline-2 outline-offset-2 outline-accent")}>
                  {optional ? <Trophy size={13} className="skew-x-[8deg] text-amber-500" aria-hidden /> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Entrenamiento"
              action={
                <Link href="/panel/rutinas" className="text-sm text-accent hover:underline">
                  Asignar desde Rutinas
                </Link>
              }
            />
            <div className="px-5 pb-5">
              {upcoming?.length ? (
                <ul className="divide-y divide-border">
                  {upcoming.map((u) => (
                    <li key={u.id}>
                      <Link href={`/panel/rutinas/sesion/${u.workout_id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent">
                        <span className="font-medium">{u.workouts?.name}</span>
                        <span className="shrink-0 text-muted-fg">{u.date === today ? "Hoy" : shortDate(u.date)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-fg">No tiene sesiones próximas. Asignale una planificación o una sesión desde Rutinas, o agendala desde su calendario.</p>
              )}
              {programs?.length ? (
                <div className="mt-4 border-t border-border pt-3">
                  <p className="mb-2 text-xs font-medium text-muted-fg">Planificaciones asignadas</p>
                  <div className="flex flex-wrap gap-2">
                    {programs.map((p) => (
                      <Link key={p.id} href={`/panel/rutinas/${p.id}`}>
                        <Badge tone={p.status === "active" ? "accent" : "neutral"} className="whitespace-normal">
                          {p.name}
                          {p.start_date ? ` · desde ${shortDate(p.start_date)}` : ""}
                          {p.status !== "active" ? ` · ${labelOf(PROGRAM_STATUS, p.status).toLowerCase()}` : ""}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          {a.goals || a.training_days.length || a.birth_date ? (
            <Card className="space-y-2 p-4 text-sm">
              {a.training_days.length ? (
                <p>
                  <span className="text-muted-fg">Disponibilidad: </span>
                  <span className="font-medium">{DAYS.filter((d) => a.training_days.includes(d.v)).map((d) => d.label).join(", ")}</span>
                </p>
              ) : null}
              {a.birth_date ? <p className="text-muted-fg">Nació el {formatDate(a.birth_date)}</p> : null}
              {a.goals ? <p className="whitespace-pre-line"><span className="text-muted-fg">Objetivos: </span>{a.goals}</p> : null}
            </Card>
          ) : null}

          {sportFields.some((f) => f.field_type === "long_text") ? (
            <Card>
              <CardHeader title={`Datos de ${a.sports!.name.toLowerCase()}`} />
              <dl className="divide-y divide-border px-5 pb-3">
                {sportFields.filter((f) => f.field_type === "long_text").map((f) => {
                  const v = sportValues[f.key];
                  const shown = v === undefined || v === "" ? null : `${v}${f.unit ? ` ${f.unit}` : ""}`;
                  return f.field_type === "long_text" ? (
                    <div key={f.key} className="py-2.5 text-sm">
                      <dt className="text-muted-fg">{f.label}</dt>
                      <dd className="mt-1 whitespace-pre-line">{shown ?? "—"}</dd>
                    </div>
                  ) : (
                    <Row key={f.key} label={f.label} value={shown} />
                  );
                })}
              </dl>
            </Card>
          ) : null}

          {swaps?.length ? (
            <Card>
              <CardHeader title="Variantes de ejercicios" subtitle="Cambios que hizo el alumno. Se aplican en todas sus sesiones hasta que los quites." />
              <ul className="divide-y divide-border px-5 pb-3">
                {swaps.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0 text-sm">
                      <p>
                        <span className="text-muted-fg line-through">{x.original?.name}</span> → <b>{x.replacement?.name}</b>
                      </p>
                      <p className="text-xs text-muted-fg">
                        {x.reason === "sin_elemento" ? "No tenía el elemento" : x.reason === "molestia" ? "Le molestaba" : "Otro motivo"} · {formatDate(x.created_at.slice(0, 10))}
                        {x.note ? ` · ${x.note}` : ""}
                      </p>
                    </div>
                    <ConfirmAction
                      onConfirm={removeSwap.bind(null, x.id, id)}
                      label="Quitar variante"
                      confirmLabel="Sí, quitar"
                      question={`¿Volver a «${x.original?.name}» en sus sesiones?`}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Lesiones y limitaciones" action={<InjuryForm action={addInjury.bind(null, id)} />} />
            <div className="px-5 pb-5">
              <InjuryList injuries={injuries} onStatus={setInjuryStatus} onDelete={deleteInjury} />
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Cuenta del alumno" />
            <div className="px-5 pb-5">
              {a.user_id ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-fg">
                    Ya entra con <span className="font-medium text-fg">{a.email}</span>.
                  </p>
                  <ResetLinkPanel action={createResetLink.bind(null, id)} firstName={a.first_name} />
                  <ConfirmAction
                    label="Desvincular cuenta"
                    question="Va a perder el acceso. ¿Seguro?"
                    confirmLabel="Desvincular"
                    onConfirm={unlinkAthlete.bind(null, id)}
                  />
                </div>
              ) : (
                <InvitePanel
                  action={inviteAthlete.bind(null, id)}
                  hasEmail={Boolean(a.email)}
                  pendingSince={pendingInvite ? formatDate(pendingInvite.created_at) : null}
                  emailEnabled={emailConfigured()}
                  firstName={a.first_name}
                />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Contacto" />
            <dl className="divide-y divide-border px-5 pb-3">
              <Row label="Email" value={a.email} />
              <Row label="Teléfono" value={a.phone} />
            </dl>
          </Card>

          <Card>
            <CardHeader title="Grupos" />
            <div className="flex flex-wrap gap-2 px-5 pb-5">
              {a.group_members.length ? (
                a.group_members.map((g) =>
                  g.athlete_groups ? (
                    <Link key={g.athlete_groups.id} href={`/panel/grupos/${g.athlete_groups.id}`}>
                      <Badge tone="accent">{g.athlete_groups.name}</Badge>
                    </Link>
                  ) : null,
                )
              ) : (
                <p className="text-sm text-muted-fg">
                  No está en ningún grupo. <Link href="/panel/alumnos#grupos" className="text-accent hover:underline">Ver grupos</Link>
                </p>
              )}
            </div>
          </Card>

          {a.athlete_private_notes?.notes ? (
            <Card>
              <CardHeader title="Notas privadas" />
              <p className="px-5 pb-5 text-sm whitespace-pre-line">{a.athlete_private_notes.notes}</p>
            </Card>
          ) : null}

          <Card className="space-y-3 p-5">
            <p className="text-sm font-semibold">Administrar</p>
            {archived ? (
              <ConfirmAction
                label="Reactivar alumno"
                question="¿Volver a activarlo?"
                confirmLabel="Reactivar"
                confirmVariant="primary"
                onConfirm={setAthleteStatus.bind(null, id, "active")}
              />
            ) : (
              <ConfirmAction
                label="Archivar alumno"
                question="Deja de aparecer en tu lista de activos. ¿Archivar?"
                confirmLabel="Archivar"
                confirmVariant="primary"
                onConfirm={setAthleteStatus.bind(null, id, "archived")}
              />
            )}
            <div>
              <ConfirmAction
                label="Eliminar definitivamente"
                variant="ghost"
                question="Se borra la ficha y todo su historial. No se puede deshacer."
                confirmLabel="Eliminar"
                onConfirm={deleteAthlete.bind(null, id)}
              />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
