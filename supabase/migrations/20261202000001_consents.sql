-- Informed consents (odd/tasks/consentimientos.md). Each school keeps its own consent documents in Ajustes
-- (create, edit, delete, and choose who must sign each one: trial class, student account, minors). Students sign
-- them (a parent or legal representative signs for a minor) with a simple electronic signature (Ley 19.799):
--   * when booking a trial class on the landing page (anon, inside book_trial),
--   * when creating a student account on the landing page (account-signup Edge Function, service role),
--   * when a guardian asks for a child (request_child),
--   * later from the portal when a required document is missing or the school asked to sign it again.
-- Evidence: one consent_signatures row (signer, drawn signature, date, IP, browser) + one consent_items row per
-- document with a snapshot of the exact text accepted. Rows are written only by security-definer functions and
-- never edited or deleted. Health notes are sensitive data (Ley 21.719): only the school's admins and the
-- signer/student read them.

create type public.consent_audience as enum ('prueba', 'alumno', 'menor');
create type public.consent_kind as enum ('prueba', 'alumno');
create type public.consent_relation as enum ('titular', 'madre', 'padre', 'representante');

-- 1. The school's documents -----------------------------------------------------------------------------------
create table public.consent_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  title text not null check (length(btrim(title)) between 3 and 120),
  body text not null check (length(btrim(body)) between 20 and 20000),
  -- prueba = trial class, alumno = any student account, menor = also when the participant is under 18
  audiences public.consent_audience[] not null check (cardinality(audiences) between 1 and 3),
  required boolean not null default true,
  active boolean not null default true,
  position integer not null default 0,
  -- raised by the school to ask everyone who signed an older version to sign again
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid()
);
create index consent_documents_school_idx on public.consent_documents (school_id, position);
create trigger consent_documents_school_fixed before update on public.consent_documents
  for each row execute function public.prevent_school_change();

create or replace function public.consent_documents_touch()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.version < old.version or new.version > old.version + 1 then raise exception 'version can only go up by one'; end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger consent_documents_touch before update on public.consent_documents
  for each row execute function public.consent_documents_touch();

alter table public.consent_documents enable row level security;
-- The texts are not secret: the school's team and its students read them; the landing reads them by RPC.
create policy consent_documents_select on public.consent_documents for select to authenticated
  using (public.is_school_member(school_id) or public.is_student_user(school_id));
create policy consent_documents_write on public.consent_documents for all to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]))
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
revoke all on public.consent_documents from public, anon, authenticated;
grant select, insert, update, delete on public.consent_documents to authenticated;

