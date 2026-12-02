"use client";

import { useEffect, useState } from "react";
import type { Machine } from "@/lib/machines";

const STORAGE_KEY = "racked:unlocked-machine";
// A tap unlocks its machine for the rest of the browser tab, capped at 30
// minutes (was 4 hours, then 60) so a tab left open at home doesn't stay "at
// the gym". With machine cards (0018/0019) the database gives the real limit:
// a 30-minute "tap pass" that log_set checks, so this is only what the screen
// shows.
export const UNLOCK_TTL_MS = 30 * 60 * 1000;

// How a visit got in: the machine's NFC sticker or its QR code.
export type TapSource = "nfc" | "qr";

type UnlockRecord = { machineId: string; unlockedAt: number; source?: TapSource; expiresAt?: number };

// Works out which physical entry point a ?tap=<code> came from. NFC stickers
// and QR codes carry *different* codes for the same machine, so the code that
// matched is the source -- it can't be spoofed by editing a separate
// "source" URL parameter, and old NFC tags (programmed before QR existed)
// keep resolving to "nfc" without being reprogrammed.
export function resolveTapSource(machine: Machine | undefined, tapParam: string | null): TapSource | null {
  if (!machine || !tapParam) return null;
  if (tapParam === machine.tapCode) return "nfc";
  if (tapParam === machine.qrCode) return "qr";
  return null;
}

function readUnlock(): UnlockRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw) as Partial<UnlockRecord>;
    if (!rec.machineId || !rec.unlockedAt) return null;
    if (Date.now() - rec.unlockedAt > UNLOCK_TTL_MS) return null;
    if (rec.expiresAt && Date.now() > rec.expiresAt) return null;
    return rec as UnlockRecord;
  } catch {
    return null;
  }
}

// The machine this tab is currently "at" (tapped within the last 30 minutes),
// so Home can offer a one-tap way back to logging on it.
export function getActiveMachineId(): string | null {
  return readUnlock()?.machineId ?? null;
}

// When logging on this machine closes on this screen (ms since 1970), or null
// when it isn't open here. The log page counts down to it.
export function getUnlockEnd(machineId: string): number | null {
  const rec = readUnlock();
  if (!rec || rec.machineId !== machineId) return null;
  const capped = rec.unlockedAt + UNLOCK_TTL_MS;
  return rec.expiresAt ? Math.min(rec.expiresAt, capped) : capped;
}

function writeUnlock(machineId: string, source: TapSource, expiresAt?: number) {
  if (typeof window === "undefined") return;
  try {
    const rec: UnlockRecord = { machineId, unlockedAt: Date.now(), source, ...(expiresAt ? { expiresAt } : {}) };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // sessionStorage unavailable (private browsing etc.) -- nothing to do;
    // useMachineLock will simply keep re-checking each navigation and this
    // tap's URL param will still unlock the current page itself.
  }
}

// A refresh, a double-fired effect or a quick back-and-forth would otherwise
// log the same physical scan several times. Returns true the first time a
// given machine is claimed, then false for the next 60 seconds.
const TAP_DEDUPE_KEY = "racked:last-recorded-tap";
const TAP_DEDUPE_MS = 60 * 1000;

export function claimTapRecord(machineId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.sessionStorage.getItem(TAP_DEDUPE_KEY);
    if (raw) {
      const last = JSON.parse(raw) as { machineId?: string; at?: number };
      if (last.machineId === machineId && last.at && Date.now() - last.at < TAP_DEDUPE_MS) return false;
    }
    window.sessionStorage.setItem(TAP_DEDUPE_KEY, JSON.stringify({ machineId, at: Date.now() }));
  } catch {
    // sessionStorage unavailable -- better to over-count a scan than drop it.
  }
  return true;
}

export type LockStatus = "checking" | "unlocked" | "locked";

// Gates a machine's pages behind an actual scan of its NFC sticker or QR
// code, so people can't just click their way from one machine to another
// inside the app and log numbers for equipment they're not standing at. A
// scan is recognized by a ?tap=<code> query param matching that machine's
// own tapCode (NFC) or qrCode (QR) -- that param is only ever present when
// the link came from the physical sticker, since none of the app's own
// in-app links add it. Once verified, the
// machine stays "unlocked" (sessionStorage) so its Log/Guide/Feedback pages
// stay reachable for the rest of the visit -- the gate only blocks jumping
// to a *different* machine without a fresh tap.
export function useMachineLock(machine: Machine | undefined, tapParam: string | null): LockStatus {
  const [status, setStatus] = useState<LockStatus>("checking");

  useEffect(() => {
    if (!machine) return;
    const source = resolveTapSource(machine, tapParam);
    if (source) {
      writeUnlock(machine.id, source);
      setStatus("unlocked");
      return;
    }
    const rec = readUnlock();
    setStatus(rec?.machineId === machine.id ? "unlocked" : "locked");
  }, [machine, tapParam]);

  return status;
}

// ---- Machine cards (0018): racked.site/t/<code> ----------------------------
// The card's code is checked by the database (tap_in), never in the app. The
// /t page calls this with what the database said: unlock the machine on this
// screen until the pass runs out (or 30 minutes when there's no pass yet).
export function unlockMachine(machineId: string, source: TapSource, expiresAtIso?: string | null) {
  const t = expiresAtIso ? Date.parse(expiresAtIso) : NaN;
  writeUnlock(machineId, source, Number.isFinite(t) ? t : undefined);
}

// Scanned while signed out: keep the code for a while, so the pass can be
// claimed right after signing in (Google sign-in leaves the page).
const PENDING_KEY = "racked:pending-tap";
const PENDING_MS = 30 * 60 * 1000;

export function savePendingTap(code: string, machineId: string) {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify({ code, machineId, at: Date.now() }));
  } catch {
    // storage blocked: they can scan again after signing in
  }
}

export function takePendingTap(): { code: string; machineId: string } | null {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(PENDING_KEY);
    const p = JSON.parse(raw) as { code?: string; machineId?: string; at?: number };
    if (!p.code || !p.machineId || !p.at || Date.now() - p.at > PENDING_MS) return null;
    return { code: p.code, machineId: p.machineId };
  } catch {
    return null;
  }
}

export type TapInResult = {
  ok: boolean;
  machine_id?: string;
  source?: TapSource;
  pass?: boolean;
  expires_at?: string;
  reason?: "unknown" | "signed_out" | "closed";
};

type LooseRpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };

// tap_in isn't in the generated database types yet (0018).
export async function tapIn(supabase: unknown, code: string, count = true) {
  const args: Record<string, unknown> = { p_code: code };
  if (!count) args.p_count = false;
  const { data, error } = await (supabase as LooseRpc).rpc("tap_in", args);
  return { data: (data as TapInResult | null) ?? null, error };
}
