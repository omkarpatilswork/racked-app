-- 0020_gym_page.sql — the gym's own page, coach profiles, the Coach badge (Dec 2026)
--
-- Tap "at Club 360" on Home -> racked.site/gym: photos, quick facts, about,
-- amenities, plans with prices, the coaches, and how to find the gym. Each
-- coach has a profile (racked.site/gym/coach/<slug>): photos, "in my words",
-- their best lifts on the boards, personal-training rates and a button that
-- opens WhatsApp to the gym's FRONT DESK with the coach's name filled in.
-- A coach's own phone number is never stored.
--
-- Coaches get a gold COACH badge on Ranks, the machine boards, the TV and the
-- feed. Staff link a coach by
--   (a) their Racked account (their own sets get the badge), and/or
--   (b) the name their house lifts are entered under (0013).
-- Coaches stay on the boards but don't race for prizes: the weekly prize race
-- and challenges are members only, so the prize goes to the best member.
--
-- Staff edit everything in R&R Controls -> Gym & page. The page is public
-- (signed out too, so coaches can share their link) and stays OFF until staff
-- switch it on. Page views and button taps are kept as daily counts only.
--
-- Needs 0019. Safe to run twice. Re-creates ranks_board, strength_boards and
-- strength_board (+ a coach column) and _wall_json (+ coach), then re-applies
-- the TV switch (0019) at the end.

do $$
begin
  if to_regprocedure('public._apply_tv_privacy()') is null then
    raise exception 'Run 0019_go_live.sql first';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. The gym's details (one row, rr_settings id = 1; anyone can read it)
-- ---------------------------------------------------------------------------
alter table public.rr_settings
  add column if not exists show_gym_page boolean not null default false,
  add column if not exists gym_about text,
  add column if not exists gym_hours jsonb not null default '{}'::jsonb,   -- {"week": ["05:30","23:00"], "sun": ["07:00","13:00"] | null}
  add column if not exists gym_address text,
  add column if not exists gym_map_url text,
  add column if not exists gym_desk_phone text,                            -- the front desk's WhatsApp, digits only
  add column if not exists gym_photos jsonb not null default '[]'::jsonb,  -- up to 8 links
  add column if not exists gym_amenities jsonb not null default '[]'::jsonb,
  add column if not exists gym_price_note text,
  add column if not exists gym_free_trial boolean not null default false,
  add column if not exists gym_prices_updated_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Plans (day pass, monthly, quarterly, yearly ...)
-- ---------------------------------------------------------------------------
create table if not exists public.gym_plans (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 40),
  length text check (length is null or char_length(length) <= 40),
  price int not null check (price between 0 and 1000000),
  mrp int check (mrp is null or mrp between 0 and 1000000),
  includes jsonb not null default '[]'::jsonb,
  best boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.gym_plans enable row level security;
revoke all on public.gym_plans from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Coaches
-- ---------------------------------------------------------------------------
create table if not exists public.gym_coaches (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 48),
  name text not null check (char_length(name) between 1 and 40),
  role text not null default 'trainer' check (role in ('head', 'pt', 'trainer', 'house')),
  years int check (years is null or years between 0 and 60),
  cert text check (cert is null or char_length(cert) <= 24),
  specialties jsonb not null default '[]'::jsonb,
  bio text check (bio is null or char_length(bio) <= 280),
  photos jsonb not null default '[]'::jsonb,
  rates jsonb not null default '[]'::jsonb,       -- [{"label": "1 session · 60 min", "price": 800}]
  timings text check (timings is null or char_length(timings) <= 80),
  instagram text,
  uid uuid unique references public.profiles (id) on delete set null,
  house_name text check (house_name is null or char_length(house_name) between 1 and 16),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists gym_coaches_house_name_key on public.gym_coaches (lower(house_name));
