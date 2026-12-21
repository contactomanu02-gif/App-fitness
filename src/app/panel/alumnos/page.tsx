import Link from "@/components/link";
import { Archive, ChevronDown, ChevronRight, FileDown, Pencil, Plus, Search, UsersRound } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { Avatar, Badge, Card, EmptyState } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { ageFrom, fullName, initials } from "@/lib/utils";
import { LEVELS, labelOf } from "@/lib/athletes";
import { siteUrl } from "@/lib/utils";
import { JoinLinkCard } from "@/components/athletes/join-link-card";
import { regenerateJoinCode } from "./actions";
import { NewGroupForm } from "../grupos/new-group-form";
import { photoUrls } from "@/lib/athlete-photo";
import { orgStreaks } from "@/lib/streak-data";
import { StreakChip } from "@/components/progress/fire";

export const metadata = { title: "Alumnos" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Para buscar sin importar tildes ni mayúsculas ("perez" encuentra a "Pérez"). */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; estado?: string }> }) {
  const { supabase, org } = await requireStaff();
  const { q = "", estado } = await searchParams;

  // Una sola lectura de alumnos (activos y archivados) y otra de grupos: la lista se arma acá.
  const [{ data: rows }, { data: groupRows }, { data: orgRow }, streaks] = await Promise.all([
    supabase
      .from("athletes")
      .select("id, first_name, last_name, email, photo_path, birth_date, level, status, user_id, self_registered, created_at, sports!athletes_sport_id_fkey(name), injuries(status), invitations(accepted_at, revoked_at, expires_at), group_members(group_id)")
      .eq("org_id", org.id)
      .order("first_name"),
    supabase.from("athlete_groups").select("id, name").eq("org_id", org.id).order("name"),
    supabase.from("organizations").select("join_code").eq("id", org.id).single(),
    orgStreaks(supabase, org.id),
  ]);
  const athletes = rows ?? [];
  const groups = groupRows ?? [];
  const photos = await photoUrls(supabase, athletes.map((a) => a.photo_path));
  type Row = (typeof athletes)[number];

  const active = athletes.filter((a) => a.status === "active");
  const archived = athletes.filter((a) => a.status === "archived");
  const groupIds = new Set(groups.map((g) => g.id));
  const inGroup = (g: string) => active.filter((a) => a.group_members.some((m) => m.group_id === g));
  const loose = active.filter((a) => !a.group_members.some((m) => groupIds.has(m.group_id)));

  const term = fold(q.trim());
  const results = term ? athletes.filter((a) => fold(`${fullName(a)} ${a.email ?? ""}`).includes(term)) : [];

  const row = (a: Row) => {
    const age = ageFrom(a.birth_date);
    const activeInjuries = a.injuries.filter((i) => i.status !== "resuelta").length;
    const pending = !a.user_id && a.invitations.some((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date());
    return (
      <li key={a.id}>
        <Link href={`/panel/alumnos/${a.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/60">
          <Avatar text={initials(a.first_name, a.last_name)} src={a.photo_path ? photos.get(a.photo_path) : null} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{fullName(a)}</p>
            <p className="truncate text-sm text-muted-fg">
              {[a.sports?.name, labelOf(LEVELS, a.level), age !== null ? `${age} años` : null].filter(Boolean).join(" · ") || a.email || "Sin datos"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {a.status === "archived" ? (
              <Badge>Archivado</Badge>
            ) : (
              <>
                <StreakChip streak={streaks.get(a.id)?.streak ?? 0} />
                {a.self_registered && Date.now() - new Date(a.created_at).getTime() < 7 * 864e5 ? <Badge tone="warn">Nuevo</Badge> : null}
                {activeInjuries ? <Badge tone="danger">{activeInjuries === 1 ? "1 lesión" : `${activeInjuries} lesiones`}</Badge> : null}
                {a.user_id ? <Badge tone="accent">Con cuenta</Badge> : pending ? <Badge tone="warn">Invitado</Badge> : <Badge>Sin invitar</Badge>}
              </>
            )}
          </div>
        </Link>
      </li>
    );
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[40px]">Alumnos</h1>
          <p className="text-sm text-muted-fg">
            {plural(active.length, "activo", "activos")}
            {groups.length ? ` · ${plural(groups.length, "grupo", "grupos")}` : ""}
          </p>
        </div>
        <Link href="/panel/alumnos/nuevo" className={buttonVariants()}>
          <Plus size={18} /> <span>Nuevo alumno</span>
        </Link>
      </div>

      <form className="mt-5" role="search">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-fg" />
          <Input name="q" defaultValue={q} placeholder="Buscar por nombre o email" className="pl-10" aria-label="Buscar alumnos" />
        </div>
      </form>

      {!term && active.length ? (
        <Link href="/panel/alumnos/informes" className="mt-3 flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm font-semibold shadow-card hover:bg-muted/60">
          <FileDown size={18} className="text-accent" aria-hidden /> Informes del mes
          <ChevronRight size={18} className="ml-auto text-muted-fg" aria-hidden />
        </Link>
      ) : null}

      {term ? (
        <section className="mt-6" aria-label="Resultados">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title">Resultados</h2>
            <Link href="/panel/alumnos" className="text-sm font-medium text-accent hover:underline">
              Ver todos
            </Link>
          </div>
          <Card className="mt-3 overflow-hidden">
            {results.length ? <ul className="divide-y divide-border">{results.map(row)}</ul> : <EmptyState title="Sin resultados" text={`No hay alumnos que coincidan con «${q}».`} />}
          </Card>
        </section>
      ) : (
        <>
          {/* 1. Grupos: cerrados, se despliegan al tocarlos */}
          <section id="grupos" className="mt-6 scroll-mt-20" aria-label="Grupos">
            <details className="group/new">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <h2 className="section-title">Grupos</h2>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
                  <Plus size={16} className="transition-transform group-open/new:rotate-45" aria-hidden />
                  <span className="group-open/new:hidden">Nuevo grupo</span>
                  <span className="hidden group-open/new:inline">Cancelar</span>
                </span>
              </summary>
              <Card className="mt-3 p-3">
                <NewGroupForm />
              </Card>
            </details>
            {groups.length ? (
              <div className="mt-3 space-y-2">
                {groups.map((g) => {
                  const members = inGroup(g.id);
                  return (
                    <details key={g.id} className="group/g" data-testid="grupo">
                      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-card group-open/g:rounded-b-none [&::-webkit-details-marker]:hidden">
                        <span className="grid h-10 w-10 shrink-0 -skew-x-[8deg] place-items-center rounded-md bg-fg text-bg">
                          <UsersRound size={19} className="skew-x-[8deg]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-display text-[19px] leading-tight font-bold uppercase">{g.name}</span>
                          <span className="block text-sm text-muted-fg">{plural(members.length, "alumno", "alumnos")}</span>
                        </span>
                        <span aria-hidden className="hidden -space-x-2 sm:flex">
                          {members.slice(0, 4).map((a) => (
                            <Avatar key={a.id} text={initials(a.first_name, a.last_name)} src={a.photo_path ? photos.get(a.photo_path) : null} className="h-8 w-8 text-xs ring-2 ring-card" />
                          ))}
                        </span>
                        <ChevronDown size={20} className="shrink-0 text-muted-fg transition-transform group-open/g:rotate-180" aria-hidden />
                      </summary>
                      <div className="overflow-hidden rounded-b-2xl border border-t-0 border-border bg-card shadow-card">
                        {members.length ? (
                          <ul className="divide-y divide-border">{members.map(row)}</ul>
                        ) : (
                          <p className="px-4 py-4 text-sm text-muted-fg">Todavía no tiene alumnos.</p>
                        )}
                        <Link href={`/panel/grupos/${g.id}`} className="flex items-center gap-2 border-t border-border px-4 py-3 text-sm font-semibold text-accent hover:bg-muted/60">
                          <Pencil size={15} /> Editar grupo y elegir alumnos
                        </Link>
                      </div>
                    </details>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-2xl border border-dashed border-border bg-card px-4 py-4 text-sm text-muted-fg">
                Creá grupos para ordenar tu lista y asignar rutinas a varios a la vez. Por ejemplo: «Juveniles», «Profesionales» o «Martes y jueves».
              </p>
            )}
          </section>

          {/* 2. Alumnos que no están en ningún grupo */}
          <section className="mt-7" aria-label="Alumnos sin grupo">
            <h2 className="section-title">
              {groups.length ? "Sin grupo" : "Alumnos"} <span className="font-sans text-sm font-normal text-muted-fg not-italic">({loose.length})</span>
            </h2>
            <Card className="mt-3 overflow-hidden">
              {!active.length ? (
                <EmptyState
                  title="Todavía no cargaste alumnos"
                  text="Pasales el enlace de abajo para que se registren solos, o cargá vos la ficha de cada uno."
                  action={<Link href="/panel/alumnos/nuevo" className={buttonVariants()}>Cargar el primero</Link>}
                />
              ) : loose.length ? (
                <ul className="divide-y divide-border">{loose.map(row)}</ul>
              ) : (
                <p className="px-4 py-4 text-sm text-muted-fg">Todos tus alumnos están en algún grupo.</p>
              )}
            </Card>
          </section>

          {/* 3. Archivados, plegados al final */}
          {archived.length ? (
            <details className="group/a mt-7" open={estado === "archivados"} data-testid="archivados">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-muted-fg [&::-webkit-details-marker]:hidden">
                <Archive size={17} aria-hidden />
                <span className="font-display text-[19px] font-bold uppercase">Archivados</span>
                <span className="text-sm">({archived.length})</span>
                <ChevronDown size={18} className="ml-auto transition-transform group-open/a:rotate-180" aria-hidden />
              </summary>
              <Card className="mt-3 overflow-hidden opacity-90">
                <ul className="divide-y divide-border">{archived.map(row)}</ul>
              </Card>
              <p className="mt-2 text-xs text-muted-fg">Para reactivar a alguien, entrá a su ficha.</p>
            </details>
          ) : null}
        </>
      )}

      {orgRow?.join_code ? <JoinLinkCard site={siteUrl()} code={orgRow.join_code} orgName={org.name} regenerate={regenerateJoinCode} /> : null}
    </div>
  );
}
