// The gym's own page and coach profiles (0020_gym_page.sql).
//   racked.site/gym                 photos, facts, about, amenities, plans, coaches
//   racked.site/gym/coach/<slug>    one coach: photos, in my words, lifts, rates
// Staff edit it all in R&R Controls -> Gym & page. Booking buttons open
// WhatsApp to the gym's FRONT DESK; a coach's own number is never stored.
import { MACHINES } from "@/lib/machines";
import type { Client } from "@/lib/rewards";
type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
async function call<T>(supabase: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as unknown as { rpc: Rpc }).rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// ---- types -------------------------------------------------------------------
export type CoachRole = "head" | "pt" | "trainer" | "house";
export const ROLES: { id: CoachRole; label: string }[] = [
  { id: "head", label: "Head coach" },
  { id: "pt", label: "Personal trainer" },
  { id: "trainer", label: "Gym trainer" },
  { id: "house", label: "House lifter" },
];
export const roleLabel = (r: string | null | undefined) => ROLES.find((x) => x.id === r)?.label || "Coach";

export type Hours = { week?: [string, string] | null; sun?: [string, string] | null };
export type Plan = { id: number; name: string; length: string | null; price: number; mrp: number | null; includes: string[]; best: boolean };
export type CoachCard = {
  slug: string;
  name: string;
  role: CoachRole;
  years: number | null;
  photo: string | null;
  specialties: string[];
  from_price: number | null;
};
export type Rate = { label: string; price: number };
export type GymPage = {
  on: boolean;
  preview?: boolean;
  name?: string;
  location?: string | null;
  logo?: string | null;
  logo_dark?: string | null;
  instagram?: string | null;
  website?: string | null;
  about?: string | null;
  hours?: Hours;
  address?: string | null;
  map_url?: string | null;
  desk?: string | null;
  photos?: string[];
  amenities?: string[];
  price_note?: string | null;
  prices_updated_at?: string | null;
  free_trial?: boolean;
  today?: number;
  plans?: Plan[];
  coaches?: CoachCard[];
};
export type CoachLift = { machine_id: string; mode: string; ratio: number; reps: number; all_rank: number | null; week_rank: number | null };
export type CoachProfile = {
  on: boolean;
  preview?: boolean;
  gym?: { name: string; location: string | null; desk: string | null; prices_updated_at: string | null; free_trial: boolean };
  coach: null | {
    slug: string;
    name: string;
    role: CoachRole;
    years: number | null;
    cert: string | null;
    specialties: string[];
    bio: string | null;
    photos: string[];
    rates: Rate[];
    timings: string | null;
    instagram: string | null;
    division: "men" | "women" | "all";
  };
  lifts?: CoachLift[];
};

// ---- public --------------------------------------------------------------------
export const fetchGymPage = (s: Client) => call<GymPage>(s, "gym_page");
export const fetchCoach = (s: Client, slug: string) => call<CoachProfile>(s, "gym_coach", { p_slug: slug });
export type GymEvent = "view" | "trial" | "desk" | "share" | "map";
// Counts only; never blocks the page.
export function trackGym(s: Client, kind: GymEvent, slug?: string) {
  call(s, "track_gym_event", { p_kind: kind, p_slug: slug ?? null }).catch(() => {});
}

// ---- staff -----------------------------------------------------------------------
export type GymSettings = {
  show_gym_page: boolean;
  gym_about: string | null;
  gym_hours: Hours;
  gym_address: string | null;
  gym_map_url: string | null;
  gym_desk_phone: string | null;
  gym_photos: string[];
  gym_amenities: string[];
  gym_price_note: string | null;
  gym_free_trial: boolean;
  gym_prices_updated_at: string | null;
};
export type AdminPlan = Plan & { active: boolean; sort: number };
export type AdminCoach = {
  id: number;
  slug: string;
  name: string;
  role: CoachRole;
  years: number | null;
  cert: string | null;
  specialties: string[];
  bio: string | null;
  photos: string[];
  rates: Rate[];
  timings: string | null;
  instagram: string | null;
  uid: string | null;
  house_name: string | null;
  active: boolean;
  sort: number;
  member: { id: string; name: string | null; avatar_url: string | null } | null;
  house_lifts: number;
  views_7d: number;
  trials_7d: number;
};
export type AdminGymData = {
  settings: GymSettings;
  plans: AdminPlan[];
  coaches: AdminCoach[];
  house_names: string[];
  page: { views_7d: number; desk_7d: number };
};
export const adminGymData = (s: Client) => call<AdminGymData>(s, "admin_gym_data");
export const adminSaveGymPage = (s: Client, p: Partial<GymSettings>) => call<null>(s, "admin_save_gym_page", { p });
export const adminSaveGymPlan = (s: Client, p: Partial<AdminPlan>) => call<number>(s, "admin_save_gym_plan", { p }).then(Number);
export const adminDeleteGymPlan = (s: Client, id: number) => call<null>(s, "admin_delete_gym_plan", { p_id: id });
export const adminSaveGymCoach = (s: Client, p: Record<string, unknown>) => call<number>(s, "admin_save_gym_coach", { p }).then(Number);
export const adminDeleteGymCoach = (s: Client, id: number) => call<null>(s, "admin_delete_gym_coach", { p_id: id });
export const adminSortGym = (s: Client, kind: "plans" | "coaches", ids: number[]) => call<null>(s, "admin_sort_gym", { p_kind: kind, p_ids: ids });