alter table public.gym_coaches enable row level security;
revoke all on public.gym_coaches from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Counts: page views and taps per day (no names, no ids of who tapped)
--    coach_id 0 = the gym page itself
-- ---------------------------------------------------------------------------
create table if not exists public.gym_events (
  day date not null,
  coach_id bigint not null default 0,
  kind text not null check (kind in ('view', 'trial', 'desk', 'share', 'map')),
  n int not null default 0,
  primary key (day, coach_id, kind)
);
alter table public.gym_events enable row level security;
revoke all on public.gym_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Helpers
-- ---------------------------------------------------------------------------
-- A list of short texts: trimmed, no repeats, at most p_max of them.
create or replace function public._gym_texts(p jsonb, p_max int, p_len int)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(t.v order by t.o), '[]'::jsonb)
    from (
      select d.v, d.o
        from (
          select distinct on (lower(x.v)) x.v, x.o
            from (
              select left(regexp_replace(btrim(e.value #>> '{}'), '\s+', ' ', 'g'), p_len) as v, e.o
                from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality e(value, o)
               where jsonb_typeof(e.value) = 'string'
            ) x
           where x.v <> ''
           order by lower(x.v), x.o
        ) d
       order by d.o
       limit greatest(p_max, 0)
    ) t;
$$;

-- Photo links: https only, at most p_max.
create or replace function public._gym_links(p jsonb, p_max int)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb)
    from (
      select btrim(e.value #>> '{}') as v, e.o
        from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality e(value, o)
       where jsonb_typeof(e.value) = 'string'
         and btrim(e.value #>> '{}') ~ '^https://[^[:space:]<>"]+$'
         and char_length(btrim(e.value #>> '{}')) <= 500
       order by e.o
       limit greatest(p_max, 0)
    ) x;
$$;

create or replace function public._gym_url(p text)
returns text
language sql
immutable
as $$
  select case when btrim(coalesce(p, '')) ~ '^https://[^[:space:]<>"]+$' and char_length(btrim(p)) <= 500 then btrim(p) end;
$$;

-- "HH:MM" from 00:00 to 24:00, else null
create or replace function public._gym_time(p jsonb)
returns text
language sql
immutable
as $$
  select case when jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$' then p #>> '{}' end;
$$;

-- {"week": ["05:30", "23:00"], "sun": ["07:00", "13:00"] or null (closed)}
create or replace function public._gym_hours(p jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'week', case when public._gym_time(p->'week'->0) is not null and public._gym_time(p->'week'->1) is not null
                 then jsonb_build_array(public._gym_time(p->'week'->0), public._gym_time(p->'week'->1)) end,
    'sun', case when public._gym_time(p->'sun'->0) is not null and public._gym_time(p->'sun'->1) is not null
                then jsonb_build_array(public._gym_time(p->'sun'->0), public._gym_time(p->'sun'->1)) end);
$$;

-- The coach behind a board row: by account (members) or house-lift name.
-- Only coaches shown on the page get the badge.
create or replace function public._coach_slug(p_uid uuid, p_house text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select c.slug
    from public.gym_coaches c
   where c.active
     and ((p_uid is not null and c.uid = p_uid)
       or (p_uid is null and p_house is not null and lower(c.house_name) = lower(p_house)))
   order by c.sort, c.id
   limit 1;
$$;

-- Linked coaches (shown or hidden) never race for members' prizes.
create or replace function public._is_coach(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_uid is not null and exists (select 1 from public.gym_coaches c where c.uid = p_uid);
$$;

revoke all on function public._gym_texts(jsonb, int, int), public._gym_links(jsonb, int), public._gym_url(text),
  public._gym_time(jsonb), public._gym_hours(jsonb), public._coach_slug(uuid, text), public._is_coach(uuid)
  from public, anon, authenticated;

create or replace function public._gym_coach_card(c public.gym_coaches)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'slug', c.slug, 'name', c.name, 'role', c.role, 'years', c.years,
    'photo', c.photos->>0, 'specialties', c.specialties,
    'from_price', (select min((r->>'price')::int) from jsonb_array_elements(c.rates) r));
$$;
revoke all on function public._gym_coach_card(public.gym_coaches) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Public: the gym page and a coach's profile
-- ---------------------------------------------------------------------------
create or replace function public.gym_page()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.rr_settings;
  v_staff boolean := public.is_staff();
begin
  select * into s from public.rr_settings where id = 1;
  if s.id is null then
    return jsonb_build_object('on', false);
  end if;
  if not s.show_gym_page and not v_staff then
    return jsonb_build_object('on', false, 'name', s.gym_name, 'location', s.gym_location);
  end if;
  return jsonb_build_object(
    'on', s.show_gym_page,
    'preview', not s.show_gym_page,
    'name', s.gym_name, 'location', s.gym_location,
    'logo', s.gym_logo_url, 'logo_dark', s.gym_logo_dark_url,
    'instagram', s.gym_instagram_url, 'website', s.gym_website_url,
    'about', s.gym_about, 'hours', s.gym_hours, 'address', s.gym_address, 'map_url', s.gym_map_url,
    'desk', s.gym_desk_phone, 'photos', s.gym_photos, 'amenities', s.gym_amenities,
    'price_note', s.gym_price_note, 'prices_updated_at', s.gym_prices_updated_at, 'free_trial', s.gym_free_trial,
    'today', (select count(distinct sl.uid)::int from public.set_logs sl where sl.created_at >= public._gym_day_start()),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'length', p.length, 'price', p.price,
                                                           'mrp', p.mrp, 'includes', p.includes, 'best', p.best)
                                        order by p.sort, p.id)
                         from public.gym_plans p where p.active), '[]'::jsonb),
    'coaches', coalesce((select jsonb_agg(public._gym_coach_card(c) order by c.sort, c.id)
                           from public.gym_coaches c where c.active), '[]'::jsonb));
end;
$$;
grant execute on function public.gym_page() to anon, authenticated;

create or replace function public.gym_coach(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.rr_settings;
  c public.gym_coaches;
  v_div text;
  v_lifts jsonb;
begin
  select * into s from public.rr_settings where id = 1;
  if s.id is null or (not s.show_gym_page and not public.is_staff()) then
    return jsonb_build_object('on', false);
  end if;
  select * into c from public.gym_coaches g where g.slug = lower(btrim(coalesce(p_slug, ''))) and (g.active or public.is_staff());
  if c.id is null then
    return jsonb_build_object('on', s.show_gym_page, 'coach', null);
  end if;

  -- their board: Men's or Women's by their body details, else everyone
  select coalesce(
           (select b.division from public.member_body b where b.uid = c.uid and b.division in ('men', 'women')),
           (select h.division from public.house_lifts h
             where c.house_name is not null and lower(h.name) = lower(c.house_name) and h.division in ('men', 'women')
             order by h.lifted_on desc limit 1),
           'all')
    into v_div;

  with mine as (
    select b.machine_id, b.mode, b.rank, b.ratio, b.reps, b.best_ever, 'all' as period
      from public._bw_board(null, null, 'all', null, 0, v_div) b
     where (c.uid is not null and b.uid = c.uid)
        or (b.uid is null and c.house_name is not null and lower(b.house_name) = lower(c.house_name))
    union all
    select b.machine_id, b.mode, b.rank, b.ratio, b.reps, b.best_ever, 'week'
      from public._bw_board(null, null, 'week', null, 0, v_div) b
     where (c.uid is not null and b.uid = c.uid)
        or (b.uid is null and c.house_name is not null and lower(b.house_name) = lower(c.house_name))
  ),
  per as (
    select a.machine_id, a.mode,
           min(a.rank) filter (where a.period = 'all')::int as all_rank,
           min(a.rank) filter (where a.period = 'week')::int as week_rank,
           max(a.ratio) filter (where a.period = 'all') as ratio,
           (array_agg(a.reps order by a.ratio desc, a.reps desc) filter (where a.period = 'all'))[1] as reps
      from mine a
     group by a.machine_id, a.mode
  )
  select coalesce(jsonb_agg(jsonb_build_object('machine_id', x.machine_id, 'mode', x.mode, 'ratio', x.ratio, 'reps', x.reps,
                                               'all_rank', x.all_rank, 'week_rank', x.week_rank)
                            order by least(coalesce(x.week_rank, 999), coalesce(x.all_rank, 999)), x.ratio desc), '[]'::jsonb)
    into v_lifts
    from (select * from per where all_rank is not null
           order by least(coalesce(week_rank, 999), coalesce(all_rank, 999)), ratio desc limit 3) x;

  return jsonb_build_object(
    'on', s.show_gym_page,
    'preview', not s.show_gym_page or not c.active,
    'gym', jsonb_build_object('name', s.gym_name, 'location', s.gym_location, 'desk', s.gym_desk_phone,
                              'prices_updated_at', s.gym_prices_updated_at, 'free_trial', s.gym_free_trial),
    'coach', jsonb_build_object(
      'slug', c.slug, 'name', c.name, 'role', c.role, 'years', c.years, 'cert', c.cert,
      'specialties', c.specialties, 'bio', c.bio, 'photos', c.photos, 'rates', c.rates,
      'timings', c.timings, 'instagram', c.instagram, 'division', v_div),
    'lifts', v_lifts);
end;
$$;
grant execute on function public.gym_coach(text) to anon, authenticated;

-- Counts only. Staff looking at their own page aren't counted.
create or replace function public.track_gym_event(p_kind text, p_slug text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coach bigint := 0;
  v_day date := (now() at time zone public.app_timezone())::date;
begin
  if p_kind not in ('view', 'trial', 'desk', 'share', 'map') or public.is_staff() then
    return;
  end if;
  if nullif(btrim(coalesce(p_slug, '')), '') is not null then
    select c.id into v_coach from public.gym_coaches c where c.slug = lower(btrim(p_slug)) and c.active;
    if v_coach is null then
      return;
    end if;
  end if;
  insert into public.gym_events (day, coach_id, kind, n) values (v_day, v_coach, p_kind, 1)
  on conflict (day, coach_id, kind) do update set n = public.gym_events.n + 1;
  if random() < 0.02 then
    delete from public.gym_events where day < v_day - 180;
  end if;
end;
$$;
grant execute on function public.track_gym_event(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Staff: R&R Controls -> Gym & page
-- ---------------------------------------------------------------------------
create or replace function public.admin_gym_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from date := (now() at time zone public.app_timezone())::date - 6;
begin
  perform public._require_staff();
  return jsonb_build_object(
    'settings', (select jsonb_build_object(
                   'show_gym_page', r.show_gym_page, 'gym_about', r.gym_about, 'gym_hours', r.gym_hours,
                   'gym_address', r.gym_address, 'gym_map_url', r.gym_map_url, 'gym_desk_phone', r.gym_desk_phone,
                   'gym_photos', r.gym_photos, 'gym_amenities', r.gym_amenities, 'gym_price_note', r.gym_price_note,
                   'gym_free_trial', r.gym_free_trial, 'gym_prices_updated_at', r.gym_prices_updated_at)
                   from public.rr_settings r where r.id = 1),
    'plans', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort, p.id) from public.gym_plans p), '[]'::jsonb),
    'coaches', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                           'member', (select jsonb_build_object('id', pr.id, 'name', pr.display_name, 'avatar_url', pr.avatar_url)
                                        from public.profiles pr where pr.id = c.uid),
                           'house_lifts', (select count(*)::int from public.house_lifts h
                                            where c.house_name is not null and lower(h.name) = lower(c.house_name)),
                           'views_7d', (select coalesce(sum(e.n), 0)::int from public.gym_events e
                                         where e.coach_id = c.id and e.kind = 'view' and e.day >= v_from),
                           'trials_7d', (select coalesce(sum(e.n), 0)::int from public.gym_events e
                                          where e.coach_id = c.id and e.kind = 'trial' and e.day >= v_from))
                         order by c.sort, c.id)
                           from public.gym_coaches c), '[]'::jsonb),
    'house_names', coalesce((select jsonb_agg(x.name order by lower(x.name))
                               from (select distinct on (lower(h.name)) h.name from public.house_lifts h order by lower(h.name), h.id desc) x),
                            '[]'::jsonb),
    'page', jsonb_build_object(
      'views_7d', (select coalesce(sum(e.n), 0)::int from public.gym_events e where e.coach_id = 0 and e.kind = 'view' and e.day >= v_from),
      'desk_7d', (select coalesce(sum(e.n), 0)::int from public.gym_events e where e.coach_id = 0 and e.kind = 'desk' and e.day >= v_from)));
