// In-memory Postgres (PGlite) test for 0019_go_live.sql. See tests/README.md.
// Agreement (terms + 18+), the "show me on the gym TV" switch on the public
// boards, Download my data, and the 30-minute logging window.
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
process.on("unhandledRejection", (e) => { console.log("ERROR:", e.message); process.exit(1); });
const R = process.argv[2] || new URL("../../supabase/migrations/", import.meta.url).pathname;
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated;
create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
create publication supabase_realtime;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage, auth to authenticated, anon; grant select, insert, update, delete on storage.objects to authenticated; grant select on storage.objects to anon;
grant execute on function auth.uid() to authenticated, anon;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;
`);
const files = fs.readdirSync(R).filter((f) => f.endsWith(".sql") && f < "0020").sort();
for (const f of files) await db.exec(fs.readFileSync(R + f, "utf8"));
// run 0019 a second time: must be safe
await db.exec(fs.readFileSync(R + "0019_go_live.sql", "utf8"));

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const q = async (sql) => (await db.query(sql)).rows;
const asRole = async (role, u, sql) => {
  await db.exec(`select set_config('app.uid','${u || ""}',false); set role ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec(`reset role; select set_config('app.uid','',false)`); }
};
const errAs = async (role, u, sql) => { try { await asRole(role, u, sql); return null; } catch (e) { return e; } };

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", S = "33333333-3333-4333-8333-333333333333";
for (const [id, e, n] of [[A, "asha@x.in", "Asha Rao"], [B, "bina@x.in", "Bina Shah"], [S, "staff@x.in", "Sam Desk"]]) {
  await db.exec(`insert into auth.users(id, email, raw_user_meta_data) values ('${id}', '${e}', '{"full_name":"${n}"}')`);
  await db.exec(`update public.profiles set display_name = '${n}' where id = '${id}'`);
}
await db.exec(`update public.profiles set is_staff = true where id = '${S}'`);

// ---- 1. agreement -----------------------------------------------------------
const p0 = (await q(`select terms_version, terms_accepted_at, age_confirmed_at, show_on_tv from public.profiles where id = '${A}'`))[0];
ok(p0.terms_version === null && p0.terms_accepted_at === null && p0.show_on_tv === true, "new member: not agreed yet, on the TV by default");
await asRole("authenticated", A, `update public.profiles set terms_version = '1.0', terms_accepted_at = now(), age_confirmed_at = now() where id = '${A}'`);
const p1 = (await q(`select terms_version, terms_accepted_at from public.profiles where id = '${A}'`))[0];
ok(p1.terms_version === null && p1.terms_accepted_at === null, "a member can't fake the agreement with a direct update");
ok(await errAs("anon", "", "select public.accept_terms('1.0')"), "signed out can't agree");
ok(await errAs("authenticated", A, "select public.accept_terms('v1; drop')"), "odd version text is refused");
const acc = (await asRole("authenticated", A, "select public.accept_terms('1.0') as r"))[0].r;
ok(acc && acc.terms_version === "1.0" && acc.terms_accepted_at && acc.age_confirmed_at, "accept_terms saves version + times " + JSON.stringify(acc));
await asRole("authenticated", A, `update public.profiles set display_name = 'Asha R' where id = '${A}'`);
const p2 = (await q(`select display_name, terms_version from public.profiles where id = '${A}'`))[0];
ok(p2.display_name === "Asha R" && p2.terms_version === "1.0", "normal profile edits still work and keep the agreement");
await db.exec(`update public.profiles set display_name = 'Asha Rao' where id = '${A}'`);

// ---- 2. TV switch -------------------------------------------------------------
for (const u of [A, B]) {
  const e = await errAs("authenticated", u, "select public.log_set('lat-pulldown-01', null, 40, 10)");
  ok(!e, "set logs " + (e && e.message));
}
const names = async (role, u) => (await asRole(role, u, "select name from public.machine_boards('all', 10, 0) where machine_id = 'lat-pulldown-01'")).map((r) => r.name).sort();
ok(JSON.stringify(await names("anon", "")) === JSON.stringify(["Asha", "Bina"]), "switch on: TV shows first names " + JSON.stringify(await names("anon", "")));
ok(await errAs("anon", "", "select public.set_show_on_tv(false)"), "signed out can't flip the switch");
const off = (await asRole("authenticated", A, "select public.set_show_on_tv(false) as r"))[0].r;
ok(off === false, "switch off saved");
ok(JSON.stringify(await names("anon", "")) === JSON.stringify(["Bina", "Member"]), "switch off: TV shows 'Member' " + JSON.stringify(await names("anon", "")));
ok((await names("authenticated", A)).includes("Asha"), "you still see your own name");
ok((await names("authenticated", B)).includes("Member"), "other members see 'Member'");
ok((await names("authenticated", S)).includes("Asha"), "staff still see the real name (prize desk)");
const sb = await asRole("anon", "", "select name from public.strength_boards('all', 10, 0)");
ok(!sb.some((r) => r.name === "Asha"), "strength boards respect the switch too");
const lo = await asRole("authenticated", B, "select * from public.leaderboard_overall()").catch(() => null);
ok(lo === null || !JSON.stringify(lo).includes("Asha"), "in-app overall board respects the switch");
const mb = await asRole("authenticated", B, "select * from public.machine_board('lat-pulldown-01')").catch((e) => { console.log(e.message); return null; });
ok(mb && JSON.stringify(mb).includes("Member") && !JSON.stringify(mb).includes("Asha"), "in-app machine board respects the switch " + JSON.stringify(mb && mb.map((r) => r.display_name || r.name)));
await asRole("authenticated", A, "select public.set_show_on_tv(true)");
ok((await names("anon", "")).includes("Asha"), "switch back on: name returns");