// ---- helpers ---------------------------------------------------------------------
export const rupees = (n: number | null | undefined) => (n == null ? "" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`);

export const gymPageUrl = (origin: string) => `${origin}/gym`;
export const coachUrl = (origin: string, slug: string) => `${origin}/gym/coach/${slug}`;

// wa.me link to the FRONT DESK with a message filled in
export function deskLink(desk: string | null | undefined, text: string) {
  const d = (desk || "").replace(/\D/g, "");
  if (d.length < 11) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

export function mapLink(g: Pick<GymPage, "map_url" | "address" | "name" | "location">) {
  if (g.map_url) return g.map_url;
  const q = [g.name, g.address || g.location].filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

// "05:30" -> "5:30 am", "23:00" -> "11 pm"
export function fmtTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  if (h === 24 || (h === 0 && m === 0)) return "midnight";
  const ap = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
}
const mins = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

// Open now? Uses Indian time (the gym's), whatever the phone says.
export function openState(hours: Hours | undefined, now = new Date()): { open: boolean; line: string } | null {
  if (!hours || (!hours.week && !hours.sun)) return null;
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60000);
  const day = ist.getDay();
  const today = day === 0 ? hours.sun : hours.week;
  const tomorrow = day === 6 ? hours.sun : hours.week;
  const t = ist.getHours() * 60 + ist.getMinutes();
  if (today) {
    const [o, c] = today;
    const close = mins(c) <= mins(o) ? mins(c) + 1440 : mins(c);
    if (t >= mins(o) && t < close) return { open: true, line: `till ${fmtTime(c)} today` };
    if (t < mins(o)) return { open: false, line: `opens ${fmtTime(o)}` };
  }
  if (tomorrow) return { open: false, line: `opens ${fmtTime(tomorrow[0])} tomorrow` };
  return { open: false, line: "closed today" };
}

// Amenities: a few common ones get their own icon, anything else a tick.
export const AMENITY_PRESETS: { label: string; icon: string }[] = [
  { label: "Free weights", icon: "dumbbell" },
  { label: "Cardio deck", icon: "heart" },
  { label: "Functional zone", icon: "bolt" },
  { label: "Showers", icon: "shower" },
  { label: "Lockers", icon: "lock" },
  { label: "Steam room", icon: "steam" },
  { label: "Parking", icon: "parking" },
  { label: "Supplement bar", icon: "bowl" },
  { label: "Wi-Fi", icon: "wifi" },
  { label: "Air conditioned", icon: "snow" },
  { label: "Music", icon: "music" },
  { label: "Drinking water", icon: "water" },
  { label: "Personal training", icon: "user" },
  { label: "Changing rooms", icon: "shirt" },
];
export function amenityIcon(label: string) {
  const l = label.toLowerCase();
  const hit = AMENITY_PRESETS.find((a) => a.label.toLowerCase() === l);
  if (hit) return hit.icon;
  if (/shower/.test(l)) return "shower";
  if (/locker/.test(l)) return "lock";
  if (/steam|sauna/.test(l)) return "steam";
  if (/park/.test(l)) return "parking";
  if (/wi-?fi/.test(l)) return "wifi";
  if (/cardio|treadmill/.test(l)) return "heart";
  if (/weight|dumbbell|barbell/.test(l)) return "dumbbell";
  return "check";
}

// "1 session · 60 min" -> ["1 session", "60 min"]
export function rateParts(label: string): [string, string | null] {
  const i = label.indexOf(" · ");
  return i > 0 ? [label.slice(0, i), label.slice(i + 3)] : [label, null];
}

export function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "C";
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function machineLabel(id: string, mode: string) {
  const m = MACHINES.find((x) => x.id === id);
  if (!m) return { number: "", name: id };
  const modeName = mode && m.modes?.[mode]?.label;
  return { number: m.number, name: modeName || m.name };
}

// "#1 THIS WEEK" when they top this week's board, else their all-time place
export function liftPlace(l: CoachLift): { text: string; gold: boolean } {
  if (l.week_rank === 1) return { text: "#1 THIS WEEK", gold: true };
  if (l.all_rank != null && (l.week_rank == null || l.all_rank <= l.week_rank)) return { text: `#${l.all_rank} ALL TIME`, gold: l.all_rank === 1 };
  if (l.week_rank != null) return { text: `#${l.week_rank} THIS WEEK`, gold: false };
  return { text: "", gold: false };
}

// The editor warns (doesn't block) on body / health promises in a coach's
// words: those aren't allowed on Racked.
const CLAIMS =
  /\b(lose|losing|lost|burn|burns|melt)\b.{0,20}\b(\d+\s?(kg|kgs|kilos?|lbs?|inch(es)?)|fat|weight|belly)\b|\b(cure|cures|heal|heals|treat|treats|reverse|reverses)\b|\b(guarantee[sd]?|guaranteed)\b|\b(diabet\w*|thyroid|pcos|pcod|bp|blood pressure|cholesterol|arthritis|depression|anxiety)\b|\bin \d+ (days|weeks)\b/i;
export const hasHealthClaim = (t: string | null | undefined) => !!t && CLAIMS.test(t);

export function updatedLine(gymName: string, iso: string | null | undefined) {
  if (!iso) return `As listed by ${gymName}`;
  const d = new Date(iso);
  return `As listed by ${gymName} · updated ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}
