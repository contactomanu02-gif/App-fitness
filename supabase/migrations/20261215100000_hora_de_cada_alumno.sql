-- Cada alumno usa la hora de su lugar para decidir «hoy» (sesión de hoy, sin registrar, avisos).
-- Antes todo era hora de Argentina: un alumno en Guatemala (3 h menos) a las 22 h del lunes
-- ya veía el martes y el lunes como «no hecho».
-- La zona se toma sola del celular del alumno al abrir la app; por defecto, Argentina.
alter table public.athletes
  add column timezone text not null default 'America/Argentina/Buenos_Aires',
  add column pending_reminded_on date;

-- Zona válida (nombre IANA que conozca la base). Si no, error.
create or replace function public.valid_timezone(p_tz text) returns boolean
language sql stable set search_path = public as $$
  select p_tz is not null and length(p_tz) <= 64 and exists (select 1 from pg_timezone_names where name = p_tz)
$$;

-- El alumno guarda la zona horaria de su celular (en todas sus fichas).
create or replace function public.set_my_timezone(p_tz text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.valid_timezone(p_tz) then raise exception 'invalid_timezone'; end if;
  update public.athletes set timezone = p_tz where user_id = auth.uid() and timezone <> p_tz;
end $$;
revoke all on function public.set_my_timezone(text) from public, anon;
grant execute on function public.set_my_timezone(text) to authenticated;

-- Recordatorio de la tarde: ahora es a la hora elegida por el entrenador, pero en la hora local de cada alumno.
-- Marca a quién le toca (una vez por día local) y devuelve su fecha de hoy. Solo lo llama la app con la clave de servicio.
create or replace function public.claim_pending_reminders()
returns table (athlete_id uuid, local_date date)
language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.athletes a
     set pending_reminded_on = (now() at time zone a.timezone)::date
    from public.organizations o
   where o.id = a.org_id
     and a.status = 'active' and a.user_id is not null
     and o.pending_reminder_hour = extract(hour from now() at time zone a.timezone)
     and (a.pending_reminded_on is null or a.pending_reminded_on < (now() at time zone a.timezone)::date)
  returning a.id, a.pending_reminded_on;
end $$;
revoke all on function public.claim_pending_reminders() from public, anon, authenticated;

create or replace function public.trigger_pending_push() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text; v_token text;
begin
  if not exists (
    select 1 from public.athletes a join public.organizations o on o.id = a.org_id
    where a.status = 'active' and a.user_id is not null
      and o.pending_reminder_hour = extract(hour from now() at time zone a.timezone)
      and (a.pending_reminded_on is null or a.pending_reminded_on < (now() at time zone a.timezone)::date)
  ) then return; end if;
  select value into v_url from public.app_secrets where key = 'site_url';
  select value into v_token from public.app_secrets where key = 'daily_token';
  if v_url is null or v_token is null then return; end if;
  perform net.http_post(
    url := v_url || '/api/avisos/pendientes',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end $$;
revoke all on function public.trigger_pending_push() from public, anon, authenticated;

-- Quienes ya recibieron hoy el aviso con el sistema anterior no lo reciben de nuevo.
update public.athletes a set pending_reminded_on = o.pending_reminder_sent_on
  from public.organizations o where o.id = a.org_id and o.pending_reminder_sent_on is not null;
