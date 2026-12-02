"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { applyTheme, getThemePref } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { captureInstallPrompt } from "@/lib/install";
import { useAuth } from "@/lib/auth-context";
import { createClient } from "@/lib/supabase/client";
import { takePendingTap, tapIn, unlockMachine } from "@/lib/machineLock";

// App-wide side effects that don't render anything:
//  - keep "System" theme in sync if the phone switches light/dark
//  - register the service worker (installable app + offline page), prod only
//  - show a friendly message if Google sign-in failed and bounced back
//  - after signing in, claim the tap pass for a machine card scanned while
//    signed out (0018), so the first set can be logged straight away
function Effects() {
  const params = useSearchParams();
  const { session } = useAuth();
  const signedIn = !!session;

  useEffect(() => {
    if (!signedIn) return;
    const pending = takePendingTap();
    if (!pending) return;
    tapIn(createClient(), pending.code, false).then(({ data: r }) => {
      if (r?.ok && r.pass && r.machine_id) unlockMachine(r.machine_id, r.source === "nfc" ? "nfc" : "qr", r.expires_at);
    });
  }, [signedIn]);

  useEffect(() => {
    applyTheme(getThemePref());
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const onChange = () => {
      if (getThemePref() === "system") applyTheme("system");
    };
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => captureInstallPrompt(), []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  useEffect(() => {
    if (params.get("auth_error")) {
      toast("Sign-in didn't finish — please try again");
      const url = new URL(window.location.href);
      url.searchParams.delete("auth_error");
      window.history.replaceState(null, "", url.toString());
    }
  }, [params]);

  return null;
}

export default function AppEffects() {
  return (
    <Suspense fallback={null}>
      <Effects />
    </Suspense>
  );
}
