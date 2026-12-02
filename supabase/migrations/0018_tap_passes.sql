-- 0018_tap_passes.sql
-- Machine cards v1 (Nov 2026): every machine gets a 2.9 x 2.9 in card with a
-- QR code and an NFC tag behind it. Both open a short link,
-- racked.site/t/<code>. This migration:
--
--   * keeps the card codes in the database only (machine_codes), never in the
--     app's code, so nobody can read them out of the website;
--   * counts every scan per card (code_scans) so the 10 bottom lines on the
--     cards can be compared (A/B test), and keeps the old "most tapped
--     machines" panel fed (tap_events);
--   * gives a signed-in member a "tap pass" for that machine when they scan or
--     tap (tap_passes), valid for 60 minutes by default;
--   * when switched on (tap_rules.require_pass), log_set only accepts a set
--     if the member holds a live pass for that machine. So nobody can add
--     sets from home later with a saved link: it has to be a scan or tap in
--     the last hour. No location or other phone permission is asked.
--   * optional opening hours (IST): outside them a scan opens the machine
--     page but gives no pass.
--
-- Switched OFF when this runs (require_pass = false), so nothing changes for
-- members until the new cards are on the machines. Then:
--   update public.tap_rules set require_pass = true where id = 1;
-- The codes themselves are added with a separate, private SQL file (not in
-- this repository).
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Settings (one row)
-- ---------------------------------------------------------------------------
create table if not exists public.tap_rules (
  id int primary key default 1 check (id = 1),
  require_pass boolean not null default false,
  pass_minutes int not null default 60 check (pass_minutes between 5 and 240),
  open_from time,
  open_until time,
  updated_at timestamptz not null default now()
);
insert into public.tap_rules (id) values (1) on conflict (id) do nothing;
alter table public.tap_rules enable row level security;
revoke all on public.tap_rules from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Card codes (private: no client can read them)
-- ---------------------------------------------------------------------------
create table if not exists public.machine_codes (
  code text primary key check (code ~ '^[A-Z0-9]{5,12}$'),
  machine_id text not null check (length(machine_id) between 1 and 64),
  source text not null check (source in ('nfc', 'qr')),
  label text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.machine_codes enable row level security;
revoke all on public.machine_codes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Passes: who scanned which machine, valid until when
-- ---------------------------------------------------------------------------
create table if not exists public.tap_passes (
  id bigint generated always as identity primary key,
  uid uuid not null references auth.users (id) on delete cascade,
  machine_id text not null,
  code text not null,
  source text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists tap_passes_live_idx on public.tap_passes (uid, machine_id, expires_at desc);
alter table public.tap_passes enable row level security;
revoke all on public.tap_passes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scans per card (for the A/B test). Staff can read; nobody writes directly.
-- ---------------------------------------------------------------------------
create table if not exists public.code_scans (
  id bigint generated always as identity primary key,
  code text not null,
  machine_id text not null,
  source text not null,
  label text,
  uid uuid,
  signed_in boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists code_scans_code_idx on public.code_scans (code, created_at desc);
alter table public.code_scans enable row level security;
revoke all on public.code_scans from anon, authenticated;
grant select on public.code_scans to authenticated;
drop policy if exists "staff read card scans" on public.code_scans;
create policy "staff read card scans" on public.code_scans for select using (public.is_staff());

-- ---------------------------------------------------------------------------
-- tap_in(code): called by racked.site/t/<code>. Anyone (signed in or not).
-- Returns {ok, machine_id, source, pass, expires_at, reason}.
-- p_count = false when the app re-claims a pass right after sign-in, so the
-- same scan isn't counted twice.
-- ---------------------------------------------------------------------------
drop function if exists public.tap_in(text);
create or replace function public.tap_in(p_code text, p_count boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_uid uuid := auth.uid();
  v_row public.machine_codes;
  v_rules public.tap_rules;
  v_now time;
  v_open boolean := true;
  v_exp timestamptz;
begin
  if v_code !~ '^[A-Z0-9]{5,12}$' then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  select * into v_row from public.machine_codes where code = v_code and active;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;

  -- count the scan; at most 120 a minute per card, so a script can't flood it
  if p_count and (select count(*) from public.code_scans where code = v_code and created_at > now() - interval '1 minute') < 120 then
    insert into public.code_scans (code, machine_id, source, label, uid, signed_in)
    values (v_code, v_row.machine_id, v_row.source, v_row.label, v_uid, v_uid is not null);
    insert into public.tap_events (machine_id, uid, source)
    values (v_row.machine_id, v_uid, v_row.source);
  end if;

  select * into v_rules from public.tap_rules where id = 1;

  if v_uid is null then
    return jsonb_build_object('ok', true, 'machine_id', v_row.machine_id, 'source', v_row.source, 'pass', false, 'reason', 'signed_out');
  end if;

  if v_rules.open_from is not null and v_rules.open_until is not null then
    v_now := (now() at time zone 'Asia/Kolkata')::time;
    if v_rules.open_from <= v_rules.open_until then
      v_open := v_now between v_rules.open_from and v_rules.open_until;
    else
      v_open := v_now >= v_rules.open_from or v_now <= v_rules.open_until;
    end if;
  end if;
  if not v_open then
    return jsonb_build_object('ok', true, 'machine_id', v_row.machine_id, 'source', v_row.source, 'pass', false, 'reason', 'closed');
  end if;

  -- tidy this member's old passes, then give a new one
  delete from public.tap_passes where uid = v_uid and expires_at < now() - interval '7 days';
  v_exp := now() + make_interval(mins => coalesce(v_rules.pass_minutes, 60));
  insert into public.tap_passes (uid, machine_id, code, source, expires_at)
  values (v_uid, v_row.machine_id, v_code, v_row.source, v_exp);

  return jsonb_build_object('ok', true, 'machine_id', v_row.machine_id, 'source', v_row.source, 'pass', true, 'expires_at', v_exp);
end;
$$;
revoke all on function public.tap_in(text, boolean) from public;
grant execute on function public.tap_in(text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- log_set: same as before, plus the pass check when switched on.
-- The original becomes _log_set_core (not callable by the app).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'log_set')
     and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = '_log_set_core') then
    alter function public.log_set(text, text, numeric, int) rename to _log_set_core;
  end if;
end $$;
revoke all on function public._log_set_core(text, text, numeric, int) from public, anon, authenticated;

create or replace function public.log_set(
  p_machine_id text,
  p_mode text,
  p_weight numeric,
  p_reps int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce((select require_pass from public.tap_rules where id = 1), false)
     and auth.uid() is not null
     and not exists (
       select 1 from public.tap_passes
       where uid = auth.uid() and machine_id = p_machine_id and expires_at > now()
     ) then
    raise exception using errcode = 'RK006', message = 'Scan or tap the card on this machine to log a set.';
  end if;
  return public._log_set_core(p_machine_id, p_mode, p_weight, p_reps);
end;
$$;
revoke all on function public.log_set(text, text, numeric, int) from public, anon;
grant execute on function public.log_set(text, text, numeric, int) to authenticated;

-- ---------------------------------------------------------------------------
-- A/B results, for the Supabase SQL Editor only:
--   select * from public.card_ab_results;
-- ---------------------------------------------------------------------------
create or replace view public.card_ab_results with (security_invoker = true) as
select
  c.label as card,
  c.machine_id,
  c.source,
  (select count(*) from public.code_scans s where s.code = c.code) as scans,
  (select count(*) from public.code_scans s where s.code = c.code and s.signed_in) as scans_signed_in,
  (select count(distinct s.uid) from public.code_scans s where s.code = c.code) as members,
  -- members whose very first signed-in scan was this card
  (select count(*) from public.code_scans s
     where s.code = c.code and s.signed_in
       and s.id = (select min(s2.id) from public.code_scans s2 where s2.uid = s.uid and s2.signed_in)) as first_time_members
from public.machine_codes c
order by c.label, c.source;
revoke all on public.card_ab_results from anon, authenticated;
