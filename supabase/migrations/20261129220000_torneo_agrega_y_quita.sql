-- =====================================================================
-- Al reestructurar la planificación por un torneo, la app también AGREGA y QUITA
-- entrenamientos (pedido de Manu, 2026-11-29):
--  * Agrega en cada día de un torneo de 3 estrellas o más una sesión «Durante el torneo»
--    (movilidad, algo de fuerza, técnica aplicada en el gimnasio y stretching).
--  * Quita las sesiones de la planificación que pisan el torneo cuando no conviene moverlas.
-- Todo se puede deshacer con «Volver a la original»: lo agregado se borra y lo quitado vuelve.
-- Lo que el alumno ya entrenó (status <> 'planned') no se toca nunca.
-- =====================================================================

-- Sesión agregada sola por un torneo (id del torneo). Sin FK: si se borra el torneo,
-- la próxima adaptación la saca.
alter table public.scheduled_workouts add column auto_event uuid;
create index scheduled_auto_event_idx on public.scheduled_workouts(athlete_id) where auto_event is not null;

-- Sesiones quitadas por un torneo: la sesión (workout) queda guardada y vuelve con «Volver a la original».
create table public.plan_removed (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  workout_id uuid not null unique references public.workouts(id) on delete cascade,
  program_id uuid references public.programs(id) on delete cascade,
  date date not null,
  event_id uuid,
  removed_at timestamptz not null default now()
);
create index plan_removed_athlete_idx on public.plan_removed(athlete_id);
alter table public.plan_removed enable row level security;
create policy plan_removed_staff on public.plan_removed for all to authenticated
  using (public.is_org_staff(org_id)) with check (public.is_org_staff(org_id) and org_id = public.athlete_org(athlete_id));

-- Las sesiones del modo torneo y las agregadas por un torneo están pensadas para ese torneo:
-- no se mueven, no se les baja el % ni las series y no se reemplazan.
create or replace function public.is_kit_workout(p_workout uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.competition_kits k where p_workout = any(k.workout_ids))
      or exists (select 1 from public.scheduled_workouts s where s.workout_id = p_workout and s.auto_event is not null)
$$;

