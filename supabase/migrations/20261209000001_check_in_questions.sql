-- Questions after the check-in (odd/tasks/preguntas-clase.md): the school sets up to 3 questions; a student answers them
-- for a class they marked (up to 7 days later); a team member reads and approves them → +10 XP for that class.
-- XP = 10 × confirmed classes + 10 × approved answers on confirmed classes. "attended" counts classes only.

-- 1. Questions (school) ------------------------------------------------------------------------------------------------
create table public.check_in_questions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  prompt text not null check (char_length(btrim(prompt)) between 3 and 200),
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index check_in_questions_school_idx on public.check_in_questions (school_id, position);

create trigger check_in_questions_school_fixed before update on public.check_in_questions
  for each row execute function public.prevent_school_change();

-- At most 3 active questions per school ("un par de preguntas": short enough to answer at the door).
create or replace function public.check_in_questions_limit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.active then
    perform pg_advisory_xact_lock(hashtext('check_in_questions:' || new.school_id::text));
    if (select count(*) from public.check_in_questions where school_id = new.school_id and active and id <> new.id) >= 3 then
      raise exception 'too many questions';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_in_questions_limit() from public, anon, authenticated;
create trigger check_in_questions_limit before insert or update of active, school_id on public.check_in_questions
  for each row execute function public.check_in_questions_limit();

alter table public.check_in_questions enable row level security;
-- The team reads them (Ajustes); students get them only through my_check_in_questions().
create policy check_in_questions_select on public.check_in_questions for select to authenticated
  using (public.is_school_member(school_id));
create policy check_in_questions_insert on public.check_in_questions for insert to authenticated
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy check_in_questions_update on public.check_in_questions for update to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]))
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy check_in_questions_delete on public.check_in_questions for delete to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]));
revoke all on public.check_in_questions from anon;

-- 2. Answers (student → team) -----------------------------------------------------------------------------------------
create table public.check_in_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  attendance_id uuid not null unique references public.attendance (id) on delete cascade,
  student_id uuid not null,
  -- [{question_id, q (the question's text when answered), a}]: later edits of a question don't change what was answered
  answers jsonb not null check (jsonb_typeof(answers) = 'array'),
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobada', 'rechazada')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
create index check_in_answers_school_status_idx on public.check_in_answers (school_id, status, created_at);
create index check_in_answers_student_idx on public.check_in_answers (student_id);

alter table public.check_in_answers enable row level security;
-- Read: the school's team, and the student (or their guardian). Writes only through the functions below.
create policy check_in_answers_select on public.check_in_answers for select to authenticated
  using (public.is_school_member(school_id) or student_id in (select public.my_student_ids()));
revoke all on public.check_in_answers from anon;
revoke insert, update, delete on public.check_in_answers from authenticated;

-- Classes of the caller's students (own record or wards) marked in the last 7 days, not answered yet, in a school with
-- active questions; each with the questions to answer.
create or replace function public.my_check_in_questions()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'attendance_id', a.id, 'school_id', a.school_id, 'student_id', a.student_id, 'student', st.full_name,
      'class_id', a.class_id, 'class', c.name, 'date', a.date, 'confirmed', a.confirmed_at is not null,
      'questions', qs.list)
    order by a.date desc, a.created_at desc), '[]'::jsonb)
  from public.attendance a
  join public.students st on st.id = a.student_id
  join public.classes c on c.id = a.class_id
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id', q.id, 'prompt', q.prompt) order by q.position, q.created_at) as list
    from public.check_in_questions q where q.school_id = a.school_id and q.active
  ) qs
  where auth.uid() is not null
    and a.student_id in (select public.my_student_ids())
    and a.date >= (now() at time zone 'America/Santiago')::date - 7
    and qs.list is not null
    and not exists (select 1 from public.check_in_answers x where x.attendance_id = a.id);
$$;
revoke execute on function public.my_check_in_questions() from public, anon;
grant execute on function public.my_check_in_questions() to authenticated;