// every public board function still runs after the rewrite
for (const sql of [
  "select * from public.tv_boards()", "select * from public.tv_activity()", "select public.tv_feed()",
  "select * from public.machine_boards()", "select * from public.strength_boards()",
  "select * from public.season_board()", "select * from public.challenge_board(null)",
  "select * from public.season_division_board('men')", "select * from public.challenge_division_board(null, 'men')",
  "select public.rewards_overview()",
  "select * from public.leaderboard_overall()", "select * from public.leaderboard_machine('lat-pulldown-01')",
]) {
  const e = await errAs("anon", "", sql);
  ok(!e, `runs for the TV: ${sql} ${e ? e.message : ""}`);
  const e2 = await errAs("authenticated", A, sql);
  ok(!e2, `runs for a member: ${sql} ${e2 ? e2.message : ""}`);
}
for (const sql of ["select * from public.machine_board('lat-pulldown-01')", "select * from public.strength_board('lat-pulldown-01')", "select * from public.ranks_board()"]) {
  const e = await errAs("authenticated", A, sql);
  ok(!e, `in-app board runs: ${sql} ${e ? e.message : ""}`);
}
const rewritten = (await q(`select count(*)::int c from pg_proc where proname in ('tv_boards','machine_boards','strength_boards','season_board','challenge_board','season_division_board','challenge_division_board','rewards_overview','machine_board','strength_board','ranks_board','leaderboard_machine','leaderboard_overall','_div_leaders','_challenge_leaders') and prosrc like '%show_on_tv%'`))[0].c;
const missed = (await q(`select string_agg(proname, ', ') s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and prosrc ~ 'display_name' and prosrc !~ 'show_on_tv' and proname in ('tv_boards','machine_boards','strength_boards','season_board','challenge_board','season_division_board','challenge_division_board','rewards_overview','machine_board','strength_board','ranks_board','leaderboard_machine','leaderboard_overall','_div_leaders','_challenge_leaders')`))[0].s;
ok(!missed, "every board with names carries the switch (missed: " + missed + ")");
ok(rewritten >= 14, `public board functions carry the switch (${rewritten})`);
ok((await q("select public._apply_tv_privacy() as n"))[0].n === 0, "running the rewrite again changes nothing");
ok(await errAs("authenticated", A, "select public._apply_tv_privacy()"), "members can't run the rewrite");

// ---- 3. Download my data ------------------------------------------------------
ok(await errAs("anon", "", "select public.export_my_data()"), "signed out can't export");
const ex = (await asRole("authenticated", A, "select public.export_my_data() as r"))[0].r;
ok(ex.email === "asha@x.in" && ex.profile && ex.profile.display_name === "Asha Rao", "export has email + profile");
ok(Array.isArray(ex.set_logs) && ex.set_logs.length === 1 && ex.set_logs[0].uid === undefined, "export has own sets, no uid inside");
ok(Array.isArray(ex.machine_stats) && ex.machine_stats.length === 1, "export has PBs");
ok(!("code_scans" in ex) && !("tap_passes" in ex) && !("staff_actions" in ex), "card codes and staff records left out");
const exB = (await asRole("authenticated", B, "select public.export_my_data() as r"))[0].r;
ok(exB.email === "bina@x.in" && exB.set_logs.length === 1, "each member only gets their own");

// ---- 4. 30-minute window ------------------------------------------------------
const tr = (await q("select pass_minutes from public.tap_rules where id = 1"))[0];
ok(tr.pass_minutes === 30, "logging window is now 30 minutes");
const def = (await q("select column_default d from information_schema.columns where table_name = 'tap_rules' and column_name = 'pass_minutes'"))[0].d;
ok(String(def).trim() === "30", "default is 30 too (" + def + ")");
await db.exec("insert into public.machine_codes(code, machine_id, source, label) values ('QRAAAA1','lat-pulldown-01','qr','A')");
await asRole("authenticated", B, "select public.tap_in('QRAAAA1')");
const mins = (await q(`select round(extract(epoch from (expires_at - now())) / 60)::int m from public.tap_passes where uid = '${B}'`))[0].m;
ok(mins >= 29 && mins <= 30, `a new pass lasts 30 minutes (${mins})`);
await db.exec("update public.tap_rules set pass_minutes = 45 where id = 1");
await db.exec(fs.readFileSync(R + "0019_go_live.sql", "utf8"));
ok((await q("select pass_minutes from public.tap_rules where id = 1"))[0].pass_minutes === 45, "re-running never overrides a length staff picked");

// ---- 5. deleting an account removes the agreement with it -------------------
await db.exec(`delete from auth.users where id = '${A}'`);
ok((await q(`select count(*)::int c from public.profiles where id = '${A}'`))[0].c === 0, "account delete removes the profile + agreement");
await asRole("authenticated", B, "select public.tap_in('QRAAAA1')");
const scansB = (await q(`select count(*)::int c from public.code_scans where uid = '${B}'`))[0].c;
await db.exec(`delete from auth.users where id = '${B}'`);
const after = (await q("select count(*)::int c, count(uid)::int linked from public.code_scans"))[0];
ok(scansB >= 1 && after.linked === 0 && after.c >= scansB, "account delete unlinks card scans but keeps the count " + JSON.stringify(after));

console.log(`0019_go_live: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
