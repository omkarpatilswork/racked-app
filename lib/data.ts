import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Period } from "@/lib/period";
import { periodSince } from "@/lib/period";
import { MACHINES, MUSCLE_GROUPS, muscleGroupFor, splitFor, type MuscleGroup, type Split } from "@/lib/machines";

type Client = SupabaseClient<Database>;
type MachineStatsRow = Database["public"]["Tables"]["machine_stats"]["Row"];
type FeedbackRow = Database["public"]["Tables"]["feedback"]["Row"];
type SetLogRow = Database["public"]["Views"]["v_admin_set_logs"]["Row"];

export function statKey(machineId: string, mode?: string | null) {
  return `${machineId}__${mode || ""}`;
}

export async function fetchMyStats(supabase: Client, uid: string) {
  const { data, error } = await supabase
    .from("machine_stats")
    .select("*")
    .eq("uid", uid);
  if (error) throw error;
  const map: Record<string, MachineStatsRow> = {};
  (data || []).forEach((row) => {
    map[statKey(row.machine_id, row.mode)] = row;
  });
  return map;
}

export async function fetchAttendance(supabase: Client, uid: string) {
  const { data, error } = await supabase
    .from("attendance")
    .select("date, present")
    .eq("uid", uid)
    .limit(400);
  if (error) throw error;
  const map: Record<string, boolean> = {};
  (data || []).forEach((r) => {
    if (r.present) map[r.date] = true;
  });
  return map;
}

export async function toggleAttendanceDay(
  supabase: Client,
  uid: string,
  dateStr: string,
  present: boolean
) {
  const { error } = await supabase
    .from("attendance")
    .upsert(
      { uid, date: dateStr, present, updated_at: new Date().toISOString() },
      { onConflict: "uid,date" }
    );
  if (error) throw error;
}

// Period-scoped leaderboards, via the leaderboard_machine/leaderboard_overall
// RPCs (see supabase/migrations/0003_admin_tools.sql) rather than the plain
// v_machine_leaderboard/v_overall_leaderboard views — those views only ever
// read machine_stats' all-time cumulative totals, which have no timestamp
// to filter "today"/"this week"/"this month" by.
export async function fetchMachineLeaderboard(
  supabase: Client,
  machineId: string,
  mode: string,
  period: Period = "all"
) {
  const { data, error } = await supabase.rpc("leaderboard_machine", {
    p_machine_id: machineId,
    p_mode: mode,
    p_period: period,
  });
  if (error) throw error;
  return data || [];
}

// One machine's board in the app (0013): members + house lifts, and when
// fewer than `fill` people lifted in the period, the machine's best-ever lifts
// fill the spare places (best_ever = true). Falls back to the plain board
// before 0013 is run.
export type MachineBoardRow = {
  machine_id: string;
  mode: string;
  uid: string | null;
  display_name: string;
  avatar_url: string | null;
  pb_weight: number; // kg: only on your own row once boards rank by ×BW (0015)
  pb_reps: number;
  xp: number;
  level: number;
  sets: number;
  rank: number;
  best_ever: boolean;
  house: boolean;
  ratio: number | null; // ×BW (0015); null = an older kg board
  is_me?: boolean;
  coach?: string | null; // 0020: the coach's profile link (slug), or null
};

export function isMissingFunction(err: unknown) {
  const code = (err as { code?: string } | null)?.code;
  return code === "PGRST202" || code === "42883";
}

