// In-memory Postgres (PGlite) test for 0020_gym_page.sql. See tests/README.md.
// The gym page, coach profiles, the Coach badge on the boards, prizes for
// members only, the staff editor and the counts.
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
const files = fs.readdirSync(R).filter((f) => f.endsWith(".sql") && f < "0021").sort();
for (const f of files) await db.exec(fs.readFileSync(R + f, "utf8"));
// run 0020 a second time: must be safe
await db.exec(fs.readFileSync(R + "0020_gym_page.sql", "utf8"));

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const q = async (sql) => (await db.query(sql)).rows;
const asRole = async (role, u, sql) => {
  await db.exec(`select set_config('app.uid','${u || ""}',false); set role ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec(`reset role; select set_config('app.uid','',false)`); }
};
const errAs = async (role, u, sql) => { try { await asRole(role, u, sql); return null; } catch (e) { return e; } };
const lit = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;
const one = async (role, u, sql) => (await asRole(role, u, sql))[0].r;

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222",
  V = "44444444-4444-4444-8444-444444444444", S = "33333333-3333-4333-8333-333333333333";
for (const [id, e, n] of [[A, "asha@x.in", "Asha Rao"], [B, "bo@x.in", "Bo Lee"], [V, "vik@x.in", "Vikram Joshi"], [S, "staff@x.in", "Sam Desk"]]) {
  await db.exec(`insert into auth.users(id, email, raw_user_meta_data) values ('${id}', '${e}', '{"full_name":"${n}"}')`);
  await db.exec(`update public.profiles set display_name = '${n}' where id = '${id}'`);
}
await db.exec(`update public.profiles set is_staff = true where id = '${S}'`);
const body = (u, d, kg) => asRole("authenticated", u, `select public.set_my_body('${d}', ${kg})`);
const L = async (u, m, w, r) => { await asRole("authenticated", u, `select public.log_set('${m}', null, ${w}, ${r})`); await db.exec(`update public.set_logs set created_at = created_at - interval '9 seconds'`); };
await body(A, "women", 60); await body(B, "men", 80); await body(V, "men", 85);

// ---- 1. off by default -------------------------------------------------------
let g = await one("anon", "", "select public.gym_page() r");
ok(g.on === false && !g.plans && !g.coaches, "page is off until staff switch it on " + JSON.stringify(g));
g = await one("authenticated", A, "select public.gym_page() r");
ok(g.on === false && !g.plans, "members don't see it while it's off either");
g = await one("authenticated", S, "select public.gym_page() r");
ok(g.on === false && g.preview === true && Array.isArray(g.plans), "staff get a preview while it's off");
ok((await one("anon", "", "select public.gym_coach('anyone') r")).on === false, "coach profiles are off too");

// ---- 2. only staff edit --------------------------------------------------------
for (const sql of ["select public.admin_gym_data()", `select public.admin_save_gym_page(${lit({ show_gym_page: true })})`,
  `select public.admin_save_gym_plan(${lit({ name: "X", price: 1 })})`, "select public.admin_delete_gym_plan(1)",
  `select public.admin_save_gym_coach(${lit({ name: "X" })})`, "select public.admin_delete_gym_coach(1)", "select public.admin_sort_gym('plans', array[1]::bigint[])"]) {
  ok(await errAs("anon", "", sql), "signed out can't: " + sql);
  ok(await errAs("authenticated", A, sql), "members can't: " + sql);
}
ok(await errAs("anon", "", "select * from public.gym_plans"), "no direct reads of plans");
ok(await errAs("authenticated", A, "select * from public.gym_coaches"), "no direct reads of coaches");
ok(await errAs("authenticated", A, "select * from public.gym_events"), "no direct reads of counts");

// ---- 3. the details ------------------------------------------------------------
ok(await errAs("authenticated", S, `select public.admin_save_gym_page(${lit({ gym_desk_phone: "12345" })})`), "a short WhatsApp number is refused");
ok(await errAs("authenticated", S, `select public.admin_save_gym_page(${lit({ gym_about: "Visit www.club360.com for offers" })})`), "no links in About");
ok(await errAs("authenticated", S, `select public.admin_save_gym_page(${lit({ gym_map_url: "javascript:alert(1)" })})`), "map link must be https");
await asRole("authenticated", S, `select public.admin_save_gym_page(${lit({
  show_gym_page: true, gym_about: "  A big strength floor.\n\n\n\nCoaches from 6 am.  ", gym_desk_phone: "+91 98765-43210",
  gym_hours: { week: ["05:30", "23:00"], sun: ["7:00", "13:00"], mon: ["x"] }, gym_address: "  Kharadi,   Pune ",
  gym_map_url: "https://maps.app.goo.gl/abc", gym_photos: ["https://x.supabase.co/a.jpg", "http://bad.jpg", 4, "https://x.supabase.co/b.jpg"],
  gym_amenities: ["Showers", "showers", "  Lockers ", "", "Steam room", "A very very very long amenity name here"], gym_price_note: "Prices incl. GST", gym_free_trial: true,
})})`);
let s = (await q("select * from public.rr_settings where id = 1"))[0];
ok(s.show_gym_page === true && s.gym_desk_phone === "919876543210", "page on, phone saved as digits with the country code: " + s.gym_desk_phone);
ok(s.gym_about === "A big strength floor.\n\nCoaches from 6 am.", "about trimmed: " + JSON.stringify(s.gym_about));
ok(JSON.stringify(s.gym_hours) === JSON.stringify({ sun: null, week: ["05:30", "23:00"] }), "hours cleaned (bad times dropped) " + JSON.stringify(s.gym_hours));
ok(s.gym_address === "Kharadi, Pune", "address tidied");
ok(JSON.stringify(s.gym_photos) === JSON.stringify(["https://x.supabase.co/a.jpg", "https://x.supabase.co/b.jpg"]), "only https photo links " + JSON.stringify(s.gym_photos));
ok(JSON.stringify(s.gym_amenities) === JSON.stringify(["Showers", "Lockers", "Steam room", "A very very very long am"]), "amenities: no repeats, short " + JSON.stringify(s.gym_amenities));
await asRole("authenticated", S, `select public.admin_save_gym_page(${lit({ gym_price_note: "incl. GST" })})`);
s = (await q("select * from public.rr_settings where id = 1"))[0];
ok(s.gym_price_note === "incl. GST" && s.gym_desk_phone === "919876543210" && s.show_gym_page, "saving one field keeps the others");
ok((await q("select count(*)::int c from public.staff_actions where action = 'save_gym_page'"))[0].c === 2, "every save goes in the staff log");

// ---- 4. plans ------------------------------------------------------------------
const plan = (p) => asRole("authenticated", S, `select public.admin_save_gym_plan(${lit(p)}) r`).then((r) => Number(r[0].r));
ok(await errAs("authenticated", S, `select public.admin_save_gym_plan(${lit({ name: "", price: 300 })})`), "a plan needs a name");
ok(await errAs("authenticated", S, `select public.admin_save_gym_plan(${lit({ name: "Day", price: "lots" })})`), "price must be a number");
const pDay = await plan({ name: "Day pass", length: "1 day", price: 300 });
const pMon = await plan({ name: "Monthly", length: "1 month", price: 2500, mrp: 2000, includes: ["All floors", "Locker"] });
const pYear = await plan({ name: "Yearly", length: "12 months", price: 18000, mrp: 24000, includes: ["A", "B", "C", "D", "E"], best: true });
const pQ = await plan({ name: "Quarterly", length: "3 months", price: 6500, best: true });
const pHidden = await plan({ name: "Couple", price: 32000, active: false });
let plans = await q("select * from public.gym_plans order by sort");
ok(plans.map((p) => p.name).join(",") === "Day pass,Monthly,Yearly,Quarterly,Couple", "new plans go to the end");
ok(plans.find((p) => p.name === "Monthly").mrp === null, "an MRP below the price is dropped");
ok(plans.find((p) => p.name === "Yearly").includes.length === 4, "at most 4 'included' lines");
ok(plans.filter((p) => p.best).map((p) => p.name).join() === "Quarterly", "only one Best value");
ok((await q("select gym_prices_updated_at is not null as d from public.rr_settings"))[0].d, "price date set");
await asRole("authenticated", S, `select public.admin_sort_gym('plans', array[${pYear}, ${pDay}, ${pMon}, ${pQ}, ${pHidden}]::bigint[])`);
await asRole("authenticated", S, `select public.admin_delete_gym_plan(${pHidden})`);
await plan({ id: pHidden, name: "gone", price: 1 }).then(() => ok(false, "saving a deleted plan fails"), () => ok(true, ""));

// ---- 5. coaches ----------------------------------------------------------------
const coach = (p) => asRole("authenticated", S, `select public.admin_save_gym_coach(${lit(p)}) r`).then((r) => Number(r[0].r));
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ name: "Vik", bio: "DM me on instagram.com/vik" })})`), "no links in the bio");
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ name: "Vik", bio: "x".repeat(281) })})`), "bio is 280 letters at most");
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ name: "Vik", role: "boss" })})`), "role must be one of the four");
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ name: "vik@x.in" })})`), "no emails as names");
const cV = await coach({
  name: "Vikram  Joshi", role: "head", years: 9, cert: "ACE", specialties: ["Strength", "Powerlifting", "strength", "Beginners", "Form checks", "Mobility", "Extra"],
  bio: "Strong basics first, then we chase numbers.", photos: ["https://x.supabase.co/v1.jpg", "ftp://no"],
  rates: [{ label: "1 session · 60 min", price: 800 }, { label: "12 sessions", price: "8000" }, { label: "", price: 5 }, { label: "bad", price: "abc" }],
  timings: "Mon–Sat, 6–11 am", instagram: "https://instagram.com/Vikram.Lifts/", uid: V, house_name: "Vik",
});
let c = (await q(`select * from public.gym_coaches where id = ${cV}`))[0];
ok(c.slug === "vikram-joshi" && c.name === "Vikram Joshi", "slug made from the name: " + c.slug);
ok(JSON.stringify(c.specialties) === JSON.stringify(["Strength", "Powerlifting", "Beginners", "Form checks", "Mobility"]), "5 specialties, no repeats " + JSON.stringify(c.specialties));
ok(c.photos.length === 1 && c.rates.length === 2 && c.rates[1].price === 8000, "photos https only, rates cleaned " + JSON.stringify(c.rates));
ok(c.instagram === "vikram.lifts", "instagram handle cleaned: " + c.instagram);
const cV2 = await coach({ name: "Vikram Joshi", role: "trainer" });
ok((await q(`select slug from public.gym_coaches where id = ${cV2}`))[0].slug === "vikram-joshi-2", "same name gets its own link");
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ id: cV2, name: "Other", uid: V })})`), "one account = one coach");
ok(await errAs("authenticated", S, `select public.admin_save_gym_coach(${lit({ id: cV2, name: "Other", house_name: "vik" })})`), "one house-lift name = one coach");
await coach({ id: cV, name: "Vikram Joshi", role: "head", years: 9, cert: "ACE", specialties: ["Strength", "Powerlifting"], bio: "Strong basics first.",
  photos: ["https://x.supabase.co/v1.jpg"], rates: [{ label: "1 session · 60 min", price: 800 }, { label: "12 sessions", price: 8000 }], uid: V, house_name: "Vik" });