-- Default documents for a school (editable). {escuela} is replaced by the school's name when shown.
create or replace function public.seed_consent_documents(p_school uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.consent_documents where school_id = p_school) then return; end if;
  insert into public.consent_documents (school_id, title, body, audiences, required, position, updated_by) values
  (p_school, 'Consentimiento informado, asunción de riesgos y exoneración de responsabilidad', $t$
Declaro que participo de forma libre y voluntaria en las clases y actividades de {escuela} (la «Escuela»).

Sé que las artes marciales y los deportes de contacto implican golpes, caídas, proyecciones, luxaciones, estrangulaciones y combate con otras personas, y que por su naturaleza conllevan riesgos que no se pueden eliminar por completo, aun cuando se tomen todas las precauciones. Entre ellos: contusiones, cortes, esguinces, desgarros, luxaciones, fracturas, lesiones dentales u oculares, conmociones y, de manera excepcional, lesiones graves o permanentes.

Declaro que entiendo y acepto estos riesgos y asumo voluntariamente la responsabilidad por las lesiones o daños que puedan derivarse de la práctica.

En consecuencia, libero y eximo a la Escuela, a sus dueños, instructores, ayudantes y demás alumnos de toda responsabilidad por lesiones, accidentes, daños o pérdidas que sufra durante las clases, entrenamientos, exámenes, competencias o actividades de la Escuela, y renuncio a ejercer acciones o reclamos en su contra por estos hechos, en la máxima medida que permita la ley.

Me comprometo a:
- Seguir las instrucciones de los instructores y las normas de la Escuela.
- Entrenar con control y respeto por mis compañeros, y detenerme cuando alguien abandone o «golpee» (tap).
- Avisar de inmediato cualquier lesión, molestia o malestar.
- Usar la indumentaria y las protecciones que se indiquen, y mantener una higiene adecuada.

La Escuela no se hace responsable por la pérdida o daño de objetos personales dejados en el recinto.

Ante un accidente, autorizo a la Escuela a prestar primeros auxilios, llamar a mi contacto de emergencia y, si es necesario, a los servicios de emergencia, y a trasladarme al centro de salud más cercano. Los gastos médicos son de mi cargo o de mi sistema de salud o seguro.
$t$, array['prueba', 'alumno']::public.consent_audience[], true, 1, null),
  (p_school, 'Declaración de salud', $t$
Declaro que me encuentro en condiciones de salud aptas para realizar actividad física intensa y de contacto, y que no tengo enfermedades, lesiones o condiciones que me lo impidan, salvo las que informo en este formulario.

Entiendo que es mi responsabilidad consultar a un médico antes de comenzar, en especial si tengo enfermedades cardíacas o respiratorias, epilepsia, hipertensión, diabetes, lesiones o cirugías recientes, o si estoy embarazada.

Me comprometo a informar a la Escuela cualquier cambio en mi estado de salud. La Escuela no se hace responsable por las consecuencias de condiciones de salud no informadas.

La información de salud es un dato sensible: la entrego de forma voluntaria y solo la ven los administradores de la Escuela, que la usarán para mi seguridad y en caso de emergencia.
$t$, array['prueba', 'alumno']::public.consent_audience[], true, 2, null),
  (p_school, 'Autorización del apoderado para menores de edad', $t$
Declaro ser la madre, el padre o el representante legal del o la menor que participa, y que estoy facultado para autorizar su participación en las clases y actividades de {escuela}.

Autorizo su participación y acepto, en su nombre y en el mío, el consentimiento informado, la asunción de riesgos y la exoneración de responsabilidad, y la declaración de salud de este formulario.

Declaro que conversé con el o la menor sobre la actividad y sus riesgos, y que está de acuerdo en participar.

Me comprometo a informar a la Escuela cualquier situación de salud o de otro tipo que sea relevante para su seguridad, y a mantener actualizados mis datos de contacto.
$t$, array['menor']::public.consent_audience[], true, 3, null),
  (p_school, 'Autorización de uso de imagen', $t$
Autorizo a {escuela} a tomar y publicar fotografías y videos de las clases, exámenes y actividades en que aparezca el participante, en sus redes sociales, sitio web y material de difusión, sin fines comerciales distintos de la promoción de la Escuela.

Esta autorización es voluntaria, no afecta la participación en las clases y se puede revocar en cualquier momento pidiéndolo a la Escuela.
$t$, array['alumno']::public.consent_audience[], false, 4, null);
end;
$$;

create or replace function public.schools_seed_consents()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.seed_consent_documents(new.id);
  return new;
end;
$$;
create trigger schools_seed_consents after insert on public.schools
  for each row execute function public.schools_seed_consents();
-- Existing schools get the defaults too.
select public.seed_consent_documents(id) from public.schools;

-- Public (landing): the active documents of a school with its landing published.
create or replace function public.school_consent_documents(p_slug text)
returns table (id uuid, title text, body text, audiences public.consent_audience[], required boolean, version integer, "position" integer)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.title, d.body, d.audiences, d.required, d.version, d.position
    from public.consent_documents d join public.schools s on s.id = d.school_id
   where s.slug = p_slug and s.landing_enabled and d.active
   order by d.position, d.created_at;
$$;

