-- =====================================================================
-- Rutinas Express: rutinas cortas y opcionales (activación, movilidad, stretching…) que el alumno
-- hace cuando quiere. Reemplazan a los desafíos del mes, que dejan de mostrarse: sus tablas y lo que
-- marcaron los alumnos quedan guardados.
--
-- Son sesiones sueltas de la biblioteca (workouts) con su tipo en «express»: se editan con el mismo
-- editor. Nunca pasan por el calendario, así que no quedan pendientes ni bajan el cumplimiento.
-- =====================================================================

alter table public.workouts add column express text
  check (express is null or express in ('activacion_sin', 'activacion_con', 'movilidad', 'stretching', 'previa', 'zona_media'));
-- Solo sesiones de la biblioteca, nunca la copia de un alumno ni un día de una planificación.
alter table public.workouts add constraint workouts_express_loose
  check (express is null or (program_id is null and athlete_id is null));
create index workouts_express_idx on public.workouts(org_id) where express is not null;

-- Lo que hizo cada alumno. Guarda nombre y minutos: si la rutina se borra o cambia, el historial queda.
create table public.express_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  workout_id uuid references public.workouts(id) on delete set null,
  name text not null,
  express text not null,
  minutes smallint,
  done_on date not null,
  created_at timestamptz not null default now(),
  unique (athlete_id, workout_id, done_on)
);
create index express_logs_athlete_idx on public.express_logs(athlete_id, done_on);
create index express_logs_org_idx on public.express_logs(org_id, done_on);
create index express_logs_workout_idx on public.express_logs(workout_id);

alter table public.express_logs enable row level security;
create policy express_logs_staff_read on public.express_logs for select to authenticated using (public.is_org_staff(org_id));
create policy express_logs_self_read on public.express_logs for select to authenticated using (public.is_self_athlete(athlete_id));
-- El alumno escribe solo con log_express / undo_express.

-- ---------- el alumno puede leer las Rutinas Express de su entrenador ----------
create or replace function public.is_my_express(p_workout uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workouts w
    where w.id = p_workout and w.express is not null and public.is_org_member(w.org_id)
  );
$$;
revoke execute on function public.is_my_express(uuid) from anon, public;
grant execute on function public.is_my_express(uuid) to authenticated;

create policy workouts_express_read on public.workouts for select to authenticated
  using (express is not null and public.is_org_member(org_id));
create policy items_express_read on public.workout_items for select to authenticated
  using (public.is_my_express(workout_id));

-- ---------- «La hice» ----------
-- Una vez por día y rutina. Devuelve cuántas lleva en el mes.
create or replace function public.log_express(p_workout uuid, p_day date)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_w public.workouts;
  v_ath public.athletes;
  v_now date;
begin
  select * into v_w from public.workouts where id = p_workout and express is not null;
  if not found then raise exception 'not_found'; end if;
  select * into v_ath from public.athletes
   where org_id = v_w.org_id and user_id = auth.uid() and status = 'active' order by created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  v_now := (now() at time zone coalesce(v_ath.timezone, 'America/Argentina/Buenos_Aires'))::date;
  if p_day > v_now or p_day < v_now - 1 then raise exception 'invalid_day'; end if;
  insert into public.express_logs (org_id, athlete_id, workout_id, name, express, minutes, done_on)
  values (v_w.org_id, v_ath.id, v_w.id, v_w.name, v_w.express, v_w.est_duration_min, p_day)
  on conflict (athlete_id, workout_id, done_on) do nothing;
  return (select count(*) from public.express_logs
           where athlete_id = v_ath.id and done_on >= date_trunc('month', p_day)::date and done_on <= p_day);
end $$;

-- Saca la marca de ese día (por si se equivocó).
create or replace function public.undo_express(p_workout uuid, p_day date)
returns void language sql security definer set search_path = public as $$
  delete from public.express_logs l using public.athletes a
   where a.id = l.athlete_id and a.user_id = auth.uid() and l.workout_id = p_workout and l.done_on = p_day;
$$;
revoke execute on function public.log_express(uuid, date) from anon, public;
revoke execute on function public.undo_express(uuid, date) from anon, public;
grant execute on function public.log_express(uuid, date) to authenticated;
grant execute on function public.undo_express(uuid, date) to authenticated;