end;
$$;

-- Saves only the keys it's given, so each tab can save on its own.
create or replace function public.admin_save_gym_page(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_about text;
begin
  perform public._require_staff();
  if p ? 'gym_desk_phone' then
    v_phone := regexp_replace(coalesce(p->>'gym_desk_phone', ''), '[^0-9]', '', 'g');
    if char_length(v_phone) = 10 then
      v_phone := '91' || v_phone;
    end if;
    if v_phone = '' then
      v_phone := null;
    elsif char_length(v_phone) not between 11 and 15 then
      raise exception 'That WhatsApp number doesn''t look right: 10 digits, or with the country code' using errcode = '22023';
    end if;
  end if;
  if p ? 'gym_about' then
    v_about := left(public._clean_text(p->>'gym_about'), 600);
    if not public._no_links(v_about) then
      raise exception 'No links in the About text (add the website in the Gym card)' using errcode = '22023';
    end if;
  end if;
  if p ? 'gym_map_url' and nullif(btrim(coalesce(p->>'gym_map_url', '')), '') is not null and public._gym_url(p->>'gym_map_url') is null then
    raise exception 'The map link should start with https://' using errcode = '22023';
  end if;

  update public.rr_settings r set
    show_gym_page = case when p ? 'show_gym_page' then coalesce((p->>'show_gym_page')::boolean, false) else r.show_gym_page end,
    gym_about = case when p ? 'gym_about' then v_about else r.gym_about end,
    gym_hours = case when p ? 'gym_hours' then public._gym_hours(p->'gym_hours') else r.gym_hours end,
    gym_address = case when p ? 'gym_address' then left(nullif(regexp_replace(btrim(coalesce(p->>'gym_address', '')), '\s+', ' ', 'g'), ''), 160) else r.gym_address end,
    gym_map_url = case when p ? 'gym_map_url' then public._gym_url(p->>'gym_map_url') else r.gym_map_url end,
    gym_desk_phone = case when p ? 'gym_desk_phone' then v_phone else r.gym_desk_phone end,
    gym_photos = case when p ? 'gym_photos' then public._gym_links(p->'gym_photos', 8) else r.gym_photos end,
    gym_amenities = case when p ? 'gym_amenities' then public._gym_texts(p->'gym_amenities', 15, 24) else r.gym_amenities end,
    gym_price_note = case when p ? 'gym_price_note' then left(nullif(btrim(coalesce(p->>'gym_price_note', '')), ''), 40) else r.gym_price_note end,
    gym_free_trial = case when p ? 'gym_free_trial' then coalesce((p->>'gym_free_trial')::boolean, false) else r.gym_free_trial end,
    updated_at = now(),
    updated_by = auth.uid()
  where r.id = 1;
  perform public._log_staff_action('save_gym_page', null, null,
    'Gym page: ' || coalesce((select string_agg(k, ', ' order by k) from jsonb_object_keys(p) k), 'nothing') || ' saved');
end;
$$;

create or replace function public.admin_save_gym_plan(p jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_name text := left(regexp_replace(btrim(coalesce(p->>'name', '')), '\s+', ' ', 'g'), 40);
  v_len text := left(nullif(regexp_replace(btrim(coalesce(p->>'length', '')), '\s+', ' ', 'g'), ''), 40);
  v_price int;
  v_mrp int;
  v_best boolean := coalesce((p->>'best')::boolean, false);
  v_active boolean := coalesce((p->>'active')::boolean, true);
  v_old public.gym_plans;
begin
  perform public._require_staff();
  if v_name = '' then
    raise exception 'Give the plan a name' using errcode = '22023';
  end if;
  begin
    v_price := round((p->>'price')::numeric)::int;
    v_mrp := round(nullif(p->>'mrp', '')::numeric)::int;
  exception when others then
    raise exception 'Prices are whole rupees, like 2500' using errcode = '22023';
  end;
  if v_price is null or v_price < 0 or v_price > 1000000 then
    raise exception 'Add the price in rupees' using errcode = '22023';
  end if;
  if v_mrp is not null and (v_mrp <= v_price or v_mrp > 1000000) then
    v_mrp := null;
  end if;
  if v_id is not null then
    select * into v_old from public.gym_plans where id = v_id for update;
    if v_old.id is null then
      raise exception 'Plan not found' using errcode = 'P0002';
    end if;
    update public.gym_plans set
      name = v_name, length = v_len, price = v_price, mrp = v_mrp,
      includes = public._gym_texts(p->'includes', 4, 24), best = v_best, active = v_active, updated_at = now()
    where id = v_id;
  else
    insert into public.gym_plans (name, length, price, mrp, includes, best, active, sort)
    values (v_name, v_len, v_price, v_mrp, public._gym_texts(p->'includes', 4, 24), v_best, v_active,
            coalesce((select max(sort) + 1 from public.gym_plans), 0))
    returning id into v_id;
  end if;
  if v_best then
    update public.gym_plans set best = false where id <> v_id and best;
  end if;
  if v_old.id is null or v_old.price is distinct from v_price or v_old.mrp is distinct from v_mrp or v_old.active is distinct from v_active then
    update public.rr_settings set gym_prices_updated_at = now() where id = 1;
  end if;
  perform public._log_staff_action('save_gym_plan', null, null, v_name || ': Rs ' || v_price);
  return v_id;
end;
$$;

create or replace function public.admin_delete_gym_plan(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  perform public._require_staff();
  delete from public.gym_plans where id = p_id returning name into v_name;
  if v_name is not null then
    update public.rr_settings set gym_prices_updated_at = now() where id = 1;
    perform public._log_staff_action('delete_gym_plan', null, null, v_name);
  end if;
end;
$$;

create or replace function public.admin_save_gym_coach(p jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_old public.gym_coaches;
  v_name text := left(regexp_replace(btrim(coalesce(p->>'name', '')), '\s+', ' ', 'g'), 40);
  v_role text := coalesce(nullif(p->>'role', ''), 'trainer');
  v_years int;
  v_bio text := public._clean_text(p->>'bio');
  v_uid uuid := nullif(p->>'uid', '')::uuid;
  v_house text := nullif(regexp_replace(btrim(coalesce(p->>'house_name', '')), '\s+', ' ', 'g'), '');
  v_rates jsonb;
  v_slug text;
  v_base text;
  v_n int := 1;
  v_ig text;
begin
  perform public._require_staff();
  if v_name = '' then
    raise exception 'Add the coach''s name' using errcode = '22023';
  end if;
  if v_name ~ '[@/:]' then
    raise exception 'Just a name, please (no emails or links)' using errcode = '22023';
  end if;
  if v_role not in ('head', 'pt', 'trainer', 'house') then
    raise exception 'Pick a role' using errcode = '22023';
  end if;
  begin
    v_years := nullif(p->>'years', '')::int;
  exception when others then
    raise exception 'Years coaching is a number' using errcode = '22023';
  end;
  if v_years is not null and v_years not between 0 and 60 then
    raise exception 'Years coaching is a number from 0 to 60' using errcode = '22023';
  end if;
  if char_length(coalesce(v_bio, '')) > 280 then
    raise exception 'Keep "In my words" to 280 letters' using errcode = '22023';
  end if;
  if not public._no_links(v_bio) then
    raise exception 'No links in "In my words" (add their Instagram below)' using errcode = '22023';
  end if;
  if v_house is not null and char_length(v_house) > 16 then
    raise exception 'House-lift names are 16 letters at most' using errcode = '22023';
  end if;
  if v_uid is not null and not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'That member wasn''t found' using errcode = 'P0002';
  end if;
  if v_uid is not null and exists (select 1 from public.gym_coaches where uid = v_uid and id is distinct from v_id) then
    raise exception 'That account is already linked to another coach' using errcode = '23505';
  end if;
  if v_house is not null and exists (select 1 from public.gym_coaches where lower(house_name) = lower(v_house) and id is distinct from v_id) then
    raise exception 'Those house lifts are already linked to another coach' using errcode = '23505';
  end if;
  v_ig := public._clean_instagram_handle(p->>'instagram');

  -- rates: [{label, price}], at most 4, whole rupees
  select coalesce(jsonb_agg(jsonb_build_object('label', x.label, 'price', x.price) order by x.o), '[]'::jsonb)
    into v_rates
    from (
      select left(regexp_replace(btrim(coalesce(e.value->>'label', '')), '\s+', ' ', 'g'), 40) as label,
             least(greatest(round((e.value->>'price')::numeric)::int, 0), 1000000) as price, e.o
        from jsonb_array_elements(case when jsonb_typeof(p->'rates') = 'array' then p->'rates' else '[]'::jsonb end) with ordinality e(value, o)
       where jsonb_typeof(e.value) = 'object'
         and btrim(coalesce(e.value->>'label', '')) <> ''
         and coalesce(e.value->>'price', '') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
       order by e.o
       limit 4
    ) x;

  if v_id is not null then
    select * into v_old from public.gym_coaches where id = v_id for update;
    if v_old.id is null then
      raise exception 'Coach not found' using errcode = 'P0002';
    end if;
    update public.gym_coaches set
      name = v_name, role = v_role, years = v_years,
      cert = left(nullif(btrim(coalesce(p->>'cert', '')), ''), 24),
      specialties = public._gym_texts(p->'specialties', 5, 24),
      bio = v_bio, photos = public._gym_links(p->'photos', 5), rates = v_rates,
      timings = left(nullif(regexp_replace(btrim(coalesce(p->>'timings', '')), '\s+', ' ', 'g'), ''), 80),
      instagram = v_ig, uid = v_uid, house_name = v_house,
      active = coalesce((p->>'active')::boolean, true), updated_at = now()
    where id = v_id;
  else
    -- the link stays the same when the name is edited later
    v_base := left(trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')), 40);
    if v_base = '' then
      v_base := 'coach';
    end if;
    v_slug := v_base;
    while exists (select 1 from public.gym_coaches where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.gym_coaches (slug, name, role, years, cert, specialties, bio, photos, rates, timings, instagram,
                                    uid, house_name, active, sort)
    values (v_slug, v_name, v_role, v_years, left(nullif(btrim(coalesce(p->>'cert', '')), ''), 24),
            public._gym_texts(p->'specialties', 5, 24), v_bio, public._gym_links(p->'photos', 5), v_rates,
            left(nullif(regexp_replace(btrim(coalesce(p->>'timings', '')), '\s+', ' ', 'g'), ''), 80),
            v_ig, v_uid, v_house, coalesce((p->>'active')::boolean, true),
            coalesce((select max(sort) + 1 from public.gym_coaches), 0))
    returning id into v_id;
  end if;
  if v_old.id is null or v_old.rates is distinct from v_rates then
    update public.rr_settings set gym_prices_updated_at = now() where id = 1;
  end if;
  perform public._log_staff_action('save_gym_coach', v_uid, null,
    v_name || case when v_uid is not null then ' (linked account)' else '' end
           || case when v_house is not null then ', house lifts: ' || v_house else '' end);
  return v_id;
end;
$$;

create or replace function public.admin_delete_gym_coach(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  perform public._require_staff();
  delete from public.gym_coaches where id = p_id returning name into v_name;
  if v_name is not null then
    delete from public.gym_events where coach_id = p_id;
    perform public._log_staff_action('delete_gym_coach', null, null, v_name);
  end if;
end;
$$;

-- New order for plans or coaches: the ids top to bottom.
create or replace function public.admin_sort_gym(p_kind text, p_ids bigint[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_staff();
  if p_kind = 'plans' then
    update public.gym_plans g set sort = x.o::int from unnest(p_ids) with ordinality x(id, o) where g.id = x.id;
  elsif p_kind = 'coaches' then
    update public.gym_coaches g set sort = x.o::int from unnest(p_ids) with ordinality x(id, o) where g.id = x.id;
  else
    raise exception 'plans or coaches' using errcode = '22023';
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['admin_gym_data()', 'admin_save_gym_page(jsonb)', 'admin_save_gym_plan(jsonb)',
                           'admin_delete_gym_plan(bigint)', 'admin_save_gym_coach(jsonb)', 'admin_delete_gym_coach(bigint)',
                           'admin_sort_gym(text, bigint[])'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Prize races and challenges: members only (same signatures as 0015)
-- ---------------------------------------------------------------------------
create or replace function public._season_scores(p_season_id bigint)
returns table (uid uuid, score int, last_at timestamptz, flagged int)
language sql
stable
security definer
set search_path = public
as $$
  select s.uid, s.score, s.last_at, s.flagged from public._strength_points(p_season_id) s
   where not public._is_coach(s.uid);
$$;

create or replace function public._season_div_ranked(p_season_id bigint, p_real_only boolean default false)
returns table (division text, rank int, uid uuid, score int, flagged int)
language sql
stable
security definer
set search_path = public
as $$
  select s.division,
         (row_number() over (partition by s.division order by s.score desc, s.last_at asc nulls last, s.uid))::int,
         s.uid, s.score, s.flagged
    from public._strength_points(p_season_id) s
   where s.division in ('men', 'women')
     and not public._is_coach(s.uid)
     and (not coalesce(p_real_only, false) or not public._is_demo(s.uid));
$$;

create or replace function public._challenge_scores(p_id bigint)
returns table (rank int, uid uuid, value numeric, reps int)
language sql
stable
security definer
set search_path = public
as $$
  select (row_number() over (order by e.value desc, e.reps desc nulls last, e.at asc, e.uid))::int, e.uid, e.value, e.reps
    from public._challenge_entries(p_id) e
   where not public._is_coach(e.uid);
$$;

create or replace function public._challenge_div_scores(p_id bigint, p_real_only boolean default false)
returns table (division text, rank int, uid uuid, value numeric, reps int, weight numeric)
language sql
stable
security definer
set search_path = public
as $$
  select e.division,
         (row_number() over (partition by e.division order by e.value desc, e.reps desc nulls last, e.at asc, e.uid))::int,
         e.uid, e.value, e.reps, e.weight
    from public._challenge_entries(p_id) e
   where e.division in ('men', 'women')
     and not public._is_coach(e.uid)
     and (not coalesce(p_real_only, false) or not public._is_demo(e.uid));
$$;
revoke all on function public._season_scores(bigint), public._season_div_ranked(bigint, boolean),
  public._challenge_scores(bigint), public._challenge_div_scores(bigint, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. The boards: + coach (the coach's slug, or null)
-- ---------------------------------------------------------------------------
-- Ranks (0016) — same as before plus the coach column.
drop function if exists public.ranks_board(text, text, text, text, text, int);

create or replace function public.ranks_board(
  p_metric text default 'score',
  p_period text default 'week',
  p_division text default 'all',
  p_machine_id text default null,
  p_mode text default '',
  p_limit int default 50
)
returns table (
  rank int, name text, avatar_url text, value numeric, reps int,
  machine_id text, mode text, sets int, is_me boolean, house boolean, coach text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_metric text := case when p_metric in ('score', 'moved', 'heaviest') then p_metric else 'score' end;
  v_div text := case when p_division in ('men', 'women') then p_division else 'all' end;
  v_machine text := nullif(btrim(coalesce(p_machine_id, '')), '');
  v_mode text := coalesce(p_mode, '');
  v_lim int := greatest(1, least(coalesce(p_limit, 50), 100));
  v_me uuid := auth.uid();
  v_season bigint;
  v_from timestamptz := '-infinity';
  v_to timestamptz := 'infinity';
begin
  if v_machine is not null and not exists (select 1 from public.machine_limits ml where ml.machine_id = v_machine) then
    return;
  end if;
  if coalesce(p_period, 'week') <> 'all' then
    v_season := public._ensure_current_season();
    select s.starts_at, s.ends_at into v_from, v_to from public.seasons s where s.id = v_season;
  end if;

  -- This week · score · all machines (coaches show here with their badge;
  -- the prize itself goes to the best member, see _season_div_ranked)
  if v_metric = 'score' and v_machine is null and v_season is not null then
    return query
      with x as (
        select sp.uid, sp.score, sp.last_at
          from public._strength_points(v_season) sp
         where v_div = 'all' or sp.division = v_div
      ),
      r as (
        select x.uid, x.score, (row_number() over (order by x.score desc, x.last_at asc nulls last, x.uid))::int as rk
          from x
      )
      select r.rk, public._first_name(p.display_name), p.avatar_url, r.score::numeric, null::int, null::text, null::text,
             null::int, coalesce(r.uid = v_me, false), false, public._coach_slug(r.uid, null)
        from r
        join public.profiles p on p.id = r.uid
       where r.rk <= v_lim or r.uid = v_me
       order by r.rk;
    return;
  end if;

  return query
    with base as (
      select sl.uid, sl.machine_id, coalesce(sl.mode, '') as mode, sl.weight, sl.reps, sl.created_at as at,
             coalesce(sl.body_kg, mb.body_kg) as bw
        from public.set_logs sl
        left join public.member_body mb on mb.uid = sl.uid
       where sl.created_at >= v_from and sl.created_at < v_to
         and (v_machine is null or (sl.machine_id = v_machine and coalesce(sl.mode, '') = v_mode))
         and (v_div = 'all' or mb.division = v_div)
         and (v_metric <> 'score' or coalesce(sl.body_kg, mb.body_kg) is not null)
         and (not (v_metric = 'score' and v_machine is null) or sl.review_status is distinct from 'flagged')
    ),
    -- score, all machines (all time): best on each machine, added up
    total as (
      select b2.uid, sum(b2.pts)::numeric as value, sum(b2.n)::int as sets, max(b2.at) as tb
        from (
          select distinct on (b.uid, b.machine_id, b.mode)
                 b.uid, round(100 * b.weight / b.bw)::int as pts, b.at,
                 count(*) over (partition by b.uid, b.machine_id, b.mode)::int as n
            from base b
           where v_metric = 'score' and v_machine is null
           order by b.uid, b.machine_id, b.mode, (b.weight / b.bw) desc, b.at asc
        ) b2
       group by b2.uid
    ),
    -- score on one machine, heaviest (one machine or anywhere): the best set
    best as (
      select distinct on (b.uid)
             b.uid,
             case when v_metric = 'score' then round(100 * b.weight / b.bw) else b.weight end as value,
             b.reps, b.machine_id, b.mode,
             count(*) over (partition by b.uid)::int as sets, b.at as tb
        from base b
       where (v_metric = 'score' and v_machine is not null) or v_metric = 'heaviest'
       order by b.uid, (case when v_metric = 'score' then b.weight / b.bw else b.weight end) desc, b.reps desc, b.at asc
    ),
    moved as (
      select b.uid, sum(b.weight * b.reps) as value, count(*)::int as sets, max(b.at) as tb
        from base b
       where v_metric = 'moved'
       group by b.uid
    ),
    house as (
      select distinct on (lower(h.name))
             h.name,
             case when v_metric = 'score' then round(100 * h.weight / h.body_kg) else h.weight end as value,
             h.reps, h.machine_id, h.mode,
             (h.lifted_on + time '12:00') at time zone public.app_timezone() as tb
        from public.house_lifts h
       where v_machine is not null and v_metric in ('score', 'heaviest')
         and h.machine_id = v_machine and h.mode = v_mode
         and (v_metric <> 'score' or h.body_kg is not null)
         and (v_div = 'all' or h.division = v_div)
         and (h.lifted_on + time '12:00') at time zone public.app_timezone() >= v_from
         and (h.lifted_on + time '12:00') at time zone public.app_timezone() < v_to
       order by lower(h.name), (case when v_metric = 'score' then h.weight / h.body_kg else h.weight end) desc, h.reps desc
    ),
    cand as (
      select t.uid::text as who, t.uid, null::text as house_name, t.value, null::int as reps,
             null::text as machine_id, null::text as mode, t.sets, t.tb
        from total t
      union all
      select b.uid::text, b.uid, null, b.value, b.reps, b.machine_id, b.mode, b.sets, b.tb from best b
      union all
      select m.uid::text, m.uid, null, m.value, null, null, null, m.sets, m.tb from moved m
      union all
      select 'h:' || lower(h.name), null, h.name, h.value, h.reps, h.machine_id, h.mode, 1, h.tb from house h
    ),
    ranked as (
      select c.*, (row_number() over (order by c.value desc, c.reps desc nulls last, c.tb asc nulls last, c.who))::int as rk
        from cand c
        left join public.profiles p0 on p0.id = c.uid
       where c.value > 0 and (c.uid is null or p0.id is not null)
    )
    select r.rk,
           case when r.uid is null then left(r.house_name, 16) else public._first_name(p.display_name) end,
           p.avatar_url, r.value, r.reps, r.machine_id, r.mode, r.sets,
           coalesce(r.uid = v_me, false), r.uid is null, public._coach_slug(r.uid, r.house_name)
      from ranked r
      left join public.profiles p on p.id = r.uid
     where r.rk <= v_lim or r.uid = v_me
     order by r.rk;
end;
$$;

revoke all on function public.ranks_board(text, text, text, text, text, int) from public, anon;
grant execute on function public.ranks_board(text, text, text, text, text, int) to authenticated;

-- The TV, /join and the landing page (0015) — plus coach.
drop function if exists public.strength_boards(text, int, int);
create or replace function public.strength_boards(p_period text default 'today', p_limit int default 5, p_fill int default 3)
returns table (
  machine_id text, mode text, division text, rank bigint, name text,
  reps int, ratio numeric, sets int, best_ever boolean, coach text
)
language sql
stable
security definer
set search_path = public
as $$
  select b.machine_id, b.mode, d.division, b.rank,
         case when b.uid is null then left(b.house_name, 16) else public._first_name(pr.display_name) end,
         b.reps, b.ratio, b.sets, b.best_ever, public._coach_slug(b.uid, b.house_name)
    from (values ('men'), ('women')) d(division)
    cross join lateral public._bw_board(null, null, p_period,
                       greatest(least(coalesce(p_limit, 5), 10), 1),
                       least(greatest(coalesce(p_fill, 3), 0), 5), d.division) b
    left join public.profiles pr on pr.id = b.uid
   where b.uid is null or pr.id is not null
   order by b.machine_id, b.mode, d.division, b.rank;
$$;
grant execute on function public.strength_boards(text, int, int) to anon, authenticated;

-- One machine's board in the app (0015) — plus coach.
drop function if exists public.strength_board(text, text, text, text, int);
create or replace function public.strength_board(
  p_machine_id text, p_mode text default '', p_period text default 'all', p_division text default 'all', p_fill int default 3
)
returns table (
  machine_id text, mode text, division text, uid uuid, display_name text, avatar_url text,
  weight numeric, reps int, ratio numeric, xp int, level int, sets int, rank bigint,
  best_ever boolean, house boolean, is_me boolean, coach text
)
language sql
stable
security definer
set search_path = public
as $$
  select b.machine_id, b.mode, b.division, b.uid,
         case when b.uid is null then b.house_name else public._public_name(pr.display_name) end,
         pr.avatar_url,
         case when b.uid = auth.uid() then b.weight end,
         b.reps, b.ratio, coalesce(ms.xp, 0), coalesce(ms.level, 1), b.sets, b.rank, b.best_ever, b.uid is null,
         coalesce(b.uid = auth.uid(), false), public._coach_slug(b.uid, b.house_name)
    from public._bw_board(p_machine_id, coalesce(p_mode, ''), p_period, null, least(greatest(coalesce(p_fill, 3), 0), 5),
                          case when p_division in ('men', 'women') then p_division else 'all' end) b
    left join public.profiles pr on pr.id = b.uid
    left join public.machine_stats ms on ms.uid = b.uid and ms.machine_id = b.machine_id and ms.mode = b.mode
   where b.uid is null or pr.id is not null
   order by b.rank;
$$;
revoke all on function public.strength_board(text, text, text, text, int) from public, anon;
grant execute on function public.strength_board(text, text, text, text, int) to authenticated;

-- Feed posts (0014) — plus coach, so a coach's posts carry the badge.
create or replace function public._wall_json(w public.wall_posts)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', w.id, 'kind', w.kind, 'body', w.body, 'machine_id', w.machine_id, 'mode', w.mode,
    'weeks_apart', w.weeks_apart, 'created_at', w.created_at, 'edited', w.edited_at is not null,
    'is_mine', w.uid = auth.uid(),
    'hidden', w.hidden and w.uid = auth.uid(),
    'display_name', public._public_name(pr.display_name), 'avatar_url', pr.avatar_url,
    'instagram_handle', pr.instagram_handle,
    'coach', public._coach_slug(w.uid, null),
    'media', coalesce((select jsonb_agg(jsonb_build_object('path', m.path, 'label', m.label) order by m.position)
                         from public.wall_media m where m.post_id = w.id), '[]'::jsonb),
    'kudos_count', (select count(*)::int from public.wall_kudos k where k.post_id = w.id),
    'kudos_mine', exists (select 1 from public.wall_kudos k where k.post_id = w.id and k.uid = auth.uid()),
    'kudos_names', public._kudos_names(array(select k.uid from public.wall_kudos k
                                               where k.post_id = w.id and k.uid <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')
                                               order by k.created_at desc limit 2)))
    from public.profiles pr where pr.id = w.uid;
$$;
revoke all on function public._wall_json(public.wall_posts) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. The TV switch (0019) on the boards re-created above
-- ---------------------------------------------------------------------------
select public._apply_tv_privacy();
