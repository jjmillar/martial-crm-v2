-- The school's cloud (Ajustes → Nube, odd/tasks/nube.md). Files live in the PRIVATE storage bucket "nube" (storage
-- migration next to this one) under <school_id>/<random uuid>.<ext>; this table keeps what the school sees: the
-- visible name, the folder, the real size and type (read from the stored object, never from the client).
-- Who: only the school's admins and owner (and the platform CEO), through has_school_role(..., admin). Never teachers,
-- students or anon: the files may hold personal data.
-- What changes: the name and the folder. The content is never edited. Rows are written only by the functions below.
-- Space: a quota per school (default 200 MB; the platform raises it in cloud_quotas, schools can't) counted from what
-- is really in storage, plus 5 MB per file (also enforced by the bucket).
-- The signed informed consents are not copied here: the app shows them as a fixed folder built from
-- consent_signatures (never edited or deleted), so they can't be renamed, moved or removed and use no storage.

create table public.cloud_quotas (
  school_id uuid primary key references public.schools (id) on delete cascade,
  quota_bytes bigint not null check (quota_bytes between 0 and 1099511627776)
);
alter table public.cloud_quotas enable row level security;
revoke all on public.cloud_quotas from public, anon, authenticated;
grant select, insert, update, delete on public.cloud_quotas to service_role;

create table public.cloud_folders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index cloud_folders_name_idx on public.cloud_folders (school_id, lower(btrim(name)));

create table public.cloud_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  folder_id uuid references public.cloud_folders (id) on delete set null,
  path text not null unique,
  name text not null check (length(btrim(name)) between 1 and 120),
  mime text not null,
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cloud_files_school_idx on public.cloud_files (school_id, created_at desc);
create index cloud_files_folder_idx on public.cloud_files (folder_id);

alter table public.cloud_folders enable row level security;
alter table public.cloud_files enable row level security;
create policy cloud_folders_select on public.cloud_folders for select to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy cloud_files_select on public.cloud_files for select to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]));
revoke all on public.cloud_folders, public.cloud_files from public, anon, authenticated;
grant select on public.cloud_folders, public.cloud_files to authenticated;
grant select, insert, update, delete on public.cloud_folders, public.cloud_files to service_role;

-- Allowed types (OWASP File Upload: allowlist). The bucket has the same list; the app also checks the extension and
-- the file signature before uploading.
create or replace function public.cloud_mime_ok(p_mime text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(p_mime, '') = any (array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/csv',
    'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation']);
$$;