ok((await q(`select slug from public.gym_coaches where id = ${cV}`))[0].slug === "vikram-joshi", "the link stays when you edit");
const cSneha = await coach({ name: "Sneha Kulkarni", role: "pt", rates: [{ label: "1 session", price: 700 }], active: false });
await asRole("authenticated", S, `select public.admin_delete_gym_coach(${cV2})`);

// ---- 6. what the public page shows -----------------------------------------------
g = await one("anon", "", "select public.gym_page() r");
ok(g.on === true && !g.preview, "anyone can open the page once it's on");
ok(g.plans.map((p) => p.name).join(",") === "Yearly,Day pass,Monthly,Quarterly", "plans in staff's order, hidden ones left out " + g.plans.map((p) => p.name));
ok(g.coaches.length === 1 && g.coaches[0].slug === "vikram-joshi" && g.coaches[0].from_price === 800, "shown coaches only, with 'from' price");
ok(g.desk === "919876543210" && g.free_trial === true && g.hours.week[0] === "05:30", "front desk WhatsApp, trial, hours");
const gs = JSON.stringify(g);
ok(!gs.includes(V) && !gs.includes("house_name") && !gs.includes("vik@x.in"), "no ids, emails or house-lift names on the page");
ok(typeof g.today === "number", "lifted-today count");