// division: "men" | "women" | "all" (0015: ranked by ×BW). Falls back to the
// kg boards when 0015 (or 0013) isn't run yet.
export async function fetchMachineBoard(
  supabase: Client,
  machineId: string,
  mode: string,
  period: Period = "all",
  fill = 3,
  division: "men" | "women" | "all" = "all"
): Promise<MachineBoardRow[]> {
  const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
  const bw = await rpc.call(supabase, "strength_board", { p_machine_id: machineId, p_mode: mode, p_period: period, p_division: division, p_fill: fill });
  if (!bw.error) {
    type BwRow = Omit<MachineBoardRow, "pb_weight" | "pb_reps"> & { weight: number | null; reps: number };
    return ((bw.data as BwRow[]) || []).map((r) => ({
      ...r,
      pb_weight: r.weight == null ? 0 : Number(r.weight),
      pb_reps: Number(r.reps),
      ratio: r.ratio == null ? null : Number(r.ratio),
      rank: Number(r.rank),
      best_ever: !!r.best_ever,
      house: !!r.house,
      is_me: !!r.is_me,
    }));
  }
  if (!isMissingFunction(bw.error)) throw bw.error;
  const { data, error } = await rpc.call(supabase, "machine_board", { p_machine_id: machineId, p_mode: mode, p_period: period, p_fill: fill });
  if (!error) {
    return ((data as MachineBoardRow[]) || []).map((r) => ({ ...r, pb_weight: Number(r.pb_weight), rank: Number(r.rank), best_ever: !!r.best_ever, house: !!r.house, ratio: null }));
  }
  if (!isMissingFunction(error)) throw error;
  const rows = await fetchMachineLeaderboard(supabase, machineId, mode, period);
  return rows.map((r) => ({ ...r, pb_weight: Number(r.pb_weight), rank: Number(r.rank), best_ever: false, house: false, ratio: null }));
}

export async function fetchOverallLeaderboard(supabase: Client, period: Period = "all") {
  const { data, error } = await supabase.rpc("leaderboard_overall", { p_period: period });
  if (error) throw error;
  return data || [];
}

export type LogSetResult = {
  isPb: boolean;
  weight: number;
  reps: number;
  pbWeight: number;
  pbReps: number;
  previousPb: { weight: number; reps: number } | null;
  xpGain: number;
  totalXp: number;
  totalSets: number;
  level: number;
};

export async function logSet(
  supabase: Client,
  machineId: string,
  mode: string | null,
  weight: number,
  reps: number
) {
  const { data, error } = await supabase.rpc("log_set", {
    p_machine_id: machineId,
    p_mode: mode,
    p_weight: weight,
    p_reps: reps,
  });
  if (error) throw error;
  return data as unknown as LogSetResult;
}

export async function recordTap(supabase: Client, machineId: string, source: "nfc" | "qr" = "nfc") {
  // Fire-and-forget: a failed tap-analytics write should never block the page.
  try {
    const { error } = await supabase.rpc("record_tap", { p_machine_id: machineId, p_source: source });
    if (error) {
      // The database hasn't had migration 0004 applied yet (old record_tap
      // only takes the machine id) -- still log the scan rather than lose it.
      await supabase.rpc("record_tap", { p_machine_id: machineId });
    }
  } catch {
    /* ignore */
  }
}

