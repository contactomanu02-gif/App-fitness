-- =====================================================================
-- Entrada en calor según el tipo de sesión (pedido de Manu, 30/11):
-- sentadillas y estocadas sin peso SOLO en sesiones full body o de tren
-- inferior. Las sesiones de solo tren superior llevan una entrada en calor
-- de tren superior (hombros, escápulas, manguito rotador y columna torácica).
-- El bloque de zona media (A) no se toca.
--
-- public.adapt_warmup(sesión) cambia el bloque B de una sesión cuando:
--   * el bloque B es la entrada en calor de piernas (tiene «Sentadilla sin peso»),
--   * el trabajo principal (bloques C en adelante) no tiene ningún ejercicio de
--     piernas (cuádriceps, isquiotibiales, glúteos, aductores, gemelos o cuerpo
--     completo). No cuentan como piernas los de zona media (categoría core) ni los
--     lanzamientos con pelota medicinal (son tren superior y rotación),
--   * y la sesión no tiene historial del alumno (nunca se toca lo ya entrenado).
-- Se aplica ahora a toda la biblioteca y a las sesiones asignadas pendientes,
-- y el generador de rutinas la vuelve a llamar después de cada carga.
-- =====================================================================

create or replace function public.adapt_warmup(p_workout uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_legs constant text[] := array['Cuádriceps','Isquiotibiales','Glúteos','Aductores','Pantorrillas','Cuerpo completo','Flexores de cadera'];
  v_upper_mob constant text[] := array['Columna torácica','Hombros','Espalda alta','Pectorales','Dorsales','Manguito rotador'];
  v_org uuid;
  v_item record;
  v_pick record;
  v_changed boolean := false;
begin
  select org_id into v_org from public.workouts where id = p_workout;
  if v_org is null or public.workout_has_history(p_workout) then return false; end if;

  -- ¿Entrada en calor de piernas en el bloque B?
  if not exists (
    select 1 from public.workout_items i join public.exercises e on e.id = i.exercise_id
    where i.workout_id = p_workout and i.group_label = 'B' and lower(e.name) = 'sentadilla sin peso'
  ) then return false; end if;

  -- ¿Hay trabajo principal y es todo de tren superior?
  if not exists (
    select 1 from public.workout_items i join public.exercises e on e.id = i.exercise_id
    where i.workout_id = p_workout and coalesce(i.group_label, 'Z') not in ('A', 'B') and e.category <> 'core'
  ) then return false; end if;
  if exists (
    select 1 from public.workout_items i join public.exercises e on e.id = i.exercise_id
    where i.workout_id = p_workout and coalesce(i.group_label, 'Z') not in ('A', 'B')
      and e.category <> 'core'
      and not ('Pelota medicinal' = any (e.equipment))
      and e.muscle_groups && v_legs
  ) then return false; end if;

  -- Cambiar cada ejercicio de piernas del bloque B por uno de tren superior
  -- que la sesión todavía no tenga (sin repetir ejercicios).
  for v_item in
    select i.id, e.name, e.category, e.muscle_groups
    from public.workout_items i join public.exercises e on e.id = i.exercise_id
    where i.workout_id = p_workout and i.group_label = 'B'
    order by i.sort_order, i.id
  loop
    if lower(v_item.name) in ('sentadilla sin peso', 'estocada frontal', 'estocada lateral') then
      select e.id, c.reps into v_pick
      from (values (1, 'Dislocaciones de hombro con palo', '10'),
                   (2, 'Activación escapular en pared', '10'),
                   (3, 'Rotadores externos con banda', '12 c/lado'),
                   (4, 'Flexiones inclinadas', '10'),
                   (5, 'Rotación torácica en cuadrupedia', '6 c/lado')) as c(ord, name, reps)
      join public.exercises e on lower(e.name) = lower(c.name) and e.org_id is null and not e.archived
      where not exists (select 1 from public.workout_items x where x.workout_id = p_workout and x.exercise_id = e.id)
      order by c.ord limit 1;
    elsif v_item.category = 'movilidad' and (v_item.muscle_groups && (v_legs || array['Tobillo'])
          or ('Cadera' = any (v_item.muscle_groups) and not v_item.muscle_groups && v_upper_mob)) then
      -- movilidad de cadera o tobillo → movilidad de columna torácica
      select e.id, c.reps into v_pick
      from (values (1, 'Libro abierto (open book)', '6 c/lado'),
                   (2, 'Rotación torácica en cuadrupedia', '6 c/lado'),
                   (3, 'Gato-vaca', '8')) as c(ord, name, reps)
      join public.exercises e on lower(e.name) = lower(c.name) and e.org_id is null and not e.archived
      where not exists (select 1 from public.workout_items x where x.workout_id = p_workout and x.exercise_id = e.id)
      order by c.ord limit 1;
    else
      continue;
    end if;
    if v_pick.id is not null then
      update public.workout_items set exercise_id = v_pick.id, reps = v_pick.reps, notes = null, load = null
      where id = v_item.id;
      v_changed := true;
    end if;
  end loop;
  return v_changed;
end $$;

-- Solo la base (migraciones y cargas del generador); nunca desde la app.
revoke all on function public.adapt_warmup(uuid) from public, anon, authenticated;
grant execute on function public.adapt_warmup(uuid) to service_role;

-- Aplicarlo ahora: biblioteca (sesiones sueltas y planificaciones) y sesiones
-- asignadas que el alumno todavía no hizo.
do $$
declare v_n int;
begin
  select count(*) filter (where public.adapt_warmup(w.id)) into v_n from public.workouts w;
  raise notice 'sesiones con entrada en calor de tren superior: %', v_n;
end $$;
