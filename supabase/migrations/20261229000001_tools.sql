-- Herramientas (odd/tasks/herramientas.md): saved timer routines and tournaments. Both belong to a school and are for its
-- team only (owner, admins, teachers): students, other schools and anon read nothing. Anyone on the team creates them;
-- routines are edited/deleted by their creator or an owner/admin; tournaments are edited by the whole team (results
-- get recorded by whoever is at the mat) and deleted by their creator or an owner/admin. The documents are JSON built by
-- the app (src/modules/herramientas); the database checks their shape and size.

-- 1. Timer routines -----------------------------------------------------------------------------------------------------
create table public.timer_routines (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  config jsonb not null check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 16384),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index timer_routines_school_idx on public.timer_routines (school_id, name);

-- 2. Tournaments --------------------------------------------------------------------------------------------------------
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  held_on date,
  -- {format, art_id, options, categories[], participants[], draws{categoryId: draw}}
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 1048576),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tournaments_school_idx on public.tournaments (school_id, created_at desc);

-- 3. Shared triggers: the school never changes; the creator is always the caller and never changes; updated_at ----------
create or replace function public.tools_fixed_creator()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- a signed-in user can't attribute a row to someone else (the system, without a user, keeps what it sends)
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
revoke execute on function public.tools_fixed_creator() from public, anon, authenticated;

create trigger timer_routines_school_fixed before update on public.timer_routines
  for each row execute function public.prevent_school_change();
create trigger timer_routines_creator before insert or update on public.timer_routines
  for each row execute function public.tools_fixed_creator();
create trigger timer_routines_set_updated_at before update on public.timer_routines
  for each row execute function public.set_updated_at();

create trigger tournaments_school_fixed before update on public.tournaments
  for each row execute function public.prevent_school_change();
create trigger tournaments_creator before insert or update on public.tournaments
  for each row execute function public.tools_fixed_creator();
create trigger tournaments_set_updated_at before update on public.tournaments
  for each row execute function public.set_updated_at();

-- 4. RLS ----------------------------------------------------------------------------------------------------------------
alter table public.timer_routines enable row level security;
create policy timer_routines_select on public.timer_routines for select to authenticated
  using (public.is_school_member(school_id));
create policy timer_routines_insert on public.timer_routines for insert to authenticated
  with check (public.is_school_member(school_id));
create policy timer_routines_update on public.timer_routines for update to authenticated
  using (public.is_school_member(school_id) and (created_by = auth.uid() or public.has_school_role(school_id, array['admin']::public.school_role[])))
  with check (public.is_school_member(school_id));
create policy timer_routines_delete on public.timer_routines for delete to authenticated
  using (public.is_school_member(school_id) and (created_by = auth.uid() or public.has_school_role(school_id, array['admin']::public.school_role[])));
revoke all on public.timer_routines from anon;

alter table public.tournaments enable row level security;
create policy tournaments_select on public.tournaments for select to authenticated
  using (public.is_school_member(school_id));
create policy tournaments_insert on public.tournaments for insert to authenticated
  with check (public.is_school_member(school_id));
create policy tournaments_update on public.tournaments for update to authenticated
  using (public.is_school_member(school_id))
  with check (public.is_school_member(school_id));
create policy tournaments_delete on public.tournaments for delete to authenticated
  using (public.is_school_member(school_id) and (created_by = auth.uid() or public.has_school_role(school_id, array['admin']::public.school_role[])));
revoke all on public.tournaments from anon;
