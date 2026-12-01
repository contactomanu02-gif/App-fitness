-- La base usa la fecha de Argentina para «hoy» (current_date, date_trunc, etc.).
-- Antes estaba en UTC: entre las 21 y las 24 h de Argentina la base creía que ya era mañana
-- y, por ejemplo, no dejaba mover ni quitar una sesión de hoy al aprobar un modo torneo.
-- Las fechas y horas guardadas no cambian (timestamptz es absoluto); pg_cron sigue en UTC.
do $$
begin
  execute format('alter database %I set timezone to %L', current_database(), 'America/Argentina/Buenos_Aires');
end
$$;
