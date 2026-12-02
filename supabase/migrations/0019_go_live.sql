-- 0019_go_live.sql
-- Go-live basics (Nov 2026), before real members join:
--
--   1. Agreement: every member agrees once to the Terms of use, Privacy
--      policy and Prize rules, and confirms they are 18 or older. We keep
--      when, and which version (profiles.terms_version / terms_accepted_at /
--      age_confirmed_at). Only accept_terms() can set these.
--   2. "Show me on the gym TV": profiles.show_on_tv (default on). When a
--      member turns it off, the TV and every leaderboard (TV, /join, the
--      landing page, Ranks, machine boards, prize winners lists) show
--      "Member" instead of their first name. Posts they choose to share in
--      the feed keep their name. Their scores still count. They still see their own name, and
--      staff still see real names (they hand out prizes).
--   3. export_my_data(): a member downloads everything Racked keeps about
--      them, as one file, any time (Settings > Download my data).
--   4. The logging window after a scan or tap goes from 60 to 30 minutes.
--   5. Deleting an account also unlinks the member from the card-scan counts
--      (code_scans had no link to the account, so the uid stayed behind).
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Agreement columns + the TV switch
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists age_confirmed_at timestamptz;
alter table public.profiles add column if not exists show_on_tv boolean not null default true;

-- Members can update their own profile row directly (0001), so the agreement
-- columns are guarded: only accept_terms() may change them.
create or replace function public.protect_terms()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and coalesce(current_setting('racked.terms_ok', true), '') <> '1'
     and (new.terms_version is distinct from old.terms_version
          or new.terms_accepted_at is distinct from old.terms_accepted_at
          or new.age_confirmed_at is distinct from old.age_confirmed_at) then
    new.terms_version := old.terms_version;
    new.terms_accepted_at := old.terms_accepted_at;
    new.age_confirmed_at := old.age_confirmed_at;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_terms_trigger on public.profiles;
create trigger protect_terms_trigger
  before update on public.profiles
  for each row execute function public.protect_terms();

-- accept_terms(version): "I'm 18+ and I agree". Returns the saved profile.
create or replace function public.accept_terms(p_version text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_version text := left(trim(coalesce(p_version, '')), 20);
  v_row public.profiles;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if v_version !~ '^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$' then
    raise exception 'Unknown terms version' using errcode = '22023';
  end if;
  perform set_config('racked.terms_ok', '1', true);
  update public.profiles
     set terms_version = v_version,
         terms_accepted_at = now(),
         age_confirmed_at = now()
   where id = v_uid
  returning * into v_row;
  perform set_config('racked.terms_ok', '', true);
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.accept_terms(text) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;

-- set_show_on_tv(on): the Settings switch. Returns the new value.
create or replace function public.set_show_on_tv(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  update public.profiles set show_on_tv = coalesce(p_on, true) where id = v_uid;
  return coalesce(p_on, true);
end;
$$;

revoke all on function public.set_show_on_tv(boolean) from public, anon;
grant execute on function public.set_show_on_tv(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The TV switch on the public boards
--
-- The public board functions already exist (0005-0015) and each builds names
-- from the profiles row it joins (p.display_name, pr.display_name, ...).
-- _apply_tv_privacy() re-creates each of them with every "<alias>.display_name"
-- swapped for "the name, or 'Member' if they switched the TV off" (their own
-- name and staff always see the real one). It skips a function that already
-- has it, so running it twice changes nothing.
--
-- IMPORTANT for later migrations: if you re-create one of these functions,
-- run   select public._apply_tv_privacy();   at the end of that migration.
-- ---------------------------------------------------------------------------
create or replace function public._apply_tv_privacy()
returns int
language plpgsql
set search_path = public
as $$
declare
  r record;
  v_def text;
  v_new text;
  v_count int := 0;
begin
  for r in
    select p.oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('tv_boards', 'tv_activity', 'tv_feed', 'machine_boards', 'strength_boards',
                         'season_board', 'challenge_board', 'season_division_board',
                         'challenge_division_board', 'rewards_overview',
                         -- the in-app boards and the helpers behind the prize lists
                         'machine_board', 'strength_board', 'ranks_board',
                         'leaderboard_machine', 'leaderboard_overall',
                         '_div_leaders', '_challenge_leaders')
  loop
    v_def := pg_get_functiondef(r.oid);
    continue when v_def like '%show_on_tv%';
    v_new := regexp_replace(
      v_def,
      '\m([a-z_][a-z0-9_]*)\.display_name\M',
      '(case when \1.show_on_tv or \1.id = auth.uid() or public.is_staff() then \1.display_name else ''Member'' end)',
      'g');
    if v_new <> v_def then
      execute v_new;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public._apply_tv_privacy() from public, anon, authenticated;

select public._apply_tv_privacy();

-- ---------------------------------------------------------------------------
-- 3. Download my data
--
-- Everything that belongs to the signed-in member: their profile, login
-- email, and every row in every table keyed by their uid (sets, PBs,
-- check-ins, posts, comments, kudos, photos list, rewards, XP, body weight,
-- notices, feedback, reports). Card codes and staff-only records are left
-- out. Photo files themselves stay in the app (save them from Profile).
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
  v_rows jsonb;
  t record;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  v_out := jsonb_build_object(
    'exported_at', now(),
    'about', 'Everything Racked keeps about you. Questions: see Help & complaints in the app.',
    'email', (select u.email from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p where p.id = v_uid)
  );
  for t in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables tb
        on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
     where c.table_schema = 'public'
       and c.column_name = 'uid'
       and c.table_name not in ('code_scans', 'tap_passes', 'staff_actions', 'reward_codes')
     order by c.table_name
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - ''uid''), ''[]''::jsonb) from (select * from public.%I where uid = $1 limit 20000) x',
      t.table_name)
      into v_rows using v_uid;
    v_out := v_out || jsonb_build_object(t.table_name, v_rows);
  end loop;
  return v_out;
end;
$$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Logging window: 30 minutes after each scan or tap
--    (0018 made it 60; a pass that is already open keeps its end time)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tap_rules') is not null then
    alter table public.tap_rules alter column pass_minutes set default 30;
    update public.tap_rules set pass_minutes = 30, updated_at = now() where id = 1 and pass_minutes = 60;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Account delete also clears the member from the card-scan counts.
--    (Scans stay counted for the A/B test, just without who did them.)
-- ---------------------------------------------------------------------------
create or replace function public._forget_scans()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if to_regclass('public.code_scans') is not null then
    execute 'update public.code_scans set uid = null where uid = $1' using old.id;
  end if;
  return old;
end;
$$;

drop trigger if exists forget_scans_trigger on public.profiles;
create trigger forget_scans_trigger
  after delete on public.profiles
  for each row execute function public._forget_scans();

do $$
begin
  if to_regclass('public.code_scans') is not null then
    update public.code_scans s set uid = null
     where s.uid is not null and not exists (select 1 from public.profiles p where p.id = s.uid);
  end if;
end;
$$;