// ---- 7. the badge on the boards ----------------------------------------------------
await L(B, "lat-pulldown-01", 60, 10);  // 75
await L(V, "lat-pulldown-01", 80, 8);   // 94
await L(A, "lat-pulldown-01", 45, 10);  // 75
await asRole("authenticated", S, `select public.admin_save_house_lift(${lit({ machine_id: "leg-press-08", name: "Vik", weight: 200, reps: 6, body_kg: 85, division: "men" })})`);
await asRole("authenticated", S, `select public.admin_save_house_lift(${lit({ machine_id: "leg-press-08", name: "Ravi", weight: 100, reps: 6, body_kg: 80, division: "men" })})`);
let tv = await asRole("anon", "", "select * from public.strength_boards('all', 5, 0)");
const tvV = tv.find((r) => r.machine_id === "lat-pulldown-01" && r.name === "Vikram");
ok(tvV && tvV.coach === "vikram-joshi" && Number(tvV.rank) === 1, "TV: the coach's own set carries the badge " + JSON.stringify(tvV));
ok(tv.find((r) => r.name === "Bo").coach === null, "TV: members don't");
ok(tv.find((r) => r.name === "Vik" && r.machine_id === "leg-press-08").coach === "vikram-joshi", "TV: his house lifts carry it too");
ok(tv.find((r) => r.name === "Ravi").coach === null, "TV: other house lifters don't");
ok(!JSON.stringify(tv).includes(V), "TV: still no ids");
let rk = await asRole("authenticated", A, "select * from public.ranks_board('score', 'week', 'men')");
ok(rk[0].name === "Vikram" && rk[0].coach === "vikram-joshi" && rk.find((r) => r.name === "Bo").coach === null, "Ranks: weekly score shows the coach with the badge");
rk = await asRole("authenticated", A, "select * from public.ranks_board('heaviest', 'all', 'all', 'leg-press-08')");
ok(rk.find((r) => r.name === "Vik").coach === "vikram-joshi" && rk.find((r) => r.name === "Vik").house, "Ranks: house lift row has the badge");
let sb = await asRole("authenticated", A, "select * from public.strength_board('lat-pulldown-01', '', 'all', 'men')");
ok(sb.find((r) => r.uid === V).coach === "vikram-joshi" && sb.find((r) => r.uid === B).coach === null, "machine board in the app: badge");
await asRole("authenticated", V, `select public.create_wall_post('text', 'Leg day', '[]'::jsonb, null, null, null)`);
await asRole("authenticated", B, `select public.create_wall_post('text', 'Hi', '[]'::jsonb, null, null, null)`);
const feed = (await one("authenticated", A, "select public.home_feed(null, 15, 'all') r")).items || (await one("authenticated", A, "select public.home_feed(null, 15, 'all') r"));
const fs2 = JSON.stringify(feed);
ok(/"coach": ?"vikram-joshi"/.test(fs2) && /"coach": ?null/.test(fs2), "feed: the coach's post has the badge, others don't");
// hidden coach: no badge
await coach({ id: cV, name: "Vikram Joshi", role: "head", uid: V, house_name: "Vik", active: false, rates: [{ label: "1 session · 60 min", price: 800 }] });
tv = await asRole("anon", "", "select * from public.strength_boards('all', 5, 0)");
ok(tv.every((r) => r.coach === null), "hidden from the page = no badge");

