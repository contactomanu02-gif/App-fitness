-- =====================================================================
-- Test de máximos (1RM): el entrenador toma el test en el gimnasio y carga
-- kilos x repeticiones de cada ejercicio básico. Con 1 repetición es el
-- máximo real; con 2 a 10 se estima con la calculadora de RM (Wathan, la
-- misma que usa la app). De ahí salen los kilos de cada % en las sesiones.
-- El alumno puede leer sus resultados (la app los usa para sugerirle los
-- kilos), pero solo el staff los carga, cambia o borra.
-- =====================================================================

create table public.max_tests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  tested_on date not null default current_date,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index max_tests_athlete_idx on public.max_tests(athlete_id, tested_on desc);
create trigger max_tests_updated_at before update on public.max_tests
  for each row execute function public.set_updated_at();

create table public.max_test_results (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  test_id uuid not null references public.max_tests(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  weight_kg numeric(5,1) not null check (weight_kg > 0 and weight_kg <= 500),
  reps smallint not null check (reps between 1 and 10),
  est_max_kg numeric(6,1) not null check (est_max_kg > 0 and est_max_kg <= 1000),
  unique (test_id, exercise_id)
);
create index max_test_results_athlete_idx on public.max_test_results(athlete_id);
create index max_test_results_test_idx on public.max_test_results(test_id);

alter table public.max_tests enable row level security;
alter table public.max_test_results enable row level security;
create policy max_tests_staff on public.max_tests for all to authenticated
  using (public.is_org_staff(org_id)) with check (public.is_org_staff(org_id));
create policy max_tests_self_read on public.max_tests for select to authenticated
  using (public.is_self_athlete(athlete_id));
create policy max_test_results_staff on public.max_test_results for all to authenticated
  using (public.is_org_staff(org_id)) with check (public.is_org_staff(org_id));
create policy max_test_results_self_read on public.max_test_results for select to authenticated
  using (public.is_self_athlete(athlete_id));

-- Calculadora de RM (Wathan 1994), igual que estimated1RM en src/lib/progress.ts.
create or replace function public.wathan_1rm(p_kg numeric, p_reps int)
returns numeric language sql immutable set search_path = public as $$
  select case when p_reps <= 1 then round(p_kg, 1)
    else round((100 * p_kg / (48.8 + 53.8 * exp(-0.075 * p_reps)))::numeric, 1) end
$$;

-- Guarda un test completo (nuevo o existente). p_results: [{exercise_id, weight_kg, reps}]
-- El máximo se calcula acá, no lo manda el navegador.
create or replace function public.save_max_test(p_test uuid, p_athlete uuid, p_date date, p_notes text, p_results jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_org uuid; v_id uuid := p_test; r jsonb; v_ex uuid; v_kg numeric; v_reps int;
begin
  select org_id into v_org from public.athletes where id = p_athlete;
  if v_org is null or not public.is_org_staff(v_org) then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) = 0 or jsonb_array_length(p_results) > 40 then
    raise exception 'invalid_results';
  end if;
  if p_date is null or p_date > current_date + 1 or p_date < date '2000-01-01' then raise exception 'invalid_date'; end if;
  if v_id is null then
    insert into public.max_tests (org_id, athlete_id, tested_on, notes)
    values (v_org, p_athlete, p_date, nullif(trim(p_notes), ''))
    returning id into v_id;
  else
    update public.max_tests set tested_on = p_date, notes = nullif(trim(p_notes), '')
    where id = v_id and athlete_id = p_athlete;
    if not found then raise exception 'not_found'; end if;
    delete from public.max_test_results where test_id = v_id;
  end if;
  for r in select * from jsonb_array_elements(p_results) loop
    v_ex := (r->>'exercise_id')::uuid;
    -- Solo ejercicios del catálogo general o propios de este espacio.
    if not exists (select 1 from public.exercises where id = v_ex and (org_id is null or org_id = v_org)) then
      raise exception 'invalid_exercise';
    end if;
    v_kg := round((r->>'weight_kg')::numeric, 1);
    v_reps := (r->>'reps')::int;
    insert into public.max_test_results (org_id, test_id, athlete_id, exercise_id, weight_kg, reps, est_max_kg)
    values (v_org, v_id, p_athlete, v_ex, v_kg, v_reps, public.wathan_1rm(v_kg, v_reps))
    on conflict (test_id, exercise_id) do update
      set weight_kg = excluded.weight_kg, reps = excluded.reps, est_max_kg = excluded.est_max_kg;
  end loop;
  return v_id;
end $$;

revoke execute on function public.save_max_test(uuid, uuid, date, text, jsonb) from anon, public;
grant execute on function public.save_max_test(uuid, uuid, date, text, jsonb) to authenticated;
