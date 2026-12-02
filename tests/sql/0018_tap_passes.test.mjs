// In-memory Postgres (PGlite) test for 0018_tap_passes.sql. See tests/README.md.
// Machine cards: private codes, scan counts per card, 60-minute tap passes and
// the log_set check that stops sets being added later from home.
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
const files = fs.readdirSync(R).filter((f) => f.endsWith(".sql") && f < "0019").sort();
for (const f of files) await db.exec(fs.readFileSync(R + f, "utf8"));
// run 0018 a second time: must be safe
await db.exec(fs.readFileSync(R + "0018_tap_passes.sql", "utf8"));

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const q = async (sql) => (await db.query(sql)).rows;
const asRole = async (role, u, sql) => {
  await db.exec(`select set_config('app.uid','${u || ""}',false); set role ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec(`reset role; select set_config('app.uid','',false)`); }
};
const errAs = async (role, u, sql) => { try { await asRole(role, u, sql); return null; } catch (e) { return e; } };
const tap = async (role, u, code, count = true) => (await asRole(role, u, `select public.tap_in('${code}', ${count}) as r`))[0].r;

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", S = "33333333-3333-4333-8333-333333333333";
for (const [id, e] of [[A, "a@x.in"], [B, "b@x.in"], [S, "s@x.in"]]) await db.exec(`insert into auth.users(id, email) values ('${id}', '${e}')`);
await db.exec(`update public.profiles set is_staff = true where id = '${S}'`);
await db.exec(`insert into public.machine_codes(code, machine_id, source, label) values
  ('QRAAAA1','lat-pulldown-01','qr','A'), ('NFAAAA1','lat-pulldown-01','nfc','A'), ('QRHHHH8','leg-press-08','qr','H')`);
await db.exec(`insert into public.machine_codes(code, machine_id, source, label, active) values ('OLDCODE','squat-07','qr','G', false)`);

// ---- 1. codes and passes are private ---------------------------------------
ok(await errAs("anon", "", "select * from public.machine_codes"), "anon can't read card codes");
ok(await errAs("authenticated", A, "select * from public.machine_codes"), "members can't read card codes");
ok(await errAs("authenticated", A, "select * from public.tap_passes"), "members can't read passes");
ok(await errAs("authenticated", A, "insert into public.tap_passes(uid, machine_id, code, source, expires_at) values ('" + A + "','leg-press-08','X','qr', now() + interval '1 day')"), "members can't write a pass themselves");
ok(await errAs("authenticated", A, "select * from public.card_ab_results"), "members can't read the A/B view");
ok(await errAs("authenticated", A, "select public._log_set_core('lat-pulldown-01', null, 40, 10)"), "the old log_set core can't be called by the app");
ok(await errAs("anon", "", "select public.log_set('lat-pulldown-01', null, 40, 10)"), "anon can't log a set");

// ---- 2. tap_in --------------------------------------------------------------
let r = await tap("anon", "", "NOPE123");
ok(r.ok === false && r.reason === "unknown", "unknown code -> not ok");
r = await tap("anon", "", "bad code!");
ok(r.ok === false, "malformed code -> not ok");
r = await tap("anon", "", "OLDCODE");
ok(r.ok === false, "a switched-off code doesn't work");
const ev0 = (await q("select count(*)::int c from public.tap_events"))[0].c;
r = await tap("anon", "", "QRAAAA1");
ok(r.ok && r.machine_id === "lat-pulldown-01" && r.source === "qr" && r.pass === false && r.reason === "signed_out", "signed out: opens the machine, no pass");
r = await tap("authenticated", A, "qraaaa1");
ok(r.ok && r.pass === true && r.expires_at, "signed in (lower case code): gets a pass");
const mins = (await q(`select round(extract(epoch from (expires_at - now())) / 60)::int m from public.tap_passes where uid = '${A}'`))[0].m;
ok(mins >= 59 && mins <= 60, `pass lasts 60 minutes (${mins})`);
r = await tap("authenticated", A, "QRAAAA1", false);
ok(r.pass === true, "re-claim after sign-in gives a pass");
const scans = (await q("select count(*)::int c from public.code_scans where code = 'QRAAAA1'"))[0].c;
ok(scans === 2, `scans counted once each, re-claim not counted (${scans})`);
const ev1 = (await q("select count(*)::int c from public.tap_events"))[0].c;
ok(ev1 - ev0 === 2, "the old 'most tapped machines' panel still gets the scans");
r = await tap("authenticated", A, "NFAAAA1");
ok(r.source === "nfc", "NFC code reports nfc");

// ---- 3. log_set: switched off = as before -----------------------------------
let e = await errAs("authenticated", B, "select public.log_set('lat-pulldown-01', null, 40, 10)");
ok(!e, "switched off: a set logs without a pass " + (e && e.message));

// ---- 4. switched on ---------------------------------------------------------
await db.exec("update public.tap_rules set require_pass = true where id = 1");
e = await errAs("authenticated", B, "select public.log_set('lat-pulldown-01', null, 40, 10)");
ok(e && e.code === "RK006" && /Scan or tap the card/.test(e.message), "switched on: no pass -> RK006 with a clear message");
e = await errAs("authenticated", A, "select public.log_set('lat-pulldown-01', null, 42.5, 10)");
ok(!e, "switched on: with a live pass the set logs " + (e && e.message));
e = await errAs("authenticated", A, "select public.log_set('leg-press-08', null, 80, 10)");
ok(e && e.code === "RK006", "a pass for one machine doesn't log on another");
await db.exec(`update public.tap_passes set expires_at = now() - interval '1 minute' where uid = '${A}'`);
e = await errAs("authenticated", A, "select public.log_set('lat-pulldown-01', null, 42.5, 10)");
ok(e && e.code === "RK006", "after the pass runs out (from home later) -> refused");
r = await tap("authenticated", A, "QRAAAA1");
e = await errAs("authenticated", A, "select public.log_set('lat-pulldown-01', null, 42.5, 8)");
ok(r.pass && (!e || e.code === "RK005"), "scan again -> past the pass check " + (e && e.code + " " + e.message));

// ---- 5. pass length and opening hours ---------------------------------------
await db.exec("update public.tap_rules set pass_minutes = 30 where id = 1");
await tap("authenticated", B, "QRHHHH8");
const m2 = (await q(`select round(extract(epoch from (max(expires_at) - now())) / 60)::int m from public.tap_passes where uid = '${B}'`))[0].m;
ok(m2 >= 29 && m2 <= 30, `pass length follows the setting (${m2})`);
const nowIst = (await q("select to_char((now() at time zone 'Asia/Kolkata'), 'HH24:MI') t"))[0].t;
await db.exec(`update public.tap_rules set open_from = ((now() at time zone 'Asia/Kolkata')::time + interval '1 hour'), open_until = ((now() at time zone 'Asia/Kolkata')::time + interval '2 hours') where id = 1`);
r = await tap("authenticated", B, "QRHHHH8");
ok(r.ok && r.pass === false && r.reason === "closed", "outside opening hours: page opens, no pass (" + nowIst + ")");
await db.exec(`update public.tap_rules set open_from = ((now() at time zone 'Asia/Kolkata')::time - interval '1 hour'), open_until = ((now() at time zone 'Asia/Kolkata')::time + interval '1 hour') where id = 1`);
r = await tap("authenticated", B, "QRHHHH8");
ok(r.pass === true, "inside opening hours: pass");
await db.exec("update public.tap_rules set open_from = null, open_until = null, pass_minutes = 60 where id = 1");

// ---- 6. A/B results + staff read --------------------------------------------
const ab = await q("select * from public.card_ab_results");
const a = ab.find((x) => x.card === "A" && x.source === "qr");
ok(a && Number(a.scans) === 3 && Number(a.scans_signed_in) === 2, "A/B view counts scans per card " + JSON.stringify(a));
ok(Number(a.first_time_members) === 1, "first-time members per card");
const h = ab.find((x) => x.card === "H");
ok(h && Number(h.first_time_members) === 1, "member B's first card was H");
const staffRows = await asRole("authenticated", S, "select count(*)::int c from public.code_scans");
const memberRows = await asRole("authenticated", A, "select count(*)::int c from public.code_scans");
ok(staffRows[0].c > 0 && memberRows[0].c === 0, "staff can read scans, members can't");

// ---- 7. account delete removes passes ---------------------------------------
await db.exec(`delete from auth.users where id = '${B}'`);
ok((await q(`select count(*)::int c from public.tap_passes where uid = '${B}'`))[0].c === 0, "deleting an account removes its passes");

console.log(`0018_tap_passes: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