-- 2. Signatures and the documents accepted with each one --------------------------------------------------------
create table public.consent_signatures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  kind public.consent_kind not null,
  student_id uuid references public.students (id) on delete set null,
  trial_booking_id uuid references public.trial_bookings (id) on delete cascade,
  account_request_id uuid references public.account_requests (id) on delete set null,
  child_request_id uuid references public.child_requests (id) on delete set null,
  participant_name text not null check (length(btrim(participant_name)) between 2 and 160),
  participant_rut text,
  participant_birth date not null check (participant_birth >= '1900-01-01'),
  minor boolean not null,
  signer_name text not null check (length(btrim(signer_name)) between 3 and 160),
  signer_rut text not null constraint consent_signatures_signer_rut_valid check (public.rut_is_valid(signer_rut)),
  signer_relation public.consent_relation not null,
  signer_user_id uuid references auth.users (id) on delete set null,
  emergency_name text not null check (length(btrim(emergency_name)) between 2 and 120),
  emergency_phone text not null check (length(emergency_phone) <= 30 and length(regexp_replace(emergency_phone, '\D', '', 'g')) >= 8),
  health_notes text check (health_notes is null or length(health_notes) <= 1000),
  signature text not null check (signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' and length(signature) <= 300000),
  ip text,
  user_agent text,
  signed_at timestamptz not null default now(),
  -- a minor is always signed by a parent or legal representative; an adult signs for themselves
  constraint consent_signatures_signer_matches_age check (minor = (signer_relation <> 'titular'))
);
create index consent_signatures_school_idx on public.consent_signatures (school_id, signed_at desc);
create index consent_signatures_student_idx on public.consent_signatures (student_id, signed_at desc);
create index consent_signatures_trial_idx on public.consent_signatures (trial_booking_id);

create table public.consent_items (
  id uuid primary key default gen_random_uuid(),
  signature_id uuid not null references public.consent_signatures (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  document_id uuid references public.consent_documents (id) on delete set null,
  title text not null,
  body text not null,
  version integer not null,
  required boolean not null,
  accepted boolean not null
);
create index consent_items_signature_idx on public.consent_items (signature_id);
create index consent_items_document_idx on public.consent_items (document_id, version);

alter table public.consent_signatures enable row level security;
alter table public.consent_items enable row level security;
create policy consent_signatures_select on public.consent_signatures for select to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[])
         or signer_user_id = auth.uid()
         or student_id in (select public.my_student_ids()));
create policy consent_items_select on public.consent_items for select to authenticated
  using (exists (select 1 from public.consent_signatures s where s.id = signature_id));
revoke all on public.consent_signatures, public.consent_items from public, anon, authenticated;
grant select on public.consent_signatures, public.consent_items to authenticated;
grant select on public.consent_signatures, public.consent_items to service_role;

