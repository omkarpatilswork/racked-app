"use client";

// The tour (components/tour): which "Add to Home Screen" steps fit the phone
// and browser the member is on. Screen 5 of the tour shows exactly one of
// these, and is left out when Racked is already opened from its icon.

import { canPromptInstall, isStandalone } from "@/lib/install";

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

// In-app browsers that can't add a home-screen icon, and the name we show.
const IN_APP: [RegExp, string][] = [
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/WhatsApp/i, "WhatsApp"],
  [/Snapchat/i, "Snapchat"],
  [/LinkedInApp/i, "LinkedIn"],
  [/\bLine\//i, "LINE"],
  [/Twitter|XApp/i, "X"],
];

export function installInfo(ua = typeof navigator === "undefined" ? "" : navigator.userAgent, opts?: { standalone?: boolean; canPrompt?: boolean; coarse?: boolean }): InstallInfo {
  const standalone = opts?.standalone ?? isStandalone();
  const canPrompt = opts?.canPrompt ?? canPromptInstall();
  const coarse =
    opts?.coarse ?? (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && coarse); // iPadOS says "Macintosh"
  const android = /Android/i.test(ua);
  const none = { app: null, dotsFirst: false };

  if (standalone) return { kind: "installed", ...none };
  for (const [re, name] of IN_APP) if (re.test(ua)) return { kind: "inapp", app: name, dotsFirst: false };
  if (android && /; wv\)/.test(ua)) return { kind: "inapp", app: null, dotsFirst: false }; // some other app's WebView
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