-- <school uuid>/<uuid>.<allowed extension>: no folders, no "..", no names chosen by the user.
create or replace function public.cloud_path_ok(p_path text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(p_path, '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp|txt|csv|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp)$';
$$;

create or replace function public.cloud_quota_bytes(p_school uuid)
returns bigint language sql stable security definer set search_path = ''
as $$ select coalesce((select quota_bytes from public.cloud_quotas where school_id = p_school), 209715200::bigint); $$;

-- What the school really has in storage (registered files and uploads still being registered).
create or replace function public.cloud_used_bytes(p_school uuid)
returns bigint language plpgsql stable security definer set search_path = ''
as $$
begin
  -- plpgsql so the body is resolved at run time (the PGlite test harness has no storage schema at migration time).
  return (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
            from storage.objects o
           where o.bucket_id = 'nube' and o.name like p_school::text || '/%');
end;
$$;

create or replace function public.cloud_is_admin(p_school uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select auth.uid() is not null and p_school is not null and public.has_school_role(p_school, array['admin']::public.school_role[]); $$;

-- A clean visible name: trimmed, 1..max characters, no slashes or control characters.
create or replace function public.cloud_clean_name(p_name text, p_max integer)
returns text language plpgsql immutable set search_path = ''
as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if length(n) < 1 or length(n) > p_max or n ~ '[/\\[:cntrl:]]' then raise exception 'invalid name'; end if;
  return n;
end;
$$;

-- Storage policies: may the signed-in user read / upload / delete the object at p_name in the "nube" bucket?
create or replace function public.cloud_object_access(p_name text, p_mode text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare sid uuid;
begin
  if not public.cloud_path_ok(p_name) then return false; end if;
  sid := split_part(p_name, '/', 1)::uuid;
  if not public.cloud_is_admin(sid) then return false; end if;
  if p_mode = 'read' then return true; end if;
  if p_mode = 'upload' then
    return not exists (select 1 from public.cloud_files where path = p_name)
       and public.cloud_used_bytes(sid) < public.cloud_quota_bytes(sid);
  end if;
  -- Registered files are removed only after cloud_delete_file() (audited); this also cleans refused uploads.
  if p_mode = 'delete' then return not exists (select 1 from public.cloud_files where path = p_name); end if;
  return false;
end;
$$;

create or replace function public.cloud_usage(p_school uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.cloud_is_admin(p_school) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'used', public.cloud_used_bytes(p_school),
    'quota', public.cloud_quota_bytes(p_school),
    'files', (select count(*) from public.cloud_files where school_id = p_school));
end;
$$;

-- After uploading: registers the object with its real size and type. Refuses it over 5 MB, outside the allowlist or
-- over the school's quota (the app then removes the uploaded object).
create or replace function public.cloud_register_file(p_school uuid, p_path text, p_name text, p_folder uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  o record;
  nm text;
  new_id uuid;
begin
  if not public.cloud_is_admin(p_school) then raise exception 'not allowed'; end if;
  if not public.cloud_path_ok(p_path) or split_part(p_path, '/', 1) <> p_school::text then raise exception 'invalid path'; end if;
  nm := public.cloud_clean_name(p_name, 120);
  if p_folder is not null and not exists (select 1 from public.cloud_folders where id = p_folder and school_id = p_school) then
    raise exception 'invalid folder';
  end if;
  select (metadata ->> 'size')::bigint as size, metadata ->> 'mimetype' as mime into o
    from storage.objects where bucket_id = 'nube' and name = p_path;
  if not found then raise exception 'file not uploaded'; end if;
  if o.size is null or o.size < 1 or o.size > 5242880 then raise exception 'file too large'; end if;
  if not public.cloud_mime_ok(o.mime) then raise exception 'file type not allowed'; end if;
  if public.cloud_used_bytes(p_school) > public.cloud_quota_bytes(p_school) then raise exception 'quota exceeded'; end if;
  insert into public.cloud_files (school_id, folder_id, path, name, mime, size_bytes, uploaded_by)
  values (p_school, p_folder, p_path, nm, o.mime, o.size, auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

-- Rename and/or move (p_folder null = "Sin carpeta").
create or replace function public.cloud_update_file(p_id uuid, p_name text, p_folder uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare f public.cloud_files;
begin
  select * into f from public.cloud_files where id = p_id;
  if not found or not public.cloud_is_admin(f.school_id) then raise exception 'not allowed'; end if;
  if p_folder is not null and not exists (select 1 from public.cloud_folders where id = p_folder and school_id = f.school_id) then
    raise exception 'invalid folder';
  end if;
  update public.cloud_files set name = public.cloud_clean_name(p_name, 120), folder_id = p_folder, updated_at = now() where id = p_id;
end;
$$;

-- Deletes the row (audited) and returns the storage path, which the app then removes from the bucket.
create or replace function public.cloud_delete_file(p_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare f public.cloud_files;
begin
  select * into f from public.cloud_files where id = p_id;
  if not found or not public.cloud_is_admin(f.school_id) then raise exception 'not allowed'; end if;
  delete from public.cloud_files where id = p_id;
  perform public.audit(f.school_id, 'cloud_file_deleted', 'cloud_file', f.id,
    jsonb_build_object('name', f.name, 'size', f.size_bytes, 'mime', f.mime));
  return f.path;
end;
$$;

-- Create (p_id null) or rename a folder. "Consentimientos firmados" is the app's fixed folder: reserved.
create or replace function public.cloud_save_folder(p_school uuid, p_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  nm text;
  fid uuid;
begin
  if not public.cloud_is_admin(p_school) then raise exception 'not allowed'; end if;
  nm := public.cloud_clean_name(p_name, 60);
  if lower(nm) in ('consentimientos firmados', 'sin carpeta') then raise exception 'reserved name'; end if;
  if exists (select 1 from public.cloud_folders where school_id = p_school and lower(btrim(name)) = lower(nm) and id is distinct from p_id) then
    raise exception 'folder exists';
  end if;
  if p_id is null then
    if (select count(*) from public.cloud_folders where school_id = p_school) >= 100 then raise exception 'too many folders'; end if;
    insert into public.cloud_folders (school_id, name) values (p_school, nm) returning id into fid;
  else
    update public.cloud_folders set name = nm where id = p_id and school_id = p_school returning id into fid;
    if fid is null then raise exception 'not allowed'; end if;
  end if;
  return fid;
end;
$$;

-- Deletes a folder; its files stay, in "Sin carpeta".
create or replace function public.cloud_delete_folder(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare fo public.cloud_folders;
begin
  select * into fo from public.cloud_folders where id = p_id;
  if not found or not public.cloud_is_admin(fo.school_id) then raise exception 'not allowed'; end if;
  delete from public.cloud_folders where id = p_id;
  perform public.audit(fo.school_id, 'cloud_folder_deleted', 'cloud_folder', fo.id, jsonb_build_object('name', fo.name));
end;
$$;

revoke execute on function public.cloud_mime_ok(text), public.cloud_path_ok(text), public.cloud_quota_bytes(uuid),
  public.cloud_used_bytes(uuid), public.cloud_is_admin(uuid), public.cloud_clean_name(text, integer),
  public.cloud_object_access(text, text), public.cloud_usage(uuid), public.cloud_register_file(uuid, text, text, uuid),
  public.cloud_update_file(uuid, text, uuid), public.cloud_delete_file(uuid), public.cloud_save_folder(uuid, uuid, text),
  public.cloud_delete_folder(uuid) from public, anon, authenticated;
grant execute on function public.cloud_object_access(text, text), public.cloud_usage(uuid),
  public.cloud_register_file(uuid, text, text, uuid), public.cloud_update_file(uuid, text, uuid),
  public.cloud_delete_file(uuid), public.cloud_save_folder(uuid, uuid, text), public.cloud_delete_folder(uuid) to authenticated;
