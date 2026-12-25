-- Accesos más estrictos:
-- 1) El acceso del alumno depende de que su ficha esté activa. Al archivarla deja de ver y cargar
--    datos (no se borra nada); al reactivarla vuelve a tener todo.
-- 2) Crear un espacio de entrenador exige que el registro de entrenadores esté abierto en la base
--    (app_secrets.coach_signup = 'true'). Sin esa clave, está cerrado.
-- 3) Una ficha cargada antes por el entrenador se vincula solo con la invitación personal.

CREATE OR REPLACE FUNCTION public.is_self_athlete(p_athlete uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.athletes a where a.id = p_athlete and a.user_id = auth.uid() and a.status = 'active');
$function$;

CREATE OR REPLACE FUNCTION public.is_program_athlete(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.programs pr join public.athletes a on a.id = pr.athlete_id
    where pr.id = p and a.user_id = auth.uid() and a.status = 'active' and pr.status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org and m.user_id = auth.uid()
      and (m.role in ('owner', 'coach') or exists (
        select 1 from public.athletes a where a.org_id = p_org and a.user_id = auth.uid() and a.status = 'active'
      ))
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_athlete_photo(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.athletes a
    where a.id = public.storage_athlete(p_name)
      and a.org_id = public.storage_org(p_name)
      and ((a.user_id = auth.uid() and a.status = 'active') or public.is_org_staff(a.org_id))
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_athlete_photo(p_athlete uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ath public.athletes;
  v_old text;
begin
  select * into v_ath from public.athletes where id = p_athlete;
  if not found or not coalesce((v_ath.user_id = auth.uid() and v_ath.status = 'active') or public.is_org_staff(v_ath.org_id), false) then
    raise exception 'forbidden';
  end if;
  if p_path is not null then
    if p_path not like v_ath.org_id::text || '/' || v_ath.id::text || '/%' then
      raise exception 'invalid_path';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'athlete-photos' and o.name = p_path) then
      raise exception 'missing_file';
    end if;
  end if;
  v_old := v_ath.photo_path;
  update public.athletes set photo_path = p_path where id = p_athlete;
  return v_old;
end $function$;

CREATE OR REPLACE FUNCTION public.save_my_lifts(p_athlete uuid, p_month date, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ath public.athletes;
  v_item jsonb;
  v_text text := '';
  v_names jsonb := '{"sentadilla":"Sentadilla","press_banca":"Press de banca","jalon_pecho":"Jalón al pecho"}';
  v_now date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  select * into v_ath from public.athletes where id = p_athlete and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'forbidden'; end if;
  -- Solo el mes en curso (o el anterior, por si cambia el mes de noche).
  if p_month <> date_trunc('month', v_now)::date and p_month <> (date_trunc('month', v_now) - interval '1 month')::date then
    raise exception 'invalid_month';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'empty'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.lift_records (org_id, athlete_id, month, lift, weight_kg, reps, created_by)
    values (v_ath.org_id, v_ath.id, p_month, v_item->>'lift', (v_item->>'weight_kg')::numeric, (v_item->>'reps')::smallint, auth.uid())
    on conflict (athlete_id, month, lift) do update set weight_kg = excluded.weight_kg, reps = excluded.reps, created_by = excluded.created_by;
    v_text := v_text || case when v_text = '' then '' else ', ' end
      || coalesce(v_names->>(v_item->>'lift'), v_item->>'lift') || ' ' || replace((v_item->>'weight_kg'), '.', ',') || ' kg x' || (v_item->>'reps');
  end loop;
  delete from public.alerts where athlete_id = v_ath.id and kind = 'lifts' and read_at is null;
  insert into public.alerts (org_id, athlete_id, kind, message)
  values (v_ath.org_id, v_ath.id, 'lifts',
          format('%s cargó sus pesos del mes: %s.', trim(v_ath.first_name || ' ' || coalesce(v_ath.last_name, '')), v_text));
end $function$;

CREATE OR REPLACE FUNCTION public.undo_challenge(p_challenge uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid;
begin
  select l.id into v_id from public.challenge_logs l
  join public.athletes a on a.id = l.athlete_id and a.user_id = auth.uid() and a.status = 'active'
  where l.challenge_id = p_challenge order by l.done_on desc, l.created_at desc limit 1;
  if v_id is null then return; end if;
  delete from public.challenge_logs where id = v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.undo_express(p_workout uuid, p_day date)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  delete from public.express_logs l using public.athletes a
   where a.id = l.athlete_id and a.user_id = auth.uid() and a.status = 'active' and l.workout_id = p_workout and l.done_on = p_day;
$function$;

CREATE OR REPLACE FUNCTION public.create_organization(p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_secrets where key = 'coach_signup' and value = 'true') then
    raise exception 'coach_signup_closed';
  end if;
  if exists (select 1 from public.memberships where user_id = auth.uid() and role = 'owner') then
    raise exception 'already_owner';
  end if;
  insert into public.organizations (name, created_by) values (trim(p_name), auth.uid()) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  return v_org;
end $function$;

CREATE OR REPLACE FUNCTION public.join_with_code(p_code text, p_data jsonb, p_sport_values jsonb DEFAULT '{}'::jsonb, p_injuries jsonb DEFAULT '[]'::jsonb, p_competitions jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_org uuid;
  v_email text;
  v_ath uuid;
  v_sport uuid := nullif(p_data->>'sport_id', '')::uuid;
  i jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select id into v_org from public.organizations where join_code = upper(trim(p_code));
  if v_org is null then raise exception 'invalid_code'; end if;
  if exists (select 1 from public.memberships where org_id = v_org and user_id = auth.uid() and role in ('owner', 'coach')) then
    raise exception 'is_staff';
  end if;
  if exists (select 1 from public.athletes where org_id = v_org and user_id = auth.uid()) then raise exception 'already_member'; end if;
  if v_sport is not null and not exists (select 1 from public.sports where id = v_sport and (org_id is null or org_id = v_org)) then
    v_sport := null;
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();

  -- Si el entrenador ya lo había cargado con ese email, entra con su invitación personal.
  if exists (select 1 from public.athletes where org_id = v_org and lower(email) = v_email and user_id is null) then
    raise exception 'needs_invitation';
  end if;
  insert into public.athletes (org_id, user_id, first_name, email, self_registered)
  values (v_org, auth.uid(), coalesce(nullif(trim(p_data->>'first_name'), ''), 'Alumno'), v_email, true)
  returning id into v_ath;

  update public.athletes set
    first_name = coalesce(nullif(trim(p_data->>'first_name'), ''), first_name),
    last_name = coalesce(nullif(trim(p_data->>'last_name'), ''), last_name),
    phone = coalesce(nullif(trim(p_data->>'phone'), ''), phone),
    birth_date = coalesce(nullif(p_data->>'birth_date', '')::date, birth_date),
    sex = coalesce(nullif(p_data->>'sex', ''), sex),
    height_cm = coalesce(nullif(p_data->>'height_cm', '')::numeric, height_cm),
    weight_kg = coalesce(nullif(p_data->>'weight_kg', '')::numeric, weight_kg),
    sport_id = coalesce(v_sport, sport_id),
    level = coalesce(nullif(p_data->>'level', ''), level),
    goals = coalesce(nullif(trim(p_data->>'goals'), ''), goals),
    training_days = case when jsonb_array_length(coalesce(p_data->'training_days', '[]')) > 0
      then array(select jsonb_array_elements_text(p_data->'training_days')) else training_days end,
    sessions_per_week = coalesce(nullif(p_data->>'sessions_per_week', '')::smallint, sessions_per_week)
  where id = v_ath;

  if v_sport is not null and p_sport_values is not null and p_sport_values <> '{}'::jsonb then
    insert into public.athlete_sport_profiles (athlete_id, sport_id, values) values (v_ath, v_sport, p_sport_values)
    on conflict (athlete_id, sport_id) do update set values = excluded.values;
  end if;

  for i in select * from jsonb_array_elements(coalesce(p_injuries, '[]'::jsonb)) loop
    if nullif(trim(i->>'body_area'), '') is not null then
      insert into public.injuries (org_id, athlete_id, body_area, description, severity, status, created_by)
      values (v_org, v_ath, left(trim(i->>'body_area'), 80), nullif(left(trim(i->>'description'), 2000), ''),
              case when i->>'severity' in ('leve', 'moderada', 'grave') then i->>'severity' else 'leve' end, 'activa', auth.uid());
    end if;
  end loop;

  -- Próximas competencias (calendario competitivo)
  for i in select * from jsonb_array_elements(coalesce(p_competitions, '[]'::jsonb)) loop
    if nullif(trim(i->>'title'), '') is not null and (i->>'start_date') ~ '^\d{4}-\d{2}-\d{2}$' then
      insert into public.calendar_events (org_id, athlete_id, kind, title, start_date, end_date, location, importance, created_by)
      values (v_org, v_ath, 'torneo', left(trim(i->>'title'), 120), (i->>'start_date')::date,
              greatest((i->>'start_date')::date, least(coalesce(nullif(i->>'end_date', '')::date, (i->>'start_date')::date), (i->>'start_date')::date + 60)),
              nullif(left(trim(coalesce(i->>'location', '')), 120), ''),
              case when (i->>'importance') ~ '^[1-5]$' then (i->>'importance')::smallint else 3 end,
              auth.uid());
    end if;
  end loop;

  insert into public.memberships (org_id, user_id, role) values (v_org, auth.uid(), 'athlete') on conflict do nothing;
  return v_ath;
end $function$;

-- La usa el servidor antes de crear la cuenta, para avisar en el primer paso del registro.
create or replace function public.join_needs_invitation(p_code text, p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.athletes a join public.organizations o on o.id = a.org_id
    where o.join_code = upper(trim(p_code)) and lower(a.email) = lower(trim(p_email)) and a.user_id is null
  );
$$;
revoke execute on function public.join_needs_invitation(text, text) from public, anon, authenticated;
grant execute on function public.join_needs_invitation(text, text) to service_role;

revoke execute on function public.is_self_athlete(uuid) from anon, public;
revoke execute on function public.is_program_athlete(uuid) from anon, public;
revoke execute on function public.is_org_member(uuid) from anon, public;
revoke execute on function public.can_manage_athlete_photo(text) from anon, public;
revoke execute on function public.set_athlete_photo(uuid, text) from anon, public;
revoke execute on function public.save_my_lifts(uuid, date, jsonb) from anon, public;
revoke execute on function public.undo_challenge(uuid) from anon, public;
revoke execute on function public.undo_express(uuid, date) from anon, public;
revoke execute on function public.create_organization(text) from anon, public;
revoke execute on function public.join_with_code(text, jsonb, jsonb, jsonb, jsonb) from anon, public;
