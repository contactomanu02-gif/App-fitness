-- Optimización y seguridad (revisión general 30/11). No cambia datos ni lo que ve cada usuario.

-- 1) Reglas de acceso más eficientes: auth.uid() se calcula una sola vez por consulta
--    (y no fila por fila). Mismo resultado, recomendación de Supabase "auth_rls_initplan".
alter policy push_own_select on public.push_subscriptions using (user_id = (select auth.uid()));
alter policy push_own_delete on public.push_subscriptions using (user_id = (select auth.uid()));
alter policy profiles_update on public.profiles
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy profiles_select on public.profiles using (
  id = (select auth.uid()) or exists (
    select 1 from public.memberships mine join public.memberships theirs on theirs.org_id = mine.org_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = profiles.id
      and (mine.role in ('owner', 'coach') or theirs.role in ('owner', 'coach'))
  )
);
alter policy memberships_select on public.memberships
  using (user_id = (select auth.uid()) or public.is_org_staff(org_id));
alter policy athletes_select on public.athletes
  using (public.is_org_staff(org_id) or user_id = (select auth.uid()));
alter policy events_athlete_insert on public.calendar_events
  with check (public.is_self_athlete(athlete_id) and created_by = (select auth.uid()));
alter policy events_athlete_update on public.calendar_events
  using (public.is_self_athlete(athlete_id) and created_by = (select auth.uid()))
  with check (public.is_self_athlete(athlete_id) and created_by = (select auth.uid()));
alter policy events_athlete_delete on public.calendar_events
  using (public.is_self_athlete(athlete_id) and created_by = (select auth.uid()));

-- 2) Índices para búsquedas que hoy recorren la tabla entera (crecen con los años de historial).
create index if not exists athletes_user_idx on public.athletes(user_id) where user_id is not null;
create index if not exists set_logs_item_idx on public.set_logs(workout_item_id);
create index if not exists workout_items_exercise_idx on public.workout_items(exercise_id);
create index if not exists scheduled_program_idx on public.scheduled_workouts(program_id) where program_id is not null;
create index if not exists group_members_athlete_idx on public.group_members(athlete_id);

-- 3) Seguridad: las funciones internas con permisos elevados no se pueden llamar sin iniciar sesión.
--    (Las de las pantallas públicas, unirse con código e invitación, siguen abiertas.)
--    Las reglas de acceso y los disparadores siguen funcionando igual: solo aplican a usuarios con sesión.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname not in ('get_join_info', 'get_invitation')
  loop
    -- Igual que las demás funciones del proyecto: los usuarios con sesión conservan su permiso directo.
    execute format('revoke execute on function %s from anon, public', f.sig);
  end loop;
end $$;
