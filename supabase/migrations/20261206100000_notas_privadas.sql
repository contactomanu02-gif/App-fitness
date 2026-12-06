-- =====================================================================
-- Seguridad (revisión 06/12): las «Notas privadas» de la ficha del alumno
-- («Solo las ves vos») estaban en athletes.notes, y el alumno puede leer su propia
-- fila de athletes. En la app nunca se mostraban, pero con herramientas técnicas
-- el alumno podía pedirlas. Ahora viven en una tabla aparte que solo ve el staff.
-- =====================================================================

create table public.athlete_private_notes (
  -- La clave foránea se revisa al final de la transacción: así la red de seguridad de
  -- abajo puede guardar la nota en el mismo momento en que se crea el alumno.
  athlete_id uuid primary key references public.athletes(id) on delete cascade deferrable initially deferred,
  org_id uuid not null references public.organizations(id) on delete cascade,
  notes text not null check (char_length(notes) between 1 and 4000),
  updated_at timestamptz not null default now()
);
create index athlete_private_notes_org_idx on public.athlete_private_notes(org_id);
create trigger athlete_private_notes_updated_at before update on public.athlete_private_notes
  for each row execute function public.set_updated_at();

alter table public.athlete_private_notes enable row level security;
-- Solo entrenadores de la organización del alumno. El alumno no tiene ninguna regla: no ve nada.
create policy athlete_private_notes_staff on public.athlete_private_notes for all to authenticated
  using (public.is_org_staff(org_id))
  with check (public.is_org_staff(org_id) and org_id = public.athlete_org(athlete_id));

-- Pasar las notas que ya existen y vaciar la columna vieja.
insert into public.athlete_private_notes (athlete_id, org_id, notes)
select id, org_id, left(btrim(notes), 4000) from public.athletes
where notes is not null and btrim(notes) <> ''
on conflict (athlete_id) do update set notes = excluded.notes;

update public.athletes set notes = null where notes is not null;

-- Red de seguridad: si algo vuelve a escribir athletes.notes (por ejemplo la versión
-- anterior de la app durante los minutos de la publicación), la nota se guarda en la
-- tabla privada y la columna queda vacía.
create or replace function public.athletes_move_private_notes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.notes is not null then
    if btrim(new.notes) <> '' then
      insert into public.athlete_private_notes (athlete_id, org_id, notes)
      values (new.id, new.org_id, left(btrim(new.notes), 4000))
      on conflict (athlete_id) do update set notes = excluded.notes, org_id = excluded.org_id;
    end if;
    new.notes := null;
  end if;
  return new;
end $$;
revoke all on function public.athletes_move_private_notes() from public, anon, authenticated;

create trigger athletes_move_private_notes before insert or update of notes on public.athletes
  for each row execute function public.athletes_move_private_notes();

comment on column public.athletes.notes is 'Sin uso: las notas privadas están en athlete_private_notes (solo staff).';

-- Recomendación de Supabase («Function Search Path Mutable»): fijar dónde buscan las tablas
-- estas funciones. No cambia lo que hacen. (challenge_total y schedule_date quedan igual:
-- son cálculos puros sin tablas y así la base las puede seguir optimizando.)
alter function public.athletes_guard_user_id() set search_path = public;
alter function public.injuries_set_created_by() set search_path = public;
alter function public.set_updated_at() set search_path = public;
alter function public.storage_athlete(text) set search_path = public;
alter function public.storage_org(text) set search_path = public;
