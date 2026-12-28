-- Asistente con IA (odd/tasks/asistente.md S5): one row per conversation. The Edge Function writes it with the service
-- role, so the history the model reads can't be forged from the browser; each user reads and deletes only their own.
create table public.assistant_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  school_id uuid references public.schools (id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assistant_threads_user_idx on public.assistant_threads (user_id, updated_at desc);
create index assistant_threads_updated_idx on public.assistant_threads (updated_at);

alter table public.assistant_threads enable row level security;
revoke all on public.assistant_threads from anon;
revoke insert, update on public.assistant_threads from authenticated;
create policy assistant_threads_own_select on public.assistant_threads for select to authenticated using (user_id = (select auth.uid()));
create policy assistant_threads_own_delete on public.assistant_threads for delete to authenticated using (user_id = (select auth.uid()));

-- Conversations idle for 30+ days are deleted (called by the function now and then).
create or replace function public.assistant_threads_gc()
returns integer language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  delete from public.assistant_threads where updated_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.assistant_threads_gc() from public, anon, authenticated;
grant execute on function public.assistant_threads_gc() to service_role;