-- Quita sesiones pendientes por un torneo (se pueden recuperar).
create or replace function public.remove_sessions(p_athlete uuid, p_ids uuid[], p_event uuid default null)
returns int language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;
  if coalesce(cardinality(p_ids), 0) > 60 then raise exception 'invalid'; end if;
  with gone as (
    delete from public.scheduled_workouts s
    where s.id = any(coalesce(p_ids, '{}')) and s.athlete_id = p_athlete and s.status = 'planned'
      and s.date >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
      and not public.is_kit_workout(s.workout_id)
    returning s.org_id, s.athlete_id, s.workout_id, s.program_id, coalesce(s.original_date, s.date) as date
  )
  insert into public.plan_removed (org_id, athlete_id, workout_id, program_id, date, event_id)
  select org_id, athlete_id, workout_id, program_id, date, p_event from gone
  on conflict (workout_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ¿Ese día ya tiene una sesión del modo torneo (activación)? Entonces no va «Durante el torneo»:
-- el día que juega, una sola rutina (Manu, 2026-11-29: «Solo 1»).
create or replace function public.has_kit_session(p_athlete uuid, p_date date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.scheduled_workouts s join public.competition_kits k on s.workout_id = any(k.workout_ids)
    where s.athlete_id = p_athlete and s.date = p_date and k.athlete_id = p_athlete
  )
$$;

-- Deja agendadas exactamente las sesiones «Durante el torneo» que corresponden.
-- p_days = [{ date: 'AAAA-MM-DD', event: <calendar_events.id> }]. Devuelve cuántas agregó.
create or replace function public.sync_tournament_sessions(p_athlete uuid, p_template uuid, p_days jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare
  v_org uuid := public.athlete_org(p_athlete);
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  d jsonb; v_date date; v_event uuid; v_new uuid; v_n int := 0;
begin
  if not public.is_org_staff(v_org) then raise exception 'forbidden'; end if;
  if p_template is not null and not exists (
    select 1 from public.workouts where id = p_template and org_id = v_org and program_id is null and athlete_id is null
  ) then raise exception 'invalid_template'; end if;
  if jsonb_array_length(coalesce(p_days, '[]'::jsonb)) > 60 then raise exception 'invalid'; end if;

  -- Saca las que ya no van (torneo borrado, cambiado de fecha o de importancia).
  delete from public.workouts w using public.scheduled_workouts s
  where s.workout_id = w.id and s.athlete_id = p_athlete and s.status = 'planned' and s.auto_event is not null
    and s.date >= v_today
    and (public.has_kit_session(p_athlete, s.date) or not exists (
      select 1 from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) x
      where (x->>'date')::date = s.date and (x->>'event')::uuid = s.auto_event
    ));

  if p_template is null then return 0; end if;
  for d in select * from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if (d->>'date') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid'; end if;
    v_date := (d->>'date')::date;
    v_event := (d->>'event')::uuid;
    if v_date < v_today then continue; end if;
    if not exists (select 1 from public.calendar_events where id = v_event and athlete_id = p_athlete and kind = 'torneo') then continue; end if;
    if exists (select 1 from public.scheduled_workouts where athlete_id = p_athlete and date = v_date and auto_event = v_event) then continue; end if;
    if public.has_kit_session(p_athlete, v_date) then continue; end if;
    v_new := public.copy_workout(p_template, null, null, null, null);
    update public.workouts set athlete_id = p_athlete where id = v_new;
    insert into public.scheduled_workouts (org_id, athlete_id, workout_id, date, auto_event) values (v_org, p_athlete, v_new, v_date, v_event);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- «Volver a la original»: además de días, % y series, borra lo agregado y devuelve lo quitado.
create or replace function public.restore_plan(p_athlete uuid)
returns int language plpgsql security invoker set search_path = public as $$
declare v_ids uuid[]; v_n int := 0; v_c int; v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;

  update public.scheduled_workouts
  set date = case when original_date >= current_date then original_date else date end, original_date = null
  where athlete_id = p_athlete and status = 'planned' and original_date is not null and date >= current_date;
  get diagnostics v_n = row_count;

  select array_agg(s.workout_id) into v_ids
  from public.scheduled_workouts s join public.workouts w on w.id = s.workout_id
  where s.athlete_id = p_athlete and s.status = 'planned' and s.date >= current_date and w.plan_adjusted;
  if v_ids is not null then
    update public.workouts set intensity_pct = original_pct, original_pct = null, plan_adjusted = false where id = any(v_ids);
    get diagnostics v_c = row_count;
    v_n := greatest(v_n, v_c);
  end if;

  update public.workout_items i set sets = i.original_sets, original_sets = null
  from public.scheduled_workouts s
  where s.workout_id = i.workout_id and s.athlete_id = p_athlete and s.status = 'planned'
    and s.date >= current_date and i.original_sets is not null;

  -- Lo agregado por torneos (pendiente) se borra.
  delete from public.workouts w using public.scheduled_workouts s
  where s.workout_id = w.id and s.athlete_id = p_athlete and s.status = 'planned' and s.auto_event is not null and s.date >= v_today;
  get diagnostics v_c = row_count;
  v_n := v_n + v_c;

  -- Lo quitado vuelve a su día (si ya pasó, queda guardado).
  with back as (
    delete from public.plan_removed r where r.athlete_id = p_athlete and r.date >= v_today
    returning r.org_id, r.athlete_id, r.workout_id, r.program_id, r.date
  )
  insert into public.scheduled_workouts (org_id, athlete_id, workout_id, program_id, date)
  select org_id, athlete_id, workout_id, program_id, date from back;
  get diagnostics v_c = row_count;
  v_n := v_n + v_c;

  return v_n;
end $$;

-- ¿Cuántas sesiones tienen cambios por torneos? (para mostrar «Volver a la original»)
create or replace function public.plan_changes(p_athlete uuid)
returns int language sql stable security invoker set search_path = public as $$
  select (
    select count(*)::int
    from public.scheduled_workouts s join public.workouts w on w.id = s.workout_id
    where s.athlete_id = p_athlete and s.status = 'planned' and s.date >= current_date
      and (s.original_date is not null or w.plan_adjusted or s.auto_event is not null
           or exists (select 1 from public.workout_items i where i.workout_id = w.id and i.original_sets is not null))
  ) + (
    select count(*)::int from public.plan_removed r
    where r.athlete_id = p_athlete and r.date >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
  )
$$;

-- El modo torneo reemplaza lo pendiente de ese día, también la sesión «Durante el torneo»:
-- el día que juega va una sola rutina, la activación.
create or replace function public.approve_competition_kit(
  p_event uuid, p_pre_days smallint, p_pre uuid, p_day uuid, p_post uuid, p_tips text[]
) returns int language plpgsql security invoker set search_path = public as $$
declare
  e public.calendar_events;
  v_old uuid[];
  v_ids uuid[] := '{}';
  v_tips text[];
  v_slot record;
  v_new uuid;
begin
  select * into e from public.calendar_events where id = p_event and kind = 'torneo';
  if not found or e.athlete_id is null or not public.is_org_staff(e.org_id) then raise exception 'forbidden'; end if;
  if e.end_date + 1 < (now() at time zone 'America/Argentina/Buenos_Aires')::date then raise exception 'past'; end if;
  if p_pre_days is not null and p_pre_days not between 2 and 3 then raise exception 'invalid'; end if;
  if p_pre is not null and p_pre_days is null then raise exception 'invalid'; end if;
  if exists (
    select 1 from unnest(array[p_pre, p_day, p_post]) t(id)
    where t.id is not null and not exists (
      select 1 from public.workouts w where w.id = t.id and w.org_id = e.org_id and w.program_id is null and w.athlete_id is null)
  ) then raise exception 'invalid_template'; end if;
  select coalesce(array_agg(left(trim(x), 200) order by n), '{}') into v_tips
  from unnest(coalesce(p_tips, '{}')) with ordinality as t(x, n) where nullif(trim(x), '') is not null;
  if cardinality(v_tips) > 8 then raise exception 'invalid'; end if;

  select workout_ids into v_old from public.competition_kits where event_id = p_event for update;
  if v_old is not null then
    delete from public.workouts w using public.scheduled_workouts s
    where s.workout_id = w.id and w.id = any(v_old) and s.status = 'planned';
  end if;

  for v_slot in
    select d::date as date, p_pre as tpl from (select e.start_date - p_pre_days::int as d) x where p_pre is not null
    union all
    select d::date, p_day from generate_series(e.start_date, least(e.end_date, e.start_date + 6), interval '1 day') d where p_day is not null
    union all
    select e.end_date + 1, p_post where p_post is not null
    order by 1
  loop
    if v_slot.date < (now() at time zone 'America/Argentina/Buenos_Aires')::date then continue; end if;
    if exists (select 1 from public.scheduled_workouts where athlete_id = e.athlete_id and date = v_slot.date and status <> 'planned') then
      continue;
    end if;
    -- Lo que tenía pendiente ese día se cambia por la sesión del modo torneo.
    delete from public.workouts w using public.scheduled_workouts s
    where s.workout_id = w.id and s.athlete_id = e.athlete_id and s.date = v_slot.date and s.status = 'planned';
    v_new := public.copy_workout(v_slot.tpl, null, null, null, null);
    update public.workouts set athlete_id = e.athlete_id where id = v_new;
    insert into public.scheduled_workouts (org_id, athlete_id, workout_id, date) values (e.org_id, e.athlete_id, v_new, v_slot.date);
    v_ids := v_ids || v_new;
  end loop;

  insert into public.competition_kits (org_id, athlete_id, event_id, pre_days, pre_workout_id, day_workout_id, post_workout_id, tips, workout_ids, approved_by, approved_at)
  values (e.org_id, e.athlete_id, p_event, case when p_pre is null then null else p_pre_days end, p_pre, p_day, p_post, v_tips, v_ids, auth.uid(), now())
  on conflict (event_id) do update set
    pre_days = excluded.pre_days, pre_workout_id = excluded.pre_workout_id, day_workout_id = excluded.day_workout_id,
    post_workout_id = excluded.post_workout_id, tips = excluded.tips, workout_ids = excluded.workout_ids,
    approved_by = excluded.approved_by, approved_at = excluded.approved_at;
  return cardinality(v_ids);
end $$;

revoke execute on function public.has_kit_session(uuid, date) from public, anon;
grant execute on function public.has_kit_session(uuid, date) to authenticated;
revoke execute on function public.remove_sessions(uuid, uuid[], uuid) from public, anon;
revoke execute on function public.sync_tournament_sessions(uuid, uuid, jsonb) from public, anon;
grant execute on function public.remove_sessions(uuid, uuid[], uuid) to authenticated;
grant execute on function public.sync_tournament_sessions(uuid, uuid, jsonb) to authenticated;

-- Devuelve sesiones quitadas cuando su torneo se borró o cambió de fecha.
create or replace function public.return_removed(p_athlete uuid, p_ids uuid[])
returns int language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;
  with back as (
    delete from public.plan_removed r
    where r.athlete_id = p_athlete and r.id = any(coalesce(p_ids, '{}'))
      and r.date >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    returning r.org_id, r.athlete_id, r.workout_id, r.program_id, r.date
  )
  insert into public.scheduled_workouts (org_id, athlete_id, workout_id, program_id, date)
  select org_id, athlete_id, workout_id, program_id, date from back;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.return_removed(uuid, uuid[]) from public, anon;
grant execute on function public.return_removed(uuid, uuid[]) to authenticated;
