-- The school's cloud bucket: PRIVATE (short signed URLs only), 5 MB per file, basic document types only (no HTML,
-- SVG or executables). Who reads / uploads / deletes each object is decided by public.cloud_object_access(): only the
-- school's admins and owner, uploads only under the school's quota, registered files only after cloud_delete_file().
-- Not run by the PGlite harness (no storage schema there).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nube', 'nube', false, 5242880, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation'])
on conflict (id) do nothing;

create policy nube_select on storage.objects for select to authenticated
  using (bucket_id = 'nube' and public.cloud_object_access(name, 'read'));
create policy nube_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'nube' and public.cloud_object_access(name, 'upload'));
create policy nube_delete on storage.objects for delete to authenticated
  using (bucket_id = 'nube' and public.cloud_object_access(name, 'delete'));
-- No update policy: files are never overwritten (no upsert); a new version is a new upload.
