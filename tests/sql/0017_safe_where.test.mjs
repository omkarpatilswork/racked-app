// In-memory Postgres (PGlite) test for 0017_safe_where.sql. See tests/README.md.
// Supabase refuses UPDATE / DELETE without a WHERE that come in through the
// app (pg-safeupdate: "DELETE requires a WHERE clause"). PGlite can't load
// that check, so this test reads every function in the database after all
// migrations and fails if one still has a bare UPDATE / DELETE, then runs the
// three fixed functions.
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
const files = fs.readdirSync(R).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) await db.exec(fs.readFileSync(R + f, "utf8"));

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const q = async (sql) => (await db.query(sql)).rows;
const asRole = async (role, u, sql) => {
  await db.exec(`select set_config('app.uid','${u || ""}',false); set role ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec(`reset role; select set_config('app.uid','',false)`); }
};
const errAs = async (role, u, sql) => { try { await asRole(role, u, sql); return null; } catch (e) { return e; } };

// ---- 1. no bare UPDATE / DELETE left in any function -----------------------
function bare(src) {
  const b = src.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''");
  const out = [];
  for (const st of b.split(";")) {
    const re = /(?:^|\bthen\b|\bloop\b|\belse\b|\bbegin\b)\s*(delete\s+from|update)\s+([a-z_.]+)/gi;
    let m;
    while ((m = re.exec(st))) {
      const t = st.slice(m.index + m[0].toLowerCase().lastIndexOf(m[1].toLowerCase()));
      let flat = t, prev;
      do { prev = flat; flat = flat.replace(/\([^()]*\)/g, " "); } while (prev !== flat);
      const isDml = /^update\s+[a-z_.]+\s+(?:as\s+\w+\s+|\w+\s+)?set\b/i.test(flat) || /^delete\s+from/i.test(flat);
      if (isDml && !/\bwhere\b/i.test(flat)) out.push(t.replace(/\s+/g, " ").trim().slice(0, 70));
    }
  }
  return out;
}
const fns = await q(`select p.proname as name, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`);
const found = fns.flatMap((f) => bare(f.src).map((s) => `${f.name}: ${s}`));
ok(fns.length > 100, `read the functions (${fns.length})`);
ok(found.length === 0, "no function has an UPDATE / DELETE without WHERE:\n  " + found.join("\n  "));
// the checker itself catches the old versions
ok(bare("begin delete from public.prize_templates; end").length === 1 && bare("begin update public.x set a = (select 1 where true); end").length === 1, "checker catches bare statements (incl. a WHERE only inside a sub-query)");
ok(bare("begin delete from public.x where true; update public.y set a = 1 where id = 2; insert into z values (1) on conflict (id) do update set a = 2; end").length === 0, "checker allows WHERE true / WHERE id / ON CONFLICT DO UPDATE");

// ---- 2. the three fixed functions still do their job ------------------------
const S = "11111111-1111-1111-1111-111111111111", M = "22222222-2222-2222-2222-222222222222";
await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values ('${S}','staff@x.com','{"full_name":"Sam Staff"}'),('${M}','mem@x.com','{"full_name":"Mia Member"}')`);
await db.exec(`update public.profiles set is_staff = true where id = '${S}'`);
const prizes = (rows) => `select public.admin_save_prizes('${JSON.stringify(rows)}'::jsonb, true)`;
const three = [
  { rank_from: 1, rank_to: 1, title: "Adidas jersey", sponsor_ids: ["jersey-drip"] },
  { rank_from: 2, rank_to: 2, title: "Discovery Box", sponsor_ids: ["clean-crate"] },
  { rank_from: 3, rank_to: 10, title: "Partner coupons", sponsor_ids: ["jersey-drip", "clean-crate"] },
];
ok((await errAs("authenticated", S, prizes(three))) === null, "staff: Save prizes works");
let t = await q(`select title from public.prize_templates order by sort`);
ok(t.map((x) => x.title).join() === "Adidas jersey,Discovery Box,Partner coupons", "prize list saved: " + t.map((x) => x.title).join());
let cur = await q(`select title from public.season_prizes where season_id = (select max(id) from public.seasons) order by sort`);
ok(cur.map((x) => x.title).join() === "Adidas jersey,Discovery Box,Partner coupons", "and this week's prizes changed too");
ok((await errAs("authenticated", S, prizes([{ rank_from: 1, rank_to: 1, title: "Adidas jersey" }]))) === null && (await q(`select count(*)::int as n from public.prize_templates`))[0].n === 1, "saving again replaces the list (old rows gone)");
ok((await errAs("authenticated", M, prizes(three)))?.message?.toLowerCase().includes("staff"), "members can't save prizes");

await db.exec(`insert into public.feedback (uid, machine_id, rating, comment) values ('${M}', 'lat-pulldown-01', 3, 'seat wobbles'), ('${M}', 'leg-press-08', 2, 'pin stuck')`);
ok((await errAs("authenticated", S, `select public.admin_clear_feedback(null)`)) === null && (await q(`select count(*)::int as n from public.feedback`))[0].n === 0, "staff: clear all feedback works");
ok((await errAs("authenticated", M, `select public.admin_clear_feedback(null)`)) !== null, "members can't clear feedback");

await db.exec(`update public.challenges set awarded_at = now() where id = (select min(id) from public.challenges)`);
ok((await errAs("authenticated", S, `select public.admin_reset_all_data()`)) === null, "staff: reset all data works");
ok((await q(`select count(*)::int as n from public.challenges where awarded_at is not null`))[0].n === 0 && (await q(`select count(*)::int as n from public.seasons`))[0].n === 0, "reset all: challenges un-awarded, seasons gone");
ok((await q(`select count(*)::int as n from public.prize_templates`))[0].n === 1, "reset all: prize settings kept");

// ---- 3. re-run safe ---------------------------------------------------------
await db.exec(fs.readFileSync(R + "0017_safe_where.sql", "utf8"));
ok((await errAs("authenticated", S, prizes(three))) === null, "re-run 0017: Save prizes still works");
ok((await errAs("anon", null, `select public.admin_clear_feedback(null)`)) !== null, "signed-out visitors can't call the staff functions");

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
