-- Manu 2026-12-24: fuera «Pronación y supinación con martillo» (en el gimnasio no hay martillo).
-- Se reemplaza por el mismo gesto con mancuerna. Las sesiones que el alumno ya registró no se tocan;
-- por eso el ejercicio se archiva (no aparece más en la biblioteca) en vez de borrarse.
do $$
declare
  v_old uuid;
  v_new uuid;
begin
  select id into v_old from public.exercises where org_id is null and name = 'Pronación y supinación con martillo';
  select id into v_new from public.exercises where org_id is null and name = 'Antebrazos: flexión y pronosupinación';
  if v_old is null then return; end if;
  if v_new is null then raise exception 'Falta el ejercicio de reemplazo'; end if;

  update public.workout_items i set exercise_id = v_new
  where i.exercise_id = v_old and not public.workout_has_history(i.workout_id);

  update public.exercises set archived = true where id = v_old;
end $$;
