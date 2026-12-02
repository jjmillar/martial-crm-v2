-- Informed consents (odd/tasks/consentimientos.md). A participant (or, if under 18, their father, mother or legal
-- representative) signs the school's informed consent with a simple electronic signature (Ley 19.799): the
-- accepted text version, identification, a drawn signature, date, IP and browser. Signed:
--   * when booking a trial class on the landing page (anon, inside book_trial),
--   * when creating a student account on the landing page (account-signup Edge Function, service role),
--   * when a guardian asks for a child (request_child),
--   * later from the portal for students who have none yet (sign_student_consent).
-- Security: rows are written only by these security-definer functions and never edited or deleted (evidence);
-- health notes are sensitive data (Ley 21.719): only the school's admins and the signer/student read them.

-- Must match CONSENT_VERSION in src/legal/consent.tsx. A new text = a new version (new migration).
create or replace function public.current_consent_version()
returns text language sql immutable set search_path = ''
as $$ select '2026-12-02'::text $$;

create type public.consent_kind as enum ('prueba', 'alumno');
create type public.consent_relation as enum ('titular', 'madre', 'padre', 'representante');

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  kind public.consent_kind not null,
  version text not null,
  student_id uuid references public.students (id) on delete set null,
  trial_booking_id uuid references public.trial_bookings (id) on delete cascade,
  account_request_id uuid references public.account_requests (id) on delete set null,
  child_request_id uuid references public.child_requests (id) on delete set null,
  participant_name text not null check (length(btrim(participant_name)) between 2 and 160),
  participant_rut text,
  participant_birth date not null check (participant_birth >= '1900-01-01'),
  minor boolean not null,
  signer_name text not null check (length(btrim(signer_name)) between 3 and 160),
  signer_rut text not null constraint consents_signer_rut_valid check (public.rut_is_valid(signer_rut)),
  signer_relation public.consent_relation not null,
  signer_user_id uuid references auth.users (id) on delete set null,
  emergency_name text not null check (length(btrim(emergency_name)) between 2 and 120),
  emergency_phone text not null check (length(emergency_phone) <= 30 and length(regexp_replace(emergency_phone, '\D', '', 'g')) >= 8),
  health_notes text check (health_notes is null or length(health_notes) <= 1000),
  image_ok boolean not null default false,
  signature text not null check (signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' and length(signature) <= 300000),
  ip text,
  user_agent text,
  signed_at timestamptz not null default now(),
  -- a minor is always signed by a parent or legal representative; an adult signs for themselves
  constraint consents_signer_matches_age check (minor = (signer_relation <> 'titular'))
);
create index consents_school_idx on public.consents (school_id, signed_at desc);
create index consents_student_idx on public.consents (student_id, signed_at desc);
create index consents_trial_idx on public.consents (trial_booking_id);

alter table public.consents enable row level security;
create policy consents_select on public.consents for select to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[])
         or signer_user_id = auth.uid()
         or student_id in (select public.my_student_ids()));
revoke all on public.consents from public, anon, authenticated;
grant select on public.consents to authenticated;
grant select on public.consents to service_role;