export async function submitFeedback(
  supabase: Client,
  input: {
    uid: string | null;
    displayName: string;
    machineId: string;
    rating: number;
    issues: string[];
    comment: string;
  }
) {
  const { error } = await supabase.from("feedback").insert({
    uid: input.uid,
    display_name: input.displayName,
    machine_id: input.machineId,
    rating: input.rating,
    issues: input.issues,
    comment: input.comment || null,
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Admin dashboard: period-filtered reads + the delete/reset controls. Every
// mutation below goes through a security-definer RPC that re-checks
// is_staff() server-side (see 0003_admin_tools.sql) — a non-staff caller
// gets a Postgres permission error back, not a silent no-op.
// ---------------------------------------------------------------------------

export type TapCounts = { total: number; nfc: number; qr: number; untracked: number };
const emptyTapCounts = (): TapCounts => ({ total: 0, nfc: 0, qr: 0, untracked: 0 });

// Scans per machine, split by how the person got in: NFC tap, QR scan, or
// "untracked" (scans recorded before the NFC/QR split existed).
export async function fetchAdminTapCounts(supabase: Client, period: Period) {
  const since = periodSince(period);
  let query = supabase.from("tap_events").select("machine_id, source");
  if (since) query = query.gte("created_at", since);
  const { data, error } = await query;
  if (error) throw error;
  const counts: Record<string, TapCounts> = {};
  (data || []).forEach((row) => {
    const c = (counts[row.machine_id] ||= emptyTapCounts());
    c.total += 1;
    if (row.source === "nfc") c.nfc += 1;
    else if (row.source === "qr") c.qr += 1;
    else c.untracked += 1;
  });
  return counts;
}

export function sumTapCounts(counts: Record<string, TapCounts>): TapCounts {
  return Object.values(counts).reduce((acc, c) => {
    acc.total += c.total;
    acc.nfc += c.nfc;
    acc.qr += c.qr;
    acc.untracked += c.untracked;
    return acc;
  }, emptyTapCounts());
}

export async function fetchAdminSetCount(supabase: Client, period: Period) {
  const since = periodSince(period);
  let query = supabase.from("set_logs").select("id", { count: "exact", head: true });
  if (since) query = query.gte("created_at", since);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export async function fetchAdminFeedback(
  supabase: Client,
  opts: { period: Period; machineId?: string; status?: FeedbackRow["status"] | "all" }
) {
  const since = periodSince(opts.period);
  let query = supabase.from("feedback").select("*").order("created_at", { ascending: false }).limit(300);
  if (since) query = query.gte("created_at", since);
  if (opts.machineId && opts.machineId !== "all") query = query.eq("machine_id", opts.machineId);
  if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function fetchAdminSetLogs(
  supabase: Client,
  opts: { period: Period; machineId?: string; limit?: number }
) {
  const since = periodSince(opts.period);
  let query = supabase.from("v_admin_set_logs").select("*").limit(opts.limit ?? 60);
  if (since) query = query.gte("created_at", since);
  if (opts.machineId && opts.machineId !== "all") query = query.eq("machine_id", opts.machineId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as SetLogRow[];
}

export async function adminDeleteSetLog(supabase: Client, id: number) {
  const { error } = await supabase.rpc("admin_delete_set_log", { p_id: id });
  if (error) throw error;
}

export async function adminDeleteFeedback(supabase: Client, id: number) {
  const { error } = await supabase.rpc("admin_delete_feedback", { p_id: id });
  if (error) throw error;
}

export async function adminClearFeedback(supabase: Client, machineId?: string) {
  const { error } = await supabase.rpc("admin_clear_feedback", { p_machine_id: machineId ?? null });
  if (error) throw error;
}

export async function adminResetMachine(supabase: Client, machineId: string) {
  const { error } = await supabase.rpc("admin_reset_machine", { p_machine_id: machineId });
  if (error) throw error;
}

export async function adminResetAllData(supabase: Client) {
  const { error } = await supabase.rpc("admin_reset_all_data");
  if (error) throw error;
}

export function overallFromStats(stats: Record<string, MachineStatsRow>) {
  const all = Object.values(stats);
  const totalXp = all.reduce((s, x) => s + (x.xp || 0), 0);
  const totalSets = all.reduce((s, x) => s + (x.sets || 0), 0);
  const totalVolume = all.reduce((s, x) => s + Number(x.volume || 0), 0);
  const pbCount = all.length;
  const unlocked = new Set(all.map((x) => x.machine_id)).size;
  return { totalXp, totalSets, totalVolume, pbCount, unlocked };
}

// ---------------------------------------------------------------------------
// Gym TV (/tv). Public, so it only ever sees what tv_boards()/tv_activity()
// hand back: first names, best lifts and anonymous counts.
// ---------------------------------------------------------------------------

// bestEver: not from this period -- one of the machine's best-ever lifts,
// filling a spare place on a short board (0013).
// ratio: ×BW (0015 boards; then weight is 0 and not shown). On the older kg
// boards ratio is null.
export type TvEntry = { rank: number; name: string; weight: number; reps: number; sets: number; bestEver: boolean; ratio: number | null; coach?: boolean };

export type TvBoard = {
  key: string; // machineId__mode
  machineId: string;
  mode: string;
  machineNumber: string;
  title: string; // "Lat Pulldown" or "Pec Fly" for a dual machine's mode
  unit: string;
  entries: TvEntry[];
  // 0015: the Men's and Women's boards (ranked by ×BW). Empty on kg boards.
  men: TvEntry[];
  women: TvEntry[];
};

export type TvGroupStat = {
  id: MuscleGroup;
  label: string;
  lifters: number; // distinct people who trained this group
  sets: number;
};

export type TvMachineStat = { machineId: string; title: string; lifters: number; sets: number };

export type TvActivity = {
  groups: TvGroupStat[];
  // distinct people who did push / pull / legs (someone who did both counts in both)
  split: Record<Split, number>;
  // busiest first (distinct lifters, then sets); machines with nobody on them are left out
  machines: TvMachineStat[];
  lifters: number; // distinct people in the gym
  sets: number;
  volume: number; // kg moved
  pbs: number;
};

export type TvData = { boards: TvBoard[]; activity: TvActivity; fetchedAt: number; strength: boolean };

export async function fetchTvData(supabase: Client, period: Period, limit = 5, fill = 0): Promise<TvData> {
  const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
  const [strengthRes, activityRes] = await Promise.all([
    rpc.call(supabase, "strength_boards", { p_period: period, p_limit: limit, p_fill: fill }),
    supabase.rpc("tv_activity", { p_period: period }),
  ]);
  if (activityRes.error) throw activityRes.error;
  if (!strengthRes.error) {
    type SRow = { machine_id: string; mode: string; division: "men" | "women"; rank: number; name: string; reps: number; ratio: number; sets: number; best_ever: boolean; coach?: string | null };
    const rows = ((strengthRes.data as SRow[]) || []).map((r) => ({ ...r, pb_weight: 0, pb_reps: r.reps })) as unknown as BoardRow[];
    return buildTvData(rows, activityRes.data || [], true);
  }
  if (!isMissingFunction(strengthRes.error)) throw strengthRes.error;
  // database update 0015 not run yet: the kg boards (0013), or the original ones
  const boardsRes = await rpc.call(supabase, "machine_boards", { p_period: period, p_limit: limit, p_fill: fill });
  let boardRows = boardsRes.data as BoardRow[] | null;
  if (boardsRes.error) {
    if (!isMissingFunction(boardsRes.error)) throw boardsRes.error;
    const old = await supabase.rpc("tv_boards", { p_period: period, p_limit: limit });
    if (old.error) throw old.error;
    boardRows = old.data || [];
  }
  return buildTvData(boardRows || [], activityRes.data || []);
}

type BoardRow = Database["public"]["Functions"]["tv_boards"]["Returns"][number] & { best_ever?: boolean; division?: "men" | "women"; ratio?: number; coach?: string | null };
type ActivityRow = Database["public"]["Functions"]["tv_activity"]["Returns"][number];

// Pure (no network) so it can be unit-tested: turns the two RPC payloads into
// ordered boards (machine order, then mode order) and the muscle-group tally.
export function buildTvData(boardRows: BoardRow[], activityRows: ActivityRow[], strength = false): TvData {
  const byKey = new Map<string, TvEntry[]>();
  const byDiv = new Map<string, TvEntry[]>();
  boardRows.forEach((r) => {
    const key = `${r.machine_id}__${r.mode || ""}`;
    const entry: TvEntry = {
      rank: Number(r.rank),
      name: r.name,
      weight: Number(r.pb_weight),
      reps: Number(r.pb_reps),
      sets: Number(r.sets),
      bestEver: !!r.best_ever,
      ratio: r.ratio == null ? null : Number(r.ratio),
      coach: !!r.coach,
    };
    const list = byKey.get(key) || [];
    list.push(entry);
    byKey.set(key, list);
    if (r.division) {
      const dk = `${key}__${r.division}`;
      byDiv.set(dk, [...(byDiv.get(dk) || []), entry]);
    }
  });
  const sortRank = (a: TvEntry, b: TvEntry) => a.rank - b.rank;

  // One board per machine / mode, in the order of the gym floor (01, 02, ...).
  const boards: TvBoard[] = [];
  MACHINES.forEach((m) => {
    const modes: (string | null)[] = m.dual ? Object.keys(m.modes || {}) : [null];
    modes.forEach((mode) => {
      const key = `${m.id}__${mode || ""}`;
      boards.push({
        key,
        machineId: m.id,
        mode: mode || "",
        machineNumber: m.number,
        title: mode ? m.modes![mode].label : m.name,
        unit: m.unit,
        entries: strength
          ? (byKey.get(key) || []).slice().sort((a, b) => Number(a.bestEver) - Number(b.bestEver) || (b.ratio ?? 0) - (a.ratio ?? 0))
          : (byKey.get(key) || []).sort(sortRank),
        men: (byDiv.get(`${key}__men`) || []).sort(sortRank),
        women: (byDiv.get(`${key}__women`) || []).sort(sortRank),
      });
    });
  });

  const people = new Set<number>();
  const machinePeople = new Map<string, Set<number>>();
  const machineSets = new Map<string, number>();
  const groupPeople = new Map<MuscleGroup, Set<number>>();
  const splitPeople: Record<Split, Set<number>> = { push: new Set(), pull: new Set(), legs: new Set() };
  const groupSets = new Map<MuscleGroup, number>();
  let sets = 0;
  let volume = 0;
  let pbs = 0;
  activityRows.forEach((r) => {
    people.add(r.person);
    sets += Number(r.sets);
    volume += Number(r.volume);
    pbs += Number(r.pbs);
    if (!machinePeople.has(r.machine_id)) machinePeople.set(r.machine_id, new Set());
    machinePeople.get(r.machine_id)!.add(r.person);
    machineSets.set(r.machine_id, (machineSets.get(r.machine_id) || 0) + Number(r.sets));
    const sp = splitFor(r.machine_id, r.mode);
    if (sp) splitPeople[sp].add(r.person);
    const g = muscleGroupFor(r.machine_id, r.mode);
    if (!g) return;
    if (!groupPeople.has(g)) groupPeople.set(g, new Set());
    groupPeople.get(g)!.add(r.person);
    groupSets.set(g, (groupSets.get(g) || 0) + Number(r.sets));
  });

  const groups = MUSCLE_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    lifters: groupPeople.get(g.id)?.size || 0,
    sets: groupSets.get(g.id) || 0,
  }));

  const machines = MACHINES.filter((m) => machinePeople.has(m.id))
    .map((m) => ({ machineId: m.id, title: m.name, lifters: machinePeople.get(m.id)!.size, sets: machineSets.get(m.id) || 0 }))
    .sort((a, b) => b.lifters - a.lifters || b.sets - a.sets);

  return {
    boards,
    activity: {
      groups,
      split: { push: splitPeople.push.size, pull: splitPeople.pull.size, legs: splitPeople.legs.size },
      machines,
      lifters: people.size,
      sets,
      volume,
      pbs,
    },
    fetchedAt: Date.now(),
    strength,
  };
}

// ---------------------------------------------------------------------------
// Home feed. Each post is one member's visit to one machine (their sets there
// grouped together), built by feed_posts() -- see 0006_home_feed.sql.
// ---------------------------------------------------------------------------

export type FeedPost = Database["public"]["Functions"]["feed_posts"]["Returns"][number];

export async function fetchFeed(
  supabase: Client,
  opts: { limit?: number; before?: string | null } = {}
): Promise<FeedPost[]> {
  const { data, error } = await supabase.rpc("feed_posts", {
    p_limit: opts.limit ?? 15,
    p_before: opts.before ?? null,
  });
  if (error) throw error;
  // numeric columns can arrive as strings from PostgREST
  return (data || []).map((p) => ({
    ...p,
    post_id: Number(p.post_id),
    weight: Number(p.weight),
    volume: Number(p.volume),
  }));
}

// ---------------------------------------------------------------------------
// Account basics (0009_account_basics.sql)
// ---------------------------------------------------------------------------

// Change your display name and/or mark the welcome as done. The database
// validates the name (2-40 chars, no @ < >) and returns the saved profile.
export async function updateMyProfile(
  supabase: Client,
  input: { displayName?: string | null; onboarded?: boolean }
) {
  const { data, error } = await supabase.rpc("update_my_profile", {
    p_display_name: input.displayName ?? null,
    p_onboarded: !!input.onboarded,
  });
  if (error) throw error;
  return data;
}

// Permanently delete the signed-in member. Photo FILES live in storage and
// can't be removed from SQL, so they're deleted first through the storage
// API (members can delete their own folder); then the database function
// removes the login, which cascades to every row that belongs to them.
export async function deleteMyAccount(supabase: Client, uid: string) {
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  // Any storage error stops here, BEFORE the account is touched, so the
  // member can simply try again (nothing is left half-deleted).
  for (let round = 0; round < 50; round++) {
    const { data: files, error } = await bucket.list(uid, { limit: 100 });
    if (error) throw error;
    if (!Array.isArray(files) || files.length === 0) break;
    const paths = files.filter((f) => f.name && f.id !== null).map((f) => `${uid}/${f.name}`);
    if (paths.length === 0) break;
    const { error: rmError } = await bucket.remove(paths);
    if (rmError) throw rmError;
  }
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
}

// The most recent set you logged on this machine (and side, for dual
// machines) -- used to start the log screen at what you did last time.
export type LastSet = { weight: number; reps: number; created_at: string };
export async function fetchLastSet(
  supabase: Client,
  uid: string,
  machineId: string,
  mode: string | null
): Promise<LastSet | null> {
  let q = supabase
    .from("set_logs")
    .select("weight, reps, created_at")
    .eq("uid", uid)
    .eq("machine_id", machineId);
  q = mode ? q.eq("mode", mode) : q.is("mode", null);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(1);
  if (error || !data || data.length === 0) return null;
  const r = data[0];
  return { weight: Number(r.weight), reps: Number(r.reps), created_at: r.created_at };
}

// Your last 7 days at a glance, for the Home screen.
export type WeekSummary = { sets: number; volume: number; pbs: number; days: number };
export async function fetchWeekSummary(supabase: Client, uid: string): Promise<WeekSummary> {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data, error } = await supabase
    .from("set_logs")
    .select("weight, reps, is_pb, created_at")
    .eq("uid", uid)
    .gte("created_at", since)
    .limit(2000);
  if (error) throw error;
  const days = new Set<string>();
  let volume = 0;
  let pbs = 0;
  (data || []).forEach((r) => {
    volume += Number(r.weight) * Number(r.reps);
    if (r.is_pb) pbs++;
    days.add(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(r.created_at)));
  });
  return { sets: (data || []).length, volume: Math.round(volume), pbs, days: days.size };
}

// Save (or clear, with empty text) the member's optional Instagram handle.
// The database cleans it up and returns the stored value.
export async function setInstagramHandle(supabase: Client, handle: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("set_instagram_handle", { p_handle: handle });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function toggleKudos(supabase: Client, postId: number) {
  const { data, error } = await supabase.rpc("toggle_kudos", { p_post_id: postId });
  if (error) throw error;
  const r = data as unknown as { count: number; mine: boolean };
  return { count: Number(r.count), mine: !!r.mine };
}

// ---------------------------------------------------------------------------
// Pre / post pump photos (see supabase/migrations/0007_pump_photos.sql).
// Files live in a PRIVATE bucket, so every image is shown through a
// short-lived signed link rather than a public URL.
// ---------------------------------------------------------------------------

export const PHOTO_BUCKET = "pump-photos";
export type PumpKind = "pre" | "post";
export type PumpPhoto = Database["public"]["Tables"]["pump_photos"]["Row"];
export type FeedPhotoPost = Database["public"]["Functions"]["feed_photos"]["Returns"][number];
export type AdminPhotoReport = Database["public"]["Functions"]["admin_pump_reports"]["Returns"][number];

export async function fetchMyPumpPhotos(supabase: Client, uid: string): Promise<PumpPhoto[]> {
  const { data, error } = await supabase
    .from("pump_photos")
    .select("*")
    .eq("uid", uid)
    .order("day", { ascending: false })
    .limit(400);
  if (error) throw error;
  return (data || []).map((p) => ({ ...p, id: Number(p.id) }));
}

// Upload the (already compressed) image, then register it as that day's
// pre/post photo. A photo of the same kind for the same day is replaced and
// its old file removed. If registering fails, the orphaned upload is removed.
export async function uploadPumpPhoto(
  supabase: Client,
  opts: { uid: string; kind: PumpKind; blob: Blob; path: string; shared: boolean; day: string }
) {
  const up = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(opts.path, opts.blob, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw up.error;

  const { data, error } = await supabase.rpc("add_pump_photo", {
    p_kind: opts.kind,
    p_path: opts.path,
    p_shared: opts.shared,
    p_day: opts.day,
  });
  if (error) {
    await supabase.storage.from(PHOTO_BUCKET).remove([opts.path]).catch(() => {});
    throw error;
  }
  const res = data as unknown as { id: number; old_path: string | null };
  if (res.old_path) await supabase.storage.from(PHOTO_BUCKET).remove([res.old_path]).catch(() => {});
  return Number(res.id);
}

export async function setPumpPhotoShared(supabase: Client, id: number, shared: boolean) {
  const { error } = await supabase.rpc("set_pump_photo_shared", { p_id: id, p_shared: shared });
  if (error) throw error;
}

// Used by members (their own photos) and by staff (any photo).
export async function deletePumpPhoto(supabase: Client, id: number) {
  const { data, error } = await supabase.rpc("delete_pump_photo", { p_id: id });
  if (error) throw error;
  if (data) await supabase.storage.from(PHOTO_BUCKET).remove([data as unknown as string]).catch(() => {});
}

export async function reportPhotos(supabase: Client, ids: number[], reason?: string) {
  const { error } = await supabase.rpc("report_photos", { p_ids: ids, p_reason: reason ?? null });
  if (error) throw error;
}

export async function fetchFeedPhotos(
  supabase: Client,
  opts: { limit?: number; before?: string | null } = {}
): Promise<FeedPhotoPost[]> {
  const { data, error } = await supabase.rpc("feed_photos", {
    p_limit: opts.limit ?? 15,
    p_before: opts.before ?? null,
  });
  if (error) throw error;
  return (data || []).map((p) => ({
    ...p,
    item_id: Number(p.item_id),
    pre_photo_id: p.pre_photo_id == null ? null : Number(p.pre_photo_id),
    post_photo_id: p.post_photo_id == null ? null : Number(p.post_photo_id),
  }));
}

export async function togglePhotoKudos(supabase: Client, itemId: number) {
  const { data, error } = await supabase.rpc("toggle_photo_kudos", { p_item_id: itemId });
  if (error) throw error;
  const r = data as unknown as { count: number; mine: boolean };
  return { count: Number(r.count), mine: !!r.mine };
}

// path -> temporary https link (valid for `seconds`). Missing/forbidden files
// are simply left out of the result.
// Sample pictures from supabase/demo/demo_seed.sql ("demo/<who>/<file>") are
// bundled with the app in public/demo/, not stored in the bucket.
export function demoPhotoUrl(path: string) {
  return path.startsWith("demo/") ? `/demo/${path.split("/").pop()}` : null;
}

export async function fetchSignedUrls(supabase: Client, paths: string[], seconds = 3600) {
  const out: Record<string, string> = {};
  const all = [...new Set(paths.filter(Boolean))];
  all.forEach((p) => {
    const demo = demoPhotoUrl(p);
    if (demo) out[p] = demo;
  });
  const unique = all.filter((p) => !out[p]);
  if (unique.length === 0) return out;
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(unique, seconds);
  if (error) throw error;
  (data || []).forEach((row) => {
    if (row.path && row.signedUrl && !row.error) out[row.path] = row.signedUrl;
  });
  return out;
}

export async function fetchAdminPhotoReports(supabase: Client): Promise<AdminPhotoReport[]> {
  const { data, error } = await supabase.rpc("admin_pump_reports");
  if (error) throw error;
  return (data || []).map((r) => ({ ...r, id: Number(r.id), report_count: Number(r.report_count) }));
}

export async function adminSetPhotoHidden(supabase: Client, id: number, hidden: boolean) {
  const { error } = await supabase.rpc("admin_set_photo_hidden", { p_id: id, p_hidden: hidden });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Fair play: machine limits, staff moderation and notes to members
// (see supabase/migrations/0010_staff_moderation.sql).
// ---------------------------------------------------------------------------

export type MachineLimit = { max_weight: number; max_reps: number; jump_pct: number; updated_at?: string };

// All machine limits, keyed by machine id. Empty if 0010 hasn't been run.
export async function fetchMachineLimits(supabase: Client): Promise<Record<string, MachineLimit>> {
  const { data, error } = await supabase.from("machine_limits").select("*");
  if (error || !data) return {};
  return Object.fromEntries(
    data.map((r) => [
      r.machine_id,
      { max_weight: Number(r.max_weight), max_reps: Number(r.max_reps), jump_pct: Number(r.jump_pct), updated_at: r.updated_at },
    ])
  );
}

// Errors the database raises on purpose for members (e.g. a weight above the
// machine's max) carry a plain-English message we can show as-is.
export function friendlyDbError(err: unknown): string | null {
  const e = err as { code?: string; message?: string } | null;
  // RK001 over max weight, RK002 over max reps, RK003 unknown machine/side,
  // RK004 odd weight step, RK005 too fast / daily cap (0010_staff_moderation.sql),
  // RK006 no live tap pass for this machine (0018_tap_passes.sql)
  // RK101-RK112: rewards (not available, out of stock, already claimed, need
  // more XP, already awarded, still running...) (0011_rewards.sql)
  if (e && e.code && /^RK(00[1-6]|1[01]\d|20\d|30\d)$/.test(e.code) && e.message) return e.message;
  return null;
}

export type ReviewItem = Database["public"]["Functions"]["admin_review_queue"]["Returns"][number];
export type StaffMember = Database["public"]["Functions"]["admin_member_search"]["Returns"][number];
export type StaffActivity = Database["public"]["Functions"]["admin_activity"]["Returns"][number];
export type MemberNotice = Database["public"]["Tables"]["member_notices"]["Row"];

export async function adminReviewQueue(supabase: Client): Promise<ReviewItem[]> {
  const { data, error } = await supabase.rpc("admin_review_queue", { p_limit: 200 });
  if (error) throw error;
  return (data || []).map((r) => ({ ...r, id: Number(r.id), weight: Number(r.weight), prev_best: r.prev_best == null ? null : Number(r.prev_best) }));
}

export async function adminApproveSet(supabase: Client, id: number) {
  const { error } = await supabase.rpc("admin_approve_set", { p_id: id });
  if (error) throw error;
}

export async function adminRemoveSet(supabase: Client, id: number, reason: string | null) {
  const { error } = await supabase.rpc("admin_remove_set", { p_id: id, p_reason: reason });
  if (error) throw error;
}

export async function adminResetMemberMachine(supabase: Client, uid: string, machineId: string, reason: string | null) {
  const { data, error } = await supabase.rpc("admin_reset_member_machine", { p_uid: uid, p_machine_id: machineId, p_reason: reason });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function adminResetMachineForAll(supabase: Client, machineId: string, reason: string | null) {
  const { data, error } = await supabase.rpc("admin_reset_machine_for_all", { p_machine_id: machineId, p_reason: reason });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function adminSetMachineLimit(supabase: Client, machineId: string, limit: MachineLimit) {
  const { error } = await supabase.rpc("admin_set_machine_limit", {
    p_machine_id: machineId,
    p_max_weight: limit.max_weight,
    p_max_reps: limit.max_reps,
    p_jump_pct: limit.jump_pct,
  });
  if (error) throw error;
}

export async function adminMemberSearch(supabase: Client, query: string): Promise<StaffMember[]> {
  const { data, error } = await supabase.rpc("admin_member_search", { p_query: query, p_limit: 40 });
  if (error) throw error;
  return data || [];
}

export async function adminActivity(supabase: Client): Promise<StaffActivity[]> {
  const { data, error } = await supabase.rpc("admin_activity", { p_limit: 80 });
  if (error) throw error;
  return data || [];
}

// One member's recent sets and per-machine stats (staff can read every row).
export async function fetchMemberSets(supabase: Client, uid: string, limit = 60) {
  const { data, error } = await supabase.from("v_admin_set_logs").select("*").eq("uid", uid).limit(limit);
  if (error) throw error;
  return (data || []) as SetLogRow[];
}

export async function fetchMemberStats(supabase: Client, uid: string) {
  const { data, error } = await supabase.from("machine_stats").select("*").eq("uid", uid);
  if (error) throw error;
  return data || [];
}

export async function fetchFlaggedCount(supabase: Client): Promise<number> {
  const { count, error } = await supabase
    .from("set_logs")
    .select("id", { count: "exact", head: true })
    .eq("review_status", "flagged");
  if (error) return 0;
  return count ?? 0;
}

// Notes from the gym staff the member hasn't seen yet.
export async function fetchMyNotices(supabase: Client, uid: string): Promise<MemberNotice[]> {
  const { data, error } = await supabase
    .from("member_notices")
    .select("*")
    .eq("uid", uid)
    .is("seen_at", null)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error || !data) return [];
  return data;
}

export async function markNoticesSeen(supabase: Client, ids: number[]) {
  if (!ids.length) return;
  const { error } = await supabase.rpc("mark_notices_seen", { p_ids: ids });
  if (error) throw error;
}
