-- =====================================================================
-- Torneos que se cargan después de asignar una planificación, sin perderla.
--  * Mover las sesiones que caen en días de torneo (move_sessions).
--  * Correr lo que falta de la planificación 1 a 4 semanas (shift_plan).
--  * El plan se adapta solo al torneo que viene: baja el % y las series según la
--    importancia (descarga: 2 o 3 series; semana de torneo: la mitad) (apply_week_plan).
--  * Todo guarda cómo era antes: restore_plan vuelve a la planificación original.
-- Lo que el alumno ya entrenó (status <> 'planned') o lo de días pasados no se toca nunca.
-- =====================================================================

alter table public.scheduled_workouts add column original_date date;
alter table public.workouts
  add column plan_adjusted boolean not null default false,
  add column original_pct smallint check (original_pct is null or original_pct between 1 and 150);
alter table public.workout_items add column original_sets smallint check (original_sets is null or original_sets between 1 and 50);

-- Series según la fase de la semana (igual que setsFor en src/lib/tournament-fit.ts).
create or replace function public.sets_for(p_sets smallint, p_volume text)
returns smallint language sql immutable set search_path = public as $$
  select case
    when p_sets is null then null
    when p_volume = 'torneo' then greatest(1, ceil(p_sets / 2.0))::smallint
    when p_volume = 'descarga' then (case when p_sets >= 4 then 3 when p_sets >= 2 then 2 else p_sets end)::smallint
    else p_sets
  end
$$;

-- Adapta el plan: % y series de cada semana en las sesiones pendientes.
-- p_weeks = [{ start: 'AAAA-MM-DD', pct: 80, volume: 'normal' | 'descarga' | 'torneo', mode: 'set' | 'cap' | 'restore' }]
--  set     = ese % (el entrenador lo eligió a mano).
--  cap     = como mucho ese % (solo baja: si la planificación ya iba más abajo, queda como estaba).
--  restore = semana sin torneo cerca: vuelve a lo que tenía la planificación.
create or replace function public.apply_week_plan(p_athlete uuid, p_weeks jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare w jsonb; v_start date; v_pct smallint; v_vol text; v_mode text; v_ids uuid[]; v_n int := 0;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;
  for w in select * from jsonb_array_elements(coalesce(p_weeks, '[]'::jsonb)) loop
    if (w->>'start') !~ '^\d{4}-\d{2}-\d{2}$' or (w->>'pct') !~ '^\d{1,3}$' then raise exception 'invalid'; end if;
    v_start := (w->>'start')::date;
    v_pct := (w->>'pct')::smallint;
    v_vol := coalesce(w->>'volume', 'normal');
    v_mode := coalesce(w->>'mode', 'set');
    if v_pct < 1 or v_pct > 150 or v_vol not in ('normal', 'descarga', 'torneo') or v_mode not in ('set', 'cap', 'restore') then
      raise exception 'invalid';
    end if;

    select array_agg(s.workout_id) into v_ids
    from public.scheduled_workouts s
    where s.athlete_id = p_athlete and s.status = 'planned'
      and s.date >= greatest(v_start, current_date) and s.date < v_start + 7;
    if v_ids is null then continue; end if;

    if v_mode = 'restore' then
      update public.workouts set intensity_pct = original_pct, original_pct = null, plan_adjusted = false
      where id = any(v_ids) and plan_adjusted;
      update public.workout_items set sets = original_sets, original_sets = null
      where workout_id = any(v_ids) and original_sets is not null;
      continue;
    end if;

    -- Siempre desde lo original: adaptar dos veces no baja dos veces.
    update public.workouts set
      original_pct = case when plan_adjusted then original_pct else intensity_pct end,
      plan_adjusted = true,
      intensity_pct = case
        when v_mode = 'cap' then least(case when plan_adjusted then original_pct else intensity_pct end, v_pct)
        else v_pct end
    where id = any(v_ids);

    update public.workout_items set
      original_sets = case when v_vol = 'normal' then null else coalesce(original_sets, sets) end,
      sets = public.sets_for(coalesce(original_sets, sets), v_vol)
    where workout_id = any(v_ids) and sets is not null;

    v_n := v_n + cardinality(v_ids);
  end loop;
  return v_n;
end $$;

-- Mueve sesiones pendientes a otro día. p_moves = [{ id: <scheduled_workouts.id>, date: 'AAAA-MM-DD' }]
create or replace function public.move_sessions(p_athlete uuid, p_moves jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare m jsonb; v_date date; v_c int; v_n int := 0;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;
  if jsonb_array_length(coalesce(p_moves, '[]'::jsonb)) > 60 then raise exception 'invalid'; end if;
  for m in select * from jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) loop
    if (m->>'date') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid'; end if;
    v_date := (m->>'date')::date;
    if v_date < current_date then raise exception 'invalid'; end if;
    update public.scheduled_workouts set original_date = coalesce(original_date, date), date = v_date
    where id = (m->>'id')::uuid and athlete_id = p_athlete and status = 'planned' and date >= current_date;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
  end loop;
  return v_n;
end $$;

-- Corre todo lo pendiente desde p_from, p_days días (7 a 28) para adelante.
create or replace function public.shift_plan(p_athlete uuid, p_from date, p_days int)
returns int language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if not public.is_org_staff(public.athlete_org(p_athlete)) then raise exception 'forbidden'; end if;
  if p_from is null or p_days is null or p_days < 1 or p_days > 28 then raise exception 'invalid'; end if;
  update public.scheduled_workouts set original_date = coalesce(original_date, date), date = date + p_days
  where athlete_id = p_athlete and status = 'planned' and date >= greatest(p_from, current_date);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Vuelve a la planificación original (días, % y series) en lo que sigue pendiente.
-- Si el día original ya pasó, la sesión queda donde está (no se pierde).
create or replace function public.restore_plan(p_athlete uuid)
returns int language plpgsql security invoker set search_path = public as $$
declare v_ids uuid[]; v_n int := 0; v_c int;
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

  return v_n;
end $$;

-- ¿Cuántas sesiones pendientes tienen cambios por torneos? (para mostrar «Volver a la original»)
create or replace function public.plan_changes(p_athlete uuid)
returns int language sql stable security invoker set search_path = public as $$
  select count(*)::int
  from public.scheduled_workouts s join public.workouts w on w.id = s.workout_id
  where s.athlete_id = p_athlete and s.status = 'planned' and s.date >= current_date
    and (s.original_date is not null or w.plan_adjusted
         or exists (select 1 from public.workout_items i where i.workout_id = w.id and i.original_sets is not null))
$$;

revoke execute on function public.apply_week_plan(uuid, jsonb) from public, anon;
revoke execute on function public.move_sessions(uuid, jsonb) from public, anon;
revoke execute on function public.shift_plan(uuid, date, int) from public, anon;
revoke execute on function public.restore_plan(uuid) from public, anon;
revoke execute on function public.plan_changes(uuid) from public, anon;
grant execute on function public.apply_week_plan(uuid, jsonb) to authenticated;
grant execute on function public.move_sessions(uuid, jsonb) to authenticated;
grant execute on function public.shift_plan(uuid, date, int) to authenticated;
grant execute on function public.restore_plan(uuid) to authenticated;
grant execute on function public.plan_changes(uuid) to authenticated;
