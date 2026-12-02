// The go-live agreement (0019_go_live.sql): "I'm 18+ and I agree", the
// "Show me on the gym TV" switch and "Download my data".
// The hand-kept Database types don't list the 0019 functions, so these calls
// go through a small untyped wrapper (like tap_in in machineLock.ts).
import { TERMS_VERSION } from "@/lib/legal";

type RpcError = { code?: string; message: string } | null;
type LooseRpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError }> };

// The database update that adds these hasn't been run yet.
export const isMissingFn = (e: RpcError) => !!e && (e.code === "PGRST202" || e.code === "42883");

type ConsentProfile = { onboarded_at?: string | null; terms_version?: string | null } | null | undefined;

// Must this member agree (again) before using Racked?
// - 0019 not run yet (the field is missing): never, so nothing breaks.
// - a new member who hasn't finished the welcome: the welcome asks first.
// - everyone else: when they never agreed, or agreed to an older version.
export function needsTerms(profile: ConsentProfile) {
  if (!profile || !("terms_version" in profile) || profile.terms_version === undefined) return false;
  return profile.terms_version !== TERMS_VERSION;
}

export async function acceptTerms(supabase: unknown) {
  const { data, error } = await (supabase as LooseRpc).rpc("accept_terms", { p_version: TERMS_VERSION });
  if (error && !isMissingFn(error)) throw error;
  return (data as Record<string, unknown> | null) ?? null;
}

export async function setShowOnTv(supabase: unknown, on: boolean) {
  const { data, error } = await (supabase as LooseRpc).rpc("set_show_on_tv", { p_on: on });
  if (error) throw error;
  return data as boolean;
}

// Everything Racked keeps about the member, saved as one .json file.
export async function downloadMyData(supabase: unknown) {
  const { data, error } = await (supabase as LooseRpc).rpc("export_my_data");
  if (error) throw error;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `racked-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
