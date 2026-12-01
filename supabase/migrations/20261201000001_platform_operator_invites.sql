-- Invited platform operators (odd/tasks/operadores.md). The platform owner (root operator) invites other admins of
-- the console by email; nothing is public. Only root lists or removes operators; invited operators run the console
-- (is_platform_operator) but never manage the team. The invitation itself runs in the Edge Function
-- `platform-operators` with the service role after checking is_platform_root() with the caller's token.
-- Every invitation and removal is logged (OWASP A09).

-- 1. Who is root -------------------------------------------------------------------------------------------------
alter table public.platform_operators
  add column is_root boolean not null default false,
  add column invited_by uuid references auth.users (id) on delete set null;

-- Every operator that exists today was created by hand by the owner (martialroot): they are root.
update public.platform_operators set is_root = true;

-- Root operator with a two-step-verified session.
create or replace function public.is_platform_root()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.platform_operators where user_id = auth.uid() and is_root)
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function public.platform_whoami()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'operator', exists (select 1 from public.platform_operators where user_id = auth.uid()),
    'username', (select username from public.platform_operators where user_id = auth.uid()),
    'root', coalesce((select is_root from public.platform_operators where user_id = auth.uid()), false),
    'verified', coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );
$$;

-- 2. Audit log ---------------------------------------------------------------------------------------------------
create table public.platform_operator_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid references auth.users (id) on delete set null,
  action text not null check (action in ('invitado', 'quitado')),
  username text not null,
  email text
);
alter table public.platform_operator_events enable row level security;
-- No policies: written by the service role (invitation) and by platform_remove_operator (security definer).
revoke all on public.platform_operator_events from public, anon, authenticated;
grant select, insert on public.platform_operator_events to service_role;

-- 3. List and remove (root only) ---------------------------------------------------------------------------------
create or replace function public.platform_operators_list()
returns table (user_id uuid, username text, email text, is_root boolean, invited_by text, created_at timestamptz,
               last_sign_in_at timestamptz, pending boolean, mfa boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_root() then raise exception 'not allowed'; end if;
  return query
    select o.user_id, o.username,
           -- the owner's username account has a reserved, mail-less address: don't show it
           case when u.email like '%@plataforma.martialcrm.invalid' then null else u.email::text end,
           o.is_root, inv.username, o.created_at, u.last_sign_in_at,
           u.last_sign_in_at is null,
           exists (select 1 from auth.mfa_factors f where f.user_id = o.user_id and f.status::text = 'verified')
      from public.platform_operators o
      join auth.users u on u.id = o.user_id
      left join public.platform_operators inv on inv.user_id = o.invited_by
     order by o.is_root desc, o.created_at;
end;
$$;

-- Removes a non-root operator. Access ends at once (every platform call checks the table). Returns whether the
-- account has no other role, so the Edge Function may delete the Auth user too.
create or replace function public.platform_remove_operator(p_user uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_root boolean;
  v_email text;
begin
  if not public.is_platform_root() then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'cannot remove yourself'; end if;
  select username, is_root into v_name, v_root from public.platform_operators where user_id = p_user;
  if v_name is null then raise exception 'not an operator'; end if;
  if v_root then raise exception 'cannot remove the owner'; end if;
  select email into v_email from auth.users where id = p_user;
  delete from public.platform_operators where user_id = p_user;
  insert into public.platform_operator_events (actor, action, username, email) values (auth.uid(), 'quitado', v_name, v_email);
  return jsonb_build_object(
    'username', v_name,
    'delete_account', not exists (select 1 from public.owners where user_id = p_user)
                  and not exists (select 1 from public.school_members where user_id = p_user)
                  and not exists (select 1 from public.students where user_id = p_user)
  );
end;
$$;

-- 4. Grants ------------------------------------------------------------------------------------------------------
revoke execute on function public.is_platform_root(), public.platform_whoami(), public.platform_operators_list(),
  public.platform_remove_operator(uuid) from public, anon;
grant execute on function public.is_platform_root(), public.platform_whoami(), public.platform_operators_list(),
  public.platform_remove_operator(uuid) to authenticated;
-- The operator table stays read-own-row only; writes only through the service role.
revoke insert, update, delete on public.platform_operators from public, anon, authenticated;
grant select, insert on public.platform_operators to service_role;
