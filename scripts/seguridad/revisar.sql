-- Revisión de seguridad de la base (la usan las pruebas y el control de producción).
-- Devuelve una sola fila con la lista de problemas encontrados (vacía = todo bien).
-- Solo mira la estructura: nunca lee datos de alumnos.
select coalesce(json_agg(p order by p), '[]') as problemas from (
  -- 1) Toda tabla de la app tiene RLS (reglas de acceso por fila) activado.
  select format('Tabla sin RLS: %s', c.relname) as p
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  union all
  -- 2) Ninguna regla de acceso abierta a usuarios sin sesión.
  select format('Regla abierta sin iniciar sesión: %s.%s', tablename, policyname)
  from pg_policies
  where schemaname in ('public', 'storage') and (roles && array['anon', 'public']::name[])
  union all
  -- 3) Vistas: tienen que respetar las reglas de quien consulta.
  select format('Vista que saltea las reglas: %s', c.relname)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
    and not coalesce(c.reloptions @> array['security_invoker=true'], false)
  union all
  -- 4) Funciones con permisos elevados: ruta de búsqueda fija y cerradas a usuarios sin sesión
  --    (salvo las dos de las pantallas públicas: unirse con código e invitación).
  select format('Función con permisos elevados sin search_path fijo: %s', p.oid::regprocedure)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')
  union all
  select format('Función con permisos elevados abierta sin iniciar sesión: %s', p.oid::regprocedure)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and p.proname not in ('get_join_info', 'get_invitation')
    and has_function_privilege('anon', p.oid, 'execute')
  union all
  -- 5) Archivos (fotos, informes): ningún depósito público.
  select format('Depósito de archivos público: %s', id) from storage.buckets where public
) x;
