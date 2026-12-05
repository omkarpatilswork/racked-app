"use client";

// The tour (components/tour): which "Add to Home Screen" steps fit the phone
// and browser the member is on. Screen 5 of the tour shows exactly one of
// these, and is left out when Racked is already opened from its icon.

import { canPromptInstall, isStandalone } from "@/lib/install";
import { inAppBrowser } from "@/lib/inApp";

export type InstallKind =
  | "installed" // opened from the home-screen icon: screen 5 is left out
  | "prompt" // Android Chrome / Edge: one button opens the browser's own install box
  | "android" // Android without that box (Samsung Internet, Firefox…): ⋮ then Add to Home screen
  | "ios-safari" // iPhone Safari: Share (iOS 26: ⋯ first), then Add to Home Screen
  | "ios-chrome" // iPhone Chrome: Share in the address bar, then Add to Home Screen
  | "ios-other" // other iPhone browsers: Share, then Add to Home Screen
  | "inapp" // Instagram, Facebook, WhatsApp… browsers can't add icons: open in Safari/Chrome first
  | "desktop"; // a laptop: "Racked lives on your phone" + a QR to open it there

export type InstallInfo = { kind: InstallKind; app: string | null; dotsFirst: boolean };

export function installInfo(ua = typeof navigator === "undefined" ? "" : navigator.userAgent, opts?: { standalone?: boolean; canPrompt?: boolean; coarse?: boolean }): InstallInfo {
  const standalone = opts?.standalone ?? isStandalone();
  const canPrompt = opts?.canPrompt ?? canPromptInstall();
  const coarse =
    opts?.coarse ?? (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && coarse); // iPadOS says "Macintosh"
  const android = /Android/i.test(ua);
  const none = { app: null, dotsFirst: false };

  if (standalone) return { kind: "installed", ...none };
  const inApp = inAppBrowser(ua);
  if (inApp) return { kind: "inapp", app: inApp.app, dotsFirst: false };
  if (ios) {
    if (/CriOS/i.test(ua)) return { kind: "ios-chrome", ...none };
    if (/FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\//i.test(ua)) return { kind: "ios-other", ...none };
    // Safari 26 (iOS 26) moved Share into the ⋯ menu.
    const v = Number((/Version\/(\d+)/.exec(ua) || [])[1] || 0);
    return { kind: "ios-safari", app: null, dotsFirst: v >= 26 };
  }
  if (canPrompt && (android || coarse)) return { kind: "prompt", ...none };
  if (android || /Mobile/i.test(ua) || coarse) return { kind: "android", ...none };
  return { kind: "desktop", ...none };
}

// Has this phone seen the tour? Set the moment the tour opens (in /welcome
// or /tour). Members who joined at a machine skip the tour there, so Home
// shows them a "New here?" card until they watch it or close the card.
export const TOUR_SEEN_KEY = "racked:tour-seen";
export function tourSeen() {
  try {
    return !!window.localStorage.getItem(TOUR_SEEN_KEY);
  } catch {
    return true; // no storage: never nag
  }
}
export function markTourSeen() {
  try {
    window.localStorage.setItem(TOUR_SEEN_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}