-- p_answers: [{question_id, answer}]. Every active question needs an answer (2–500 characters). Once per class.
create or replace function public.answer_check_in(p_attendance_id uuid, p_answers jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  att public.attendance;
  today date := (now() at time zone 'America/Santiago')::date;
  snap jsonb := '[]'::jsonb;
  q record;
  ans text;
  new_id uuid;
begin
  select * into att from public.attendance where id = p_attendance_id;
  if not found or auth.uid() is null or att.student_id not in (select public.my_student_ids()) then raise exception 'not allowed'; end if;
  if att.date < today - 7 then raise exception 'too late'; end if;
  if exists (select 1 from public.check_in_answers where attendance_id = att.id) then raise exception 'already answered'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 10 then raise exception 'answers incomplete'; end if;
  for q in select id, prompt from public.check_in_questions where school_id = att.school_id and active order by position, created_at loop
    select btrim(e ->> 'answer') into ans from jsonb_array_elements(p_answers) e where e ->> 'question_id' = q.id::text limit 1;
    if ans is null or char_length(ans) < 2 then raise exception 'answers incomplete'; end if;
    if char_length(ans) > 500 then raise exception 'answer too long'; end if;
    snap := snap || jsonb_build_array(jsonb_build_object('question_id', q.id, 'q', q.prompt, 'a', ans));
    ans := null;
  end loop;
  if jsonb_array_length(snap) = 0 then raise exception 'no questions'; end if;
  insert into public.check_in_answers (school_id, attendance_id, student_id, answers)
  values (att.school_id, att.id, att.student_id, snap)
  on conflict (attendance_id) do nothing
  returning id into new_id;
  if new_id is null then raise exception 'already answered'; end if;
  return new_id;
end;
$$;
revoke execute on function public.answer_check_in(uuid, jsonb) from public, anon;
grant execute on function public.answer_check_in(uuid, jsonb) to authenticated;

-- The school's team (teachers included) approves or rejects; rejections go to the audit log.
create or replace function public.review_check_in_answers(p_ids uuid[], p_approve boolean)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  r public.check_in_answers;
  n integer := 0;
begin
  if auth.uid() is null or p_approve is null then raise exception 'not allowed'; end if;
  for r in select * from public.check_in_answers where id = any(p_ids) and status = 'pendiente' loop
    if not public.is_school_member(r.school_id) then raise exception 'not allowed'; end if;
    update public.check_in_answers
      set status = case when p_approve then 'aprobada' else 'rechazada' end, reviewed_by = auth.uid(), reviewed_at = now()
      where id = r.id;
    if not p_approve then
      perform public.audit(r.school_id, 'check_in_answers_rejected', 'check_in_answers', r.id,
        jsonb_build_object('student_id', r.student_id, 'attendance_id', r.attendance_id));
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.review_check_in_answers(uuid[], boolean) from public, anon;
grant execute on function public.review_check_in_answers(uuid[], boolean) to authenticated;

-- 3. XP ------------------------------------------------------------------------------------------------------------------
-- Internal (callers check access first): 10 per confirmed class + 10 per approved answers on a confirmed class.
create or replace function public.student_xp(p_student_id uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select (10 * (select count(*) from public.attendance where student_id = p_student_id and confirmed_at is not null)
        + 10 * (select count(*) from public.check_in_answers x join public.attendance a on a.id = x.attendance_id
                where x.student_id = p_student_id and x.status = 'aprobada' and a.confirmed_at is not null))::integer;
$$;
revoke execute on function public.student_xp(uuid) from public, anon, authenticated;

create or replace function public.student_progress(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  st record;
  xp integer;
  attended integer;
  skills jsonb;
begin
  select id, school_id, user_id into st from public.students where id = p_student_id;
  if not found then return null; end if;
  if not (public.is_school_member(st.school_id) or coalesce(st.user_id = auth.uid(), false) or st.id in (select public.my_ward_ids())) then
    raise exception 'not allowed';
  end if;
  xp := public.student_xp(st.id);
  select count(*) into attended from public.attendance where student_id = st.id and confirmed_at is not null;
  select coalesce(jsonb_agg(jsonb_build_object('tag_id', t.id, 'label', t.label, 'icon', t.icon, 'xp', s.xp) order by s.xp desc, t.label), '[]'::jsonb)
    into skills
    from (
      select x.tag_id, 10 * count(*) as xp
      from (
        select a.id, unnest(coalesce(
                 (select se.skill_ids from public.class_sessions se where se.class_id = a.class_id and se.date = a.date order by se.start_time limit 1),
                 public.class_snapshot_skills(a.class_id))) as tag_id
        from public.attendance a
        where a.student_id = st.id and a.confirmed_at is not null
      ) x
      group by x.tag_id
    ) s join public.tags t on t.id = s.tag_id;
  return public.xp_level(xp) || jsonb_build_object(
    'xp', xp,
    'attended', attended,
    'pending', (select count(*) from public.attendance where student_id = st.id and confirmed_at is null),
    'skills', skills
  );
end;
$$;

create or replace function public.student_public_profile(p_slug text, p_handle text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'handle', sp.handle,
    'name', btrim(st.first_name || ' ' || st.first_last_name),
    'initials', upper(left(st.first_name, 1) || left(st.first_last_name, 1)),
    'headline', sp.headline,
    'bio', sp.bio,
    'since', st.enrollment_date,
    'belt', case when sp.show_belt then st.belt end,
    'belt_degree', case when sp.show_belt then st.belt_degree end,
    'arts', case when sp.show_belt then coalesce((
        select jsonb_agg(jsonb_build_object('art', a.name, 'belt', b.name, 'color', b.color, 'stripe', b.stripe, 'bar', b.bar, 'pattern', b.pattern,
                                            'degree', sa.degree, 'degree_text', public.degree_text(sa.degree, b.degree_name),
                                            'rank', b.rank_label, 'track', b.track)
                         order by a.position, a.name)
        from public.student_arts sa join public.school_arts a on a.id = sa.art_id
        left join public.school_belts b on b.id = sa.belt_id
        where sa.student_id = st.id), '[]'::jsonb) end,
    'stats', case when sp.show_stats then public.xp_level(x.xp) || jsonb_build_object('xp', x.xp, 'attended', x.attended) end,
    'skills', case when sp.show_skills then coalesce((
        select jsonb_agg(jsonb_build_object('label', t.label, 'icon', t.icon, 'xp', k.xp) order by k.xp desc, t.label)
        from (
          select y.tag_id, 10 * count(*) as xp
          from (
            select unnest(coalesce(
                     (select se.skill_ids from public.class_sessions se where se.class_id = a.class_id and se.date = a.date order by se.start_time limit 1),
                     public.class_snapshot_skills(a.class_id))) as tag_id
            from public.attendance a
            where a.student_id = st.id and a.confirmed_at is not null
          ) y group by y.tag_id
        ) k join public.tags t on t.id = k.tag_id), '[]'::jsonb) end,
    'achievements', case when sp.show_achievements then coalesce((
        select jsonb_agg(jsonb_build_object('kind', ac.kind, 'title', ac.title, 'detail', ac.detail, 'date', ac.date,
                                            'medal', ac.medal, 'category', ac.category, 'art', a.name,
                                            'color', b.color, 'stripe', b.stripe, 'bar', b.bar, 'pattern', b.pattern, 'icon', bd.icon)
                         order by ac.date desc, ac.created_at desc)
        from public.achievements ac
        left join public.school_arts a on a.id = ac.art_id
        left join public.school_belts b on b.id = ac.belt_id
        left join public.school_badges bd on bd.id = ac.badge_id
        where ac.student_id = st.id and ac.status = 'aprobado'), '[]'::jsonb) end,
    'milestones', case when sp.show_achievements then public.student_milestones(st.id) end,
    'school', jsonb_build_object('slug', s.slug, 'name', s.name, 'logo_url', s.logo_url, 'city', s.city,
                                 'theme', s.landing_theme, 'primary', s.landing_primary, 'accent', s.landing_accent,
                                 'landing', s.landing_enabled)
  )
  from public.schools s
  join public.student_profiles sp on sp.school_id = s.id and sp.handle = lower(p_handle) and sp.published
  join public.students st on st.id = sp.student_id and st.active
  cross join lateral (
    select public.student_xp(st.id) as xp,
           (select count(*)::int from public.attendance where student_id = st.id and confirmed_at is not null) as attended
  ) x
  where s.slug = p_slug;
$$;

-- "Nivel N" is reached on the date the running XP total (classes + approved answers, by class date) gets there.
create or replace function public.student_milestones(p_student_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with att as (
    select a.date, row_number() over (order by a.date, a.created_at) as n
    from public.attendance a where a.student_id = p_student_id and a.confirmed_at is not null
  ),
  ev as (
    select a.date, a.created_at as at, 10 as xp
    from public.attendance a where a.student_id = p_student_id and a.confirmed_at is not null
    union all
    select a.date, x.created_at, 10
    from public.check_in_answers x join public.attendance a on a.id = x.attendance_id
    where x.student_id = p_student_id and x.status = 'aprobada' and a.confirmed_at is not null
  ),
  run as (select date, sum(xp) over (order by date, at rows unbounded preceding) as total from ev),
  weeks as (select distinct date_trunc('week', date)::date as wk from att),
  islands as (select wk, wk - (row_number() over (order by wk) * 7)::int as grp from weeks),
  streaks as (select wk, row_number() over (partition by grp order by wk) as k from islands),
  m as (
    select 'clases-' || c.n as key, 'asistencia' as kind,
           case when c.n = 1 then 'Primera clase' else c.n || ' clases' end as title,
           case when c.n = 1 then '🥋' else '🏅' end as icon, att.date
    from unnest(array[1, 10, 25, 50, 100, 250, 500, 1000]) as c(n) join att on att.n = c.n
    union all
    select 'nivel-' || l.lv, 'nivel', 'Nivel ' || l.lv, '⭐', min(run.date)
    from unnest(array[5, 10, 20, 30, 50]) as l(lv) join run on run.total >= public.xp_to_reach(l.lv)
    group by l.lv
    union all
    select 'racha-' || r.w, 'racha', r.w || ' semanas seguidas', '🔥', min(s.wk)
    from unnest(array[4, 12, 26, 52]) as r(w) join streaks s on s.k = r.w
    group by r.w
    union all
    select 'antiguedad-' || y.n, 'antiguedad', case when y.n = 1 then '1 año en la escuela' else y.n || ' años en la escuela' end,
           '📅', (st.enrollment_date + make_interval(years => y.n))::date
    from public.students st cross join unnest(array[1, 2, 3, 5, 10]) as y(n)
    where st.id = p_student_id and (st.enrollment_date + make_interval(years => y.n))::date <= current_date
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'kind', kind, 'title', title, 'icon', icon, 'date', date)
                            order by date desc, key), '[]'::jsonb)
  from m;
$$;
revoke execute on function public.student_milestones(uuid) from public, anon, authenticated;
