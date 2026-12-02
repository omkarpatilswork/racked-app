-- 0017_safe_where.sql -- Nov 2026
--
-- Fix: "DELETE requires a WHERE clause" when saving prizes in R&R Controls.
--
-- Supabase checks every UPDATE and DELETE that comes in through the app
-- (pg-safeupdate) and refuses ones without a WHERE, even inside our own
-- functions. Three functions emptied a whole table that way:
--   admin_save_prizes      (R&R -> This week's prize -> Save prizes)
--   admin_clear_feedback   (Staff -> Feedback -> clear all)
--   admin_reset_all_data   (Staff -> danger zone -> reset all data)
-- They're the same as before, with "where true" added (a WHERE that keeps
-- every row, so they do exactly what they did). Nothing else changes.
-- Safe to run more than once. tests/sql/0017_safe_where.test.mjs checks that
-- no function in the database has a bare UPDATE / DELETE left.

create or replace function public.admin_save_prizes(p_prizes jsonb, p_apply_current boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season bigint;
  e jsonb;
  i int := 0;
begin
  perform public._require_staff();
  if jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) > 20 then
    raise exception 'Up to 20 prize rows' using errcode = '22023';
  end if;
  delete from public.prize_templates where true; -- where true: see the note at the top
  for e in select * from jsonb_array_elements(p_prizes) loop
    i := i + 1;
    insert into public.prize_templates (rank_from, rank_to, title, description, sponsor_ids, reward_id, sort, image_url)
    values ((e->>'rank_from')::int, coalesce((e->>'rank_to')::int, (e->>'rank_from')::int), left(trim(e->>'title'), 90),
            nullif(left(trim(coalesce(e->>'description', '')), 300), ''),
            coalesce(array(select jsonb_array_elements_text(coalesce(e->'sponsor_ids', '[]'::jsonb))), '{}'),
            nullif(e->>'reward_id', '')::bigint, i, nullif(trim(coalesce(e->>'image_url', '')), ''));
  end loop;
  if p_apply_current then
    v_season := public._ensure_current_season();
    if (select awarded_at from public.seasons where id = v_season) is null then
      delete from public.season_prizes where season_id = v_season;
      insert into public.season_prizes (season_id, rank_from, rank_to, title, description, sponsor_ids, reward_id, sort, image_url)
      select v_season, rank_from, rank_to, title, description, sponsor_ids, reward_id, sort, image_url from public.prize_templates;
    end if;
  end if;
  perform public._log_staff_action('save_prizes', null, null, jsonb_array_length(p_prizes) || ' prize rows saved');
end;
$$;
revoke all on function public.admin_save_prizes(jsonb, boolean) from public, anon;
grant execute on function public.admin_save_prizes(jsonb, boolean) to authenticated;

create or replace function public.admin_clear_feedback(p_machine_id text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if p_machine_id is null then
    delete from public.feedback where true;
  else
    delete from public.feedback where machine_id = p_machine_id;
  end if;
end;
$$;
revoke all on function public.admin_clear_feedback(text) from public, anon;
grant execute on function public.admin_clear_feedback(text) to authenticated;

create or replace function public.admin_reset_all_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  delete from public.post_kudos where true;
  delete from public.set_logs where true;
  delete from public.machine_stats where true;
  delete from public.tap_events where true;
  delete from public.feedback where true;
  delete from public.attendance where true;
  delete from public.member_notices where true;
  delete from public.season_winners where true;
  delete from public.redemptions where true;
  delete from public.reward_codes where redemption_id is not null; -- already seen by someone
  delete from public.xp_ledger where true;
  delete from public.sponsor_clicks where true;
  delete from public.seasons where true;
  update public.challenges set awarded_at = null where awarded_at is not null;
  perform public._log_staff_action('reset_all', null, null, 'All gym activity data wiped (incl. XP, rewards, seasons)');
end;
$$;
revoke all on function public.admin_reset_all_data() from public, anon;
grant execute on function public.admin_reset_all_data() to authenticated;