-- Internal: validates and stores one signature with its documents. Called only by the functions below.
-- p_c = { signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, health_notes, signature,
--         documents: [{ id, version, accepted }] }
-- Returns null when the school asks nothing for this case (no active document applies).
create or replace function public.record_consent(
  p_school uuid, p_kind public.consent_kind, p_participant text, p_participant_rut text, p_birth date, p_c jsonb,
  p_signer uuid, p_student uuid, p_trial uuid, p_account_request uuid, p_child_request uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Santiago')::date;
  is_minor boolean;
  aud public.consent_audience[];
  rel public.consent_relation;
  hdr jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  sid uuid;
  d public.consent_documents;
  given jsonb;
  n_given integer;
begin
  if p_birth is null or p_birth > today then raise exception 'participant birth date required'; end if;
  is_minor := extract(year from age(today, p_birth)) < 18;
  aud := case when is_minor then array[p_kind::text::public.consent_audience, 'menor'] else array[p_kind::text::public.consent_audience] end;
  if not exists (select 1 from public.consent_documents where school_id = p_school and active and audiences && aud) then
    return null; -- nothing to sign for this case
  end if;
  if p_c is null or jsonb_typeof(p_c) <> 'object' or jsonb_typeof(p_c -> 'documents') <> 'array' then raise exception 'consent required'; end if;
  begin
    rel := (p_c ->> 'signer_relation')::public.consent_relation;
  exception when others then raise exception 'invalid signer relation';
  end;
  if is_minor and rel = 'titular' then raise exception 'a guardian must sign for a minor'; end if;
  if not is_minor and rel <> 'titular' then raise exception 'an adult signs for themselves'; end if;

  -- Every document sent must be an active one of this school for this case, at its current version.
  select count(*) into n_given from jsonb_array_elements(p_c -> 'documents');
  if n_given <> (select count(*) from jsonb_array_elements(p_c -> 'documents') as g(value)
                 join public.consent_documents x on x.id = (g.value ->> 'id')::uuid and x.version = (g.value ->> 'version')::integer
                 where x.school_id = p_school and x.active and x.audiences && aud) then
    raise exception 'consent documents outdated';
  end if;

  insert into public.consent_signatures (school_id, kind, student_id, trial_booking_id, account_request_id, child_request_id,
    participant_name, participant_rut, participant_birth, minor, signer_name, signer_rut, signer_relation, signer_user_id,
    emergency_name, emergency_phone, health_notes, signature, ip, user_agent)
  values (p_school, p_kind, p_student, p_trial, p_account_request, p_child_request,
    btrim(p_participant), nullif(upper(regexp_replace(coalesce(p_participant_rut, ''), '[.\s]', '', 'g')), ''), p_birth, is_minor,
    btrim(p_c ->> 'signer_name'), upper(regexp_replace(coalesce(p_c ->> 'signer_rut', ''), '[.\s]', '', 'g')), rel, p_signer,
    btrim(p_c ->> 'emergency_name'), btrim(p_c ->> 'emergency_phone'), nullif(btrim(coalesce(p_c ->> 'health_notes', '')), ''),
    p_c ->> 'signature', public.request_ip(), left(hdr ->> 'user-agent', 300))
  returning id into sid;

  for d in select * from public.consent_documents where school_id = p_school and active and audiences && aud order by position loop
    given := null;
    select g.value into given from jsonb_array_elements(p_c -> 'documents') as g(value) where (g.value ->> 'id')::uuid = d.id limit 1;
    if d.required and (given is null or coalesce((given ->> 'accepted')::boolean, false) is not true) then
      raise exception 'required consent not accepted';
    end if;
    if given is not null then
      insert into public.consent_items (signature_id, school_id, document_id, title, body, version, required, accepted)
      values (sid, p_school, d.id, d.title, d.body, d.version, d.required, coalesce((given ->> 'accepted')::boolean, false));
    end if;
  end loop;
  return sid;
end;
$$;

-- 3. Trial class: the booking needs the signature when the school asks for one ------------------------------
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
  -- Light abuse guard: the same phone can hold at most 2 upcoming bookings per school.
  if (select count(*) from public.trial_bookings
      where school_id = s.id and status = 'agendada' and date >= today
        and regexp_replace(phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g')) >= 2 then
    raise exception 'too many bookings';
  end if;
  begin
    birth := (p_consent ->> 'participant_birth')::date;
  exception when others then birth := null;
  end;
  if birth is null and exists (select 1 from public.consent_documents where school_id = s.id and active and audiences && array['prueba', 'menor']::public.consent_audience[]) then
    raise exception 'consent required';
  end if;

  insert into public.trial_bookings (school_id, class_id, schedule_id, class_name, date, start_time, end_time, name, phone, email, notes)
  values (s.id, c.id, cs.id, c.name, p_date, cs.start_time, cs.end_time, btrim(p_name), btrim(p_phone), mail, nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into bid;
  if birth is not null then
    perform public.record_consent(s.id, 'prueba', p_name, null, birth, p_consent, auth.uid(), null, bid, null, null);
  end if;
  return bid;
end;
$$;

-- 4. Student sign-up (account-signup, service role): participant = the applicant -------------------------------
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

-- 5. Guardian asks for a child: a minor is signed by the guardian in the same step --------------------------------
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
  insert into public.child_requests (school_id, guardian_id, first_name, middle_name, first_last_name, second_last_name, rut, email, birth_date, address)
  values (p_school_id, auth.uid(), btrim(p_first_name), nullif(btrim(p_middle_name), ''), btrim(p_first_last_name), btrim(p_second_last_name),
          r, lower(btrim(p_email)), p_birth_date, btrim(p_address))
  returning id into rid;
  -- A minor child: signed now by the guardian. An adult child signs later from their own account (portal).
  if extract(year from age(today, p_birth_date)) < 18 then
    perform public.record_consent(p_school_id, 'alumno',
      concat_ws(' ', btrim(p_first_name), nullif(btrim(p_middle_name), ''), btrim(p_first_last_name), btrim(p_second_last_name)),
      r, p_birth_date, p_consent, auth.uid(), null, null, null, rid);
  end if;
  return rid;
end;
$$;

-- Approval links the signature made with the request to the new student record.
create or replace function public.link_request_consents()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.student_id is not null and old.student_id is distinct from new.student_id then
    if tg_table_name = 'account_requests' then
      update public.consent_signatures set student_id = new.student_id where account_request_id = new.id and student_id is null;
    else
      update public.consent_signatures set student_id = new.student_id where child_request_id = new.id and student_id is null;
    end if;
  end if;
  return new;
end;
$$;
create trigger account_requests_link_consents after update of student_id on public.account_requests
  for each row execute function public.link_request_consents();
create trigger child_requests_link_consents after update of student_id on public.child_requests
  for each row execute function public.link_request_consents();

-- 6. Portal: what is pending, and signing it ----------------------------------------------------------------------
-- Pending = an active required document for this student (alumno, + menor if under 18) without an accepted item
-- at its current version.
create or replace function public.my_consent_status()
returns table (student_id uuid, school_id uuid, name text, birth_date date, minor boolean, own boolean, missing integer, signed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with st as (
    select s.*, s.birth_date is not null and extract(year from age((now() at time zone 'America/Santiago')::date, s.birth_date)) < 18 as is_minor
      from public.students s where s.id in (select public.my_student_ids())
  )
  select st.id, st.school_id, concat_ws(' ', st.first_name, st.middle_name, st.first_last_name, st.second_last_name), st.birth_date, st.is_minor,
         st.user_id = auth.uid(),
         (select count(*)::integer from public.consent_documents d
           where d.school_id = st.school_id and d.active and d.required
             and d.audiences && case when st.is_minor then array['alumno', 'menor']::public.consent_audience[] else array['alumno']::public.consent_audience[] end
             and not exists (select 1 from public.consent_items i join public.consent_signatures g on g.id = i.signature_id
                              where g.student_id = st.id and i.document_id = d.id and i.version = d.version and i.accepted)),
         (select max(g.signed_at) from public.consent_signatures g where g.student_id = st.id)
    from st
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

-- 7. Grants ------------------------------------------------------------------------------------------------------
revoke execute on function public.record_consent(uuid, public.consent_kind, text, text, date, jsonb, uuid, uuid, uuid, uuid, uuid),
  public.record_signup_consent(uuid, jsonb), public.link_request_consents(), public.seed_consent_documents(uuid),
  public.schools_seed_consents(), public.consent_documents_touch(), public.school_consent_documents(text),
  public.my_consent_status(), public.sign_student_consent(uuid, jsonb),
  public.book_trial(text, uuid, date, text, text, text, text, jsonb),
  public.request_child(uuid, text, text, text, text, text, text, date, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_signup_consent(uuid, jsonb) to service_role;
grant execute on function public.my_consent_status(), public.sign_student_consent(uuid, jsonb),
  public.request_child(uuid, text, text, text, text, text, text, date, text, jsonb) to authenticated;
grant execute on function public.book_trial(text, uuid, date, text, text, text, text, jsonb),
  public.school_consent_documents(text) to anon, authenticated;