// ---- 8. prizes: members only ---------------------------------------------------------
let men = await asRole("anon", "", "select * from public.season_division_board('men')");
ok(men.length === 1 && men[0].name === "Bo" && men[0].rank === 1, "weekly prize race: the coach isn't in it, Bo is #1 " + JSON.stringify(men));
const lead = await one("anon", "", "select public.rewards_overview() r");
ok(!JSON.stringify(lead).includes("Vikram"), "Rewards / TV 'leading' never shows the coach");
await db.exec(`insert into public.challenges (title, metric, machine_id, starts_at, ends_at, winners, active)
  values ('Lat day', 'best_lift', 'lat-pulldown-01', now() - interval '1 day', now() + interval '1 day', 1, true)`);
const chId = Number((await q("select id from public.challenges where title = 'Lat day'"))[0].id);
const ch = await asRole("anon", "", `select * from public.challenge_division_board(${chId}, 'men')`);
ok(ch.map((r) => r.name).join() === "Bo", "challenges: members only " + JSON.stringify(ch));
ok((await asRole("anon", "", `select * from public.challenge_division_board(${chId}, 'all')`)).every((r) => r.name !== "Vikram"), "challenges (everyone): no coach");
// unlink -> he's a member again
await coach({ id: cV, name: "Vikram Joshi", role: "head", house_name: "Vik", active: true, rates: [{ label: "1 session · 60 min", price: 800 }] });
men = await asRole("anon", "", "select * from public.season_division_board('men')");
ok(men[0].name === "Vikram", "unlinked: back in the race");
await coach({ id: cV, name: "Vikram Joshi", role: "head", years: 9, cert: "ACE", uid: V, house_name: "Vik", active: true, bio: "Strong basics first.",
  photos: ["https://x.supabase.co/v1.jpg"], rates: [{ label: "1 session · 60 min", price: 800 }, { label: "12 sessions", price: 8000 }] });