-- ---------- las 16 rutinas de arranque ----------
-- Criterio: un solo objetivo por rutina, 8 a 20 min, sin cargas pesadas ni trabajo al fallo.
-- Antes de jugar y en las activaciones, todo dinámico: el estiramiento sostenido baja la fuerza y la
-- velocidad por un rato, así que queda solo en Stretching.
create or replace function public.seed_express(p_org uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_r jsonb; v_i jsonb; v_w uuid; v_ex uuid; v_n int := 0; v_k int; v_s int := 0;
  -- [ejercicio, bloque, vueltas, repeticiones]
  v_all jsonb := $j$[
    {"t":"activacion_sin","n":"Activación general","m":10,"f":["activacion"],"g":"Para arrancar el día o entrar en calor.","i":[
      ["Gato-vaca","A",2,"8"],["Bird dog","A",2,"6 c/lado"],["Puente de glúteo unilateral","A",2,"8 c/lado"],["Sentadilla sin peso","A",2,"12"]]},
    {"t":"activacion_sin","n":"Cadera y glúteos","m":10,"f":["activacion"],"g":"Despierta la cadera después de estar sentado.","i":[
      ["Rotación de cadera 90/90","A",2,"6 c/lado"],["Patada de glúteo en cuadrupedia","A",2,"10 c/lado"],["Puente de glúteo unilateral","A",2,"8 c/lado"],["Equilibrio a una pierna con alcance","A",2,"6 c/lado"]]},
    {"t":"activacion_sin","n":"Hombros y espalda","m":8,"f":["activacion"],"g":"Postura y hombros listos para moverse.","i":[
      ["Activación escapular en pared","A",2,"12"],["Rotación torácica en cuadrupedia","A",2,"6 c/lado"],["Plancha con toque de hombros","A",2,"8 c/lado"],["Nadador boca abajo","A",2,"12"]]},

    {"t":"activacion_con","n":"Piernas con minibanda","m":10,"f":["activacion"],"g":"Glúteos encendidos antes de entrenar.","i":[
      ["Almejas con minibanda","A",2,"12 c/lado"],["Caminata lateral con minibanda (monster walk)","A",2,"10 c/lado"],["Patada de glúteo en cuadrupedia","A",2,"10 c/lado"],["Sentadilla sin peso","A",2,"12"]]},
    {"t":"activacion_con","n":"Hombros con banda","m":10,"f":["activacion"],"g":"Cuida el hombro. Banda liviana.","i":[
      ["Dislocaciones de hombro con palo","A",2,"10"],["Rotadores externos con banda","A",2,"12 c/lado"],["Press Pallof","A",2,"8 c/lado"],["Activación escapular en pared","A",2,"12"]]},
    {"t":"activacion_con","n":"Rotación con pelota","m":10,"f":["activacion","core"],"g":"Tronco y cadera rotando juntos. Pelota liviana.","i":[
      ["Rotación de torso con peso","A",3,"10 c/lado"],["Estocada frontal con rotación","A",3,"6 c/lado"],["Lanzamiento rotacional frontal a la pared","A",3,"6 c/lado"]]},

    {"t":"movilidad","n":"Movilidad de cadera","m":10,"f":["movilidad"],"g":"Cadera más suelta para girar y agacharte.","i":[
      ["Rotación de cadera 90/90","A",2,"8 c/lado"],["Rotación interna de cadera en cuadrupedia","A",2,"8 c/lado"],["World's greatest stretch","A",2,"5 c/lado"],["Sentadilla profunda con apertura","A",2,"8"]]},
    {"t":"movilidad","n":"Movilidad de espalda y hombros","m":10,"f":["movilidad"],"g":"Más giro de tronco, menos tensión arriba.","i":[
      ["Gato-vaca","A",2,"10"],["Libro abierto (open book)","A",2,"8 c/lado"],["Rotación torácica en cuadrupedia","A",2,"8 c/lado"],["Postura del niño con elevación de brazo","A",2,"8 c/lado"]]},
    {"t":"movilidad","n":"Movilidad completa","m":12,"f":["movilidad"],"g":"De los tobillos al cuello, en 12 minutos.","i":[
      ["Movilidad cervical (rotaciones)","A",1,"8 c/lado"],["Gato-vaca","A",1,"10"],["Libro abierto (open book)","A",1,"8 c/lado"],["Postura del niño con elevación de brazo","A",1,"8 c/lado"],
      ["Movilidad de tobillo en pared","B",2,"8 c/lado"],["Rotación de cadera 90/90","B",2,"6 c/lado"],["World's greatest stretch","B",2,"5 c/lado"]]},

    {"t":"stretching","n":"Stretching de piernas","m":12,"f":["movilidad"],"g":"Después de entrenar o a la noche.","i":[
      ["Estiramiento de isquiotibiales con banda","A",2,"30 s c/lado"],["Estiramiento de psoas","A",2,"30 s c/lado"],["Estiramiento de cuádriceps de pie","A",2,"30 s c/lado"],["Estiramiento de glúteo (figura 4)","A",2,"30 s c/lado"]]},
    {"t":"stretching","n":"Stretching de espalda y hombros","m":10,"f":["movilidad"],"g":"Para soltar la parte de arriba.","i":[
      ["Postura del niño","A",2,"40 s"],["Estiramiento de pecho en pared","A",2,"30 s c/lado"],["Estiramiento de hombro posterior","A",2,"30 s c/lado"],["Estiramiento del durmiente","A",2,"30 s c/lado"]]},
    {"t":"stretching","n":"Stretching completo","m":20,"f":["movilidad"],"g":"Todo el cuerpo, ideal para el día de descanso.","i":[
      ["Estiramiento de isquiotibiales con banda","A",2,"30 s c/lado"],["Estiramiento de psoas","A",2,"30 s c/lado"],["Estiramiento de glúteo (figura 4)","A",2,"30 s c/lado"],
      ["Estiramiento de aductores (mariposa)","B",2,"40 s"],["Estiramiento de pecho en pared","B",2,"30 s c/lado"],["Estiramiento de hombro posterior","B",2,"30 s c/lado"],["Postura del niño","B",2,"40 s"]]},

    {"t":"previa","n":"Antes de jugar al golf","m":10,"f":["movilidad","activacion"],"g":"Con un palo, antes de pegar la primera.","i":[
      ["Dislocaciones de hombro con palo","A",2,"8"],["Rotación con palo en postura de golf","A",2,"8 c/lado"],["Disociación de cadera y tronco","A",2,"8 c/lado"],["Sentadilla profunda con palo arriba","A",2,"8"]]},
    {"t":"previa","n":"Antes de cualquier deporte","m":8,"f":["movilidad","activacion"],"g":"Sin elementos, en la cancha o el vestuario.","i":[
      ["World's greatest stretch","A",2,"4 c/lado"],["Sentadilla sin peso","A",2,"10"],["Estocada frontal con rotación","A",2,"5 c/lado"],["Desplazamiento lateral","A",2,"10 m c/lado"]]},

    {"t":"zona_media","n":"Zona media clásica","m":8,"f":["core"],"g":"Abdominales, espinales y plancha.","i":[
      ["Abdominales cortos (crunch)","A",2,"30"],["Superman","A",2,"20"],["Plancha","A",2,"30 s"]]},
    {"t":"zona_media","n":"Zona media estable","m":10,"f":["core"],"g":"Tronco firme, espalda cuidada.","i":[
      ["Dead bug","A",2,"8 c/lado"],["Plancha lateral","A",2,"20 s c/lado"],["Bird dog","A",2,"8 c/lado"],["Superman alternado","A",2,"8 c/lado"]]}
  ]$j$;
begin
  -- Solo la primera vez: si el entrenador después cambia o borra alguna, no se vuelve a cargar.
  if exists (select 1 from public.workouts where org_id = p_org and express is not null) then return 0; end if;
  for v_r in select * from jsonb_array_elements(v_all) loop
    insert into public.workouts (org_id, name, goal, est_duration_min, focus, express, sort_order)
    values (p_org, v_r->>'n', v_r->>'g', (v_r->>'m')::smallint, array(select jsonb_array_elements_text(v_r->'f')), v_r->>'t', v_s)
    returning id into v_w;
    v_s := v_s + 1;
    v_k := 0;
    for v_i in select * from jsonb_array_elements(v_r->'i') loop
      select id into v_ex from public.exercises where org_id is null and name = v_i->>0 limit 1;
      if v_ex is null then raise exception 'Falta el ejercicio %', v_i->>0; end if;
      insert into public.workout_items (workout_id, org_id, exercise_id, sort_order, group_label, sets, reps)
      values (v_w, p_org, v_ex, v_k, v_i->>1, (v_i->>2)::smallint, v_i->>3);
      v_k := v_k + 1;
    end loop;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.seed_express(uuid) from anon, public, authenticated;

create or replace function public.org_seed_express() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_express(new.id);
  return new;
end $$;
revoke execute on function public.org_seed_express() from anon, public, authenticated;
create trigger organizations_seed_express after insert on public.organizations
  for each row execute function public.org_seed_express();

select public.seed_express(id) from public.organizations;
