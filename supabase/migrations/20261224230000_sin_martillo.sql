-- Manu 2026-12-24: en el gimnasio no hay martillo. Salen los dos ejercicios que lo usan y
-- entran ejercicios de antebrazo con mancuerna que ya estaban en la biblioteca.
-- Las sesiones que el alumno ya registró no se tocan; por eso los ejercicios se archivan
-- (no aparecen más en la biblioteca) en vez de borrarse.
do $$
declare
  r record;
  v_old uuid;
  v_new uuid;
begin
  for r in select * from (values
    ('Pronación y supinación con martillo', 'Antebrazos: flexión y pronosupinación'),
    ('Desviación radial y cubital con martillo', 'Flexión y extensión de muñeca con mancuerna')
  ) as t(viejo, nuevo) loop
    select id into v_old from public.exercises where org_id is null and name = r.viejo;
    select id into v_new from public.exercises where org_id is null and name = r.nuevo;
    if v_old is null then continue; end if;
    if v_new is null then raise exception 'Falta el ejercicio de reemplazo: %', r.nuevo; end if;

    update public.workout_items i set exercise_id = v_new
    where i.exercise_id = v_old and not public.workout_has_history(i.workout_id);

    update public.exercises set archived = true where id = v_old;
  end loop;
end $$;