// ---- 9. a coach's profile --------------------------------------------------------------
let cp = await one("anon", "", "select public.gym_coach('vikram-joshi') r");
ok(cp.on && cp.coach && cp.coach.name === "Vikram Joshi" && cp.coach.bio === "Strong basics first." && cp.gym.desk === "919876543210", "profile opens signed out");
ok(cp.coach.division === "men", "his board: Men's");
ok(Array.isArray(cp.lifts) && cp.lifts.length === 2, "his lifts on the boards: " + JSON.stringify(cp.lifts));
const lat = cp.lifts.find((l) => l.machine_id === "lat-pulldown-01"), leg = cp.lifts.find((l) => l.machine_id === "leg-press-08");
ok(lat && lat.all_rank === 1 && lat.week_rank === 1 && Number(lat.ratio) === 0.94 && lat.reps === 8, "lat: #1, score 94 × 8 " + JSON.stringify(lat));
ok(leg && leg.all_rank === 1, "leg press (house lift): #1 " + JSON.stringify(leg));
const cps = JSON.stringify(cp);
ok(!cps.includes(V) && !/"uid"/.test(cps) && !cps.includes('"weight"') && !cps.includes("body_kg") && !cps.includes("85"), "no ids, no kg, no body weight on the profile");
ok((await one("anon", "", "select public.gym_coach('sneha-kulkarni') r")).coach === null, "hidden coach: no profile for the public");
ok((await one("authenticated", S, "select public.gym_coach('sneha-kulkarni') r")).coach.name === "Sneha Kulkarni", "staff can preview a hidden coach");
ok((await one("anon", "", "select public.gym_coach('nobody') r")).coach === null, "unknown link: nothing");

// ---- 10. counts ----------------------------------------------------------------------
for (let i = 0; i < 3; i++) await asRole("anon", "", "select public.track_gym_event('view', 'vikram-joshi')");
await asRole("authenticated", A, "select public.track_gym_event('trial', 'vikram-joshi')");
await asRole("anon", "", "select public.track_gym_event('view')");
await asRole("anon", "", "select public.track_gym_event('desk')");
await asRole("anon", "", "select public.track_gym_event('hack', 'vikram-joshi')");
await asRole("anon", "", "select public.track_gym_event('view', 'sneha-kulkarni')");
await asRole("authenticated", S, "select public.track_gym_event('view', 'vikram-joshi')");
const ad = await one("authenticated", S, "select public.admin_gym_data() r");
const adV = ad.coaches.find((x) => x.slug === "vikram-joshi");
ok(adV.views_7d === 3 && adV.trials_7d === 1, "coach counts this week (staff views not counted): " + adV.views_7d + "/" + adV.trials_7d);
ok(ad.page.views_7d === 1 && ad.page.desk_7d === 1, "page counts");
ok(adV.member && adV.member.name === "Vikram Joshi" && adV.house_lifts === 1, "staff see the linked account + house lifts");
ok(JSON.stringify(ad.house_names) === JSON.stringify(["Ravi", "Vik"]), "house-lift names to pick from " + JSON.stringify(ad.house_names));
ok(ad.coaches.find((x) => x.slug === "sneha-kulkarni").views_7d === 0, "hidden coach's link isn't counted");
ok((await q("select count(*)::int c from public.gym_events"))[0].c === 4, "only counts are stored");

// ---- 11. the TV switch still works on the re-made boards ---------------------------------
const missed = (await q(`select string_agg(proname, ', ') s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and prosrc ~ 'display_name' and prosrc !~ 'show_on_tv' and proname in ('strength_boards','strength_board','ranks_board')`))[0].s;
ok(!missed, "re-made boards carry the TV switch (missed: " + missed + ")");
ok((await q("select public._apply_tv_privacy() as n"))[0].n === 0, "and it's already applied");
await asRole("authenticated", V, "select public.set_show_on_tv(false)");
tv = await asRole("anon", "", "select * from public.strength_boards('all', 5, 0)");
ok(tv.some((r) => r.name === "Member") && !tv.some((r) => r.name === "Vikram"), "switch off: 'Member' on the TV");
await asRole("authenticated", V, "select public.set_show_on_tv(true)");
const ex = await one("authenticated", V, "select public.export_my_data() r");
ok(Array.isArray(ex.gym_coaches) && ex.gym_coaches.length === 1, "a linked coach's Download my data includes their coach card");
// deleting the account unlinks the coach
await db.exec(`delete from public.profiles where id = '${V}'`).catch(() => {});
const after = (await q(`select uid from public.gym_coaches where id = ${cV}`))[0];
ok(!after || after.uid === null, "account deleted -> coach unlinked");

console.log(`0020_gym_page: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