-- Internal: validates and stores one consent. Called only by the functions below (no grants).
create or replace function public.record_consent(
  p_school uuid, p_kind public.consent_kind, p_participant text, p_participant_rut text, p_birth date, p_c jsonb,
  p_signer uuid, p_student uuid, p_trial uuid, p_account_request uuid, p_child_request uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Santiago')::date;
  is_minor boolean;
  rel public.consent_relation;
  hdr jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  cid uuid;
begin
  if p_c is null or jsonb_typeof(p_c) <> 'object' then raise exception 'consent required'; end if;
  if coalesce((p_c ->> 'accepted')::boolean, false) is not true then raise exception 'consent not accepted'; end if;
  if p_c ->> 'version' is distinct from public.current_consent_version() then raise exception 'consent version outdated'; end if;
  if p_birth is null or p_birth > today then raise exception 'participant birth date required'; end if;
  is_minor := extract(year from age(today, p_birth)) < 18;
  begin
    rel := (p_c ->> 'signer_relation')::public.consent_relation;
  exception when others then raise exception 'invalid signer relation';
  end;
  if is_minor and rel = 'titular' then raise exception 'a guardian must sign for a minor'; end if;
  if not is_minor and rel <> 'titular' then raise exception 'an adult signs for themselves'; end if;

  insert into public.consents (school_id, kind, version, student_id, trial_booking_id, account_request_id, child_request_id,
    participant_name, participant_rut, participant_birth, minor, signer_name, signer_rut, signer_relation, signer_user_id,
    emergency_name, emergency_phone, health_notes, image_ok, signature, ip, user_agent)
  values (p_school, p_kind, p_c ->> 'version', p_student, p_trial, p_account_request, p_child_request,
    btrim(p_participant), nullif(upper(regexp_replace(coalesce(p_participant_rut, ''), '[.\s]', '', 'g')), ''), p_birth, is_minor,
    btrim(p_c ->> 'signer_name'), upper(regexp_replace(coalesce(p_c ->> 'signer_rut', ''), '[.\s]', '', 'g')), rel, p_signer,
    btrim(p_c ->> 'emergency_name'), btrim(p_c ->> 'emergency_phone'), nullif(btrim(coalesce(p_c ->> 'health_notes', '')), ''),
    coalesce((p_c ->> 'image_ok')::boolean, false), p_c ->> 'signature',
    public.request_ip(), left(hdr ->> 'user-agent', 300))
  returning id into cid;
  return cid;
end;
$$;

-- 1. Trial class: the booking needs the signed consent (participant = who takes the class) ---------------------
drop function public.book_trial(text, uuid, date, text, text, text, text);
create or replace function public.book_trial(
  p_slug text, p_schedule_id uuid, p_date date, p_name text, p_phone text, p_email text default null,
  p_notes text default null, p_consent jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.schools;
  cs public.class_schedules;
  c public.classes;
  local_now timestamp := now() at time zone 'America/Santiago';
  today date := (now() at time zone 'America/Santiago')::date;
  bid uuid;
  mail text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  birth date;
begin
  select * into s from public.schools where slug = p_slug and landing_enabled and trial_enabled;
  if not found then raise exception 'trial booking not available'; end if;
  select * into cs from public.class_schedules where id = p_schedule_id and school_id = s.id;
  if not found then raise exception 'slot not available'; end if;
  select * into c from public.classes where id = cs.class_id and active;
  if not found then raise exception 'slot not available'; end if;
  if p_date is null or p_date < today or p_date > today + 21 or extract(isodow from p_date) <> cs.weekday then
    raise exception 'date not available';
  end if;
  if p_date + cs.start_time < local_now + make_interval(hours => s.trial_min_hours) then
    raise exception 'too late to book';
  end if;
  if p_consent is null then raise exception 'consent required'; end if;
  begin
    birth := (p_consent ->> 'participant_birth')::date;
  exception when others then raise exception 'participant birth date required';
  end;
  -- Light abuse guard: the same phone can hold at most 2 upcoming bookings per school.
  if (select count(*) from public.trial_bookings
      where school_id = s.id and status = 'agendada' and date >= today
        and regexp_replace(phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g')) >= 2 then
    raise exception 'too many bookings';
  end if;

  insert into public.trial_bookings (school_id, class_id, schedule_id, class_name, date, start_time, end_time, name, phone, email, notes)
  values (s.id, c.id, cs.id, c.name, p_date, cs.start_time, cs.end_time, btrim(p_name), btrim(p_phone), mail, nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into bid;
  perform public.record_consent(s.id, 'prueba', p_name, null, birth, p_consent, auth.uid(), null, bid, null, null);
  return bid;
end;
$$;

-- 2. Student sign-up (account-signup, service role): participant = the applicant -------------------------------
create or replace function public.record_signup_consent(p_request uuid, p_consent jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  r public.account_requests;
begin
  select * into r from public.account_requests where id = p_request and kind = 'alumno' and status = 'pendiente';
  if not found then raise exception 'request not found'; end if;
  return public.record_consent(r.school_id, 'alumno', concat_ws(' ', r.first_name, r.middle_name, r.first_last_name, r.second_last_name),
    r.rut, r.birth_date, p_consent, r.user_id, null, null, r.id, null);
end;
$$;

-- 3. Guardian asks for a child: a minor needs the guardian's signature in the same step ---------------------------
drop function public.request_child(uuid, text, text, text, text, text, text, date, text);
create or replace function public.request_child(
  p_school_id uuid, p_first_name text, p_middle_name text, p_first_last_name text, p_second_last_name text,
  p_rut text, p_email text, p_birth_date date, p_address text, p_consent jsonb default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  rid uuid;
  r text := upper(regexp_replace(coalesce(p_rut, ''), '[.\s]', '', 'g'));
  today date := (now() at time zone 'America/Santiago')::date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.is_student_user(p_school_id) then raise exception 'not a student of this school'; end if;
  if p_birth_date is null or p_birth_date > today then raise exception 'invalid birth date'; end if;
  if (select count(*) from public.child_requests where guardian_id = auth.uid() and status = 'pendiente') >= 5 then
    raise exception 'too many pending requests';
  end if;
  if exists (select 1 from public.students where school_id = p_school_id and public.rut_key(rut) = public.rut_key(r)) then
    raise exception 'rut already a student';
  end if;
  if exists (select 1 from public.child_requests where school_id = p_school_id and status = 'pendiente' and public.rut_key(rut) = public.rut_key(r)) then
    raise exception 'rut already requested';
  end if;
  -- An adult "child" signs for themselves later (portal, once they have the account); a minor needs it now.
  if extract(year from age(today, p_birth_date)) < 18 and p_consent is null then raise exception 'consent required'; end if;
  insert into public.child_requests (school_id, guardian_id, first_name, middle_name, first_last_name, second_last_name, rut, email, birth_date, address)
  values (p_school_id, auth.uid(), btrim(p_first_name), nullif(btrim(p_middle_name), ''), btrim(p_first_last_name), btrim(p_second_last_name),
          r, lower(btrim(p_email)), p_birth_date, btrim(p_address))
  returning id into rid;
  if p_consent is not null then
    perform public.record_consent(p_school_id, 'alumno',
      concat_ws(' ', btrim(p_first_name), nullif(btrim(p_middle_name), ''), btrim(p_first_last_name), btrim(p_second_last_name)),
      r, p_birth_date, p_consent, auth.uid(), null, null, null, rid);
  end if;
  return rid;
end;
$$;

-- Approval links the consent signed with the request to the new student record.
create or replace function public.link_request_consents()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.student_id is not null and old.student_id is distinct from new.student_id then
    if tg_table_name = 'account_requests' then
      update public.consents set student_id = new.student_id where account_request_id = new.id and student_id is null;
    else
      update public.consents set student_id = new.student_id where child_request_id = new.id and student_id is null;
    end if;
  end if;
  return new;
end;
$$;
create trigger account_requests_link_consents after update of student_id on public.account_requests
  for each row execute function public.link_request_consents();
create trigger child_requests_link_consents after update of student_id on public.child_requests
  for each row execute function public.link_request_consents();

-- 4. Portal: what is pending, and signing it -------------------------------------------------------------------
create or replace function public.my_consent_status()
returns table (student_id uuid, school_id uuid, name text, birth_date date, minor boolean, own boolean,
               consent_id uuid, version text, signed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select st.id, st.school_id, concat_ws(' ', st.first_name, st.middle_name, st.first_last_name, st.second_last_name), st.birth_date,
         st.birth_date is not null and extract(year from age((now() at time zone 'America/Santiago')::date, st.birth_date)) < 18,
         st.user_id = auth.uid(),
         c.id, c.version, c.signed_at
    from public.students st
    left join lateral (
      select id, version, signed_at from public.consents x
       where x.student_id = st.id and x.version = public.current_consent_version()
       order by x.signed_at desc limit 1
    ) c on true
   where st.id in (select public.my_student_ids())
   order by st.user_id = auth.uid() desc, st.first_name;
$$;

create or replace function public.sign_student_consent(p_student uuid, p_consent jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  st public.students;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_student not in (select public.my_student_ids()) then raise exception 'not allowed'; end if;
  select * into st from public.students where id = p_student;
  if st.birth_date is null then raise exception 'participant birth date required'; end if;
  -- at most 10 signatures per hour per account (each one stores an image)
  if not public.rate_limit_hit('consent', auth.uid()::text, 10, 3600) then raise exception 'rate limited'; end if;
  return public.record_consent(st.school_id, 'alumno', concat_ws(' ', st.first_name, st.middle_name, st.first_last_name, st.second_last_name),
    st.rut, st.birth_date, p_consent, auth.uid(), st.id, null, null, null);
end;
$$;

-- 5. Grants ------------------------------------------------------------------------------------------------------
revoke execute on function public.record_consent(uuid, public.consent_kind, text, text, date, jsonb, uuid, uuid, uuid, uuid, uuid),
  public.record_signup_consent(uuid, jsonb), public.link_request_consents(), public.current_consent_version(),
  public.my_consent_status(), public.sign_student_consent(uuid, jsonb),
  public.book_trial(text, uuid, date, text, text, text, text, jsonb),
  public.request_child(uuid, text, text, text, text, text, text, date, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_signup_consent(uuid, jsonb) to service_role;
grant execute on function public.current_consent_version(), public.my_consent_status(), public.sign_student_consent(uuid, jsonb),
  public.request_child(uuid, text, text, text, text, text, text, date, text, jsonb) to authenticated;
grant execute on function public.book_trial(text, uuid, date, text, text, text, text, jsonb) to anon, authenticated;
