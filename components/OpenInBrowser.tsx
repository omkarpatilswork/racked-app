"use client";

// "Open in Chrome / Safari": Google blocks sign-in inside apps' built-in
// browsers (Instagram, Facebook, WhatsApp…), so every "Continue with Google"
// in one of them opens this sheet instead of Google's error page
// (lib/auth-context.tsx signInWithGoogle). Mounted once in the layout.

import { useEffect, useState } from "react";
import Sheet from "@/components/Sheet";
import Icon from "@/components/Icon";
import { chromeIntent, inAppBrowser } from "@/lib/inApp";
import { haptic } from "@/lib/haptics";
import { toast } from "@/lib/toast";

const OPEN = "racked:open-in-browser";

/** Opens the sheet. `next` = where they wanted to go after signing in. */
export function openInBrowserSheet(next?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN, { detail: { next: next || null } }));
}

function pageUrl(next: string | null) {
  const { origin, pathname, search } = window.location;
  // keep them where they are; the TV/join pages lead to Home after sign-in anyway
  const path = next && next.startsWith("/") && !next.startsWith("//") && pathname === "/" ? next : pathname + search;
  return origin + path;
}

export default function OpenInBrowserHost() {
  const [open, setOpen] = useState<null | { next: string | null }>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const on = (e: Event) => {
      setCopied(false);
      setOpen({ next: (e as CustomEvent<{ next: string | null }>).detail?.next ?? null });
    };
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);

  if (!open) return null;
  const where = inAppBrowser();
  const app = where?.app || null;
  const android = /Android/i.test(navigator.userAgent);
  const url = pageUrl(open.next);
  const host = url.replace(/^https?:\/\//, "").replace(/\/$/, "");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      haptic("tap");
    } catch {
      toast(url);
    }
  }

  return (
    <Sheet open onClose={() => setOpen(null)} title={android ? "Open Racked in Chrome" : "Open Racked in Safari"} testId="open-in-browser" layer={80}>
      <p className="muted center" style={{ margin: "0 0 16px", fontSize: 14.5 }}>
        Google sign-in doesn&rsquo;t work inside {app ? `${app}’s` : "this app’s"} browser. Open Racked in {android ? "Chrome" : "Safari or Chrome"},
        then sign in there. It takes a few seconds.
      </p>
      {android && (
        <a className="btn btn-yellow" href={chromeIntent(url)} data-testid="open-in-chrome" style={{ marginBottom: 10 }}>
          <Icon name="external" /> Open in Chrome
        </a>
      )}
      <div className="oib-url">{host}</div>
      <button type="button" className={`btn ${android ? "btn-ghost" : "btn-yellow"}`} onClick={copy} data-testid="open-in-copy">
        <Icon name={copied ? "check" : "copy"} /> {copied ? "Link copied" : "Copy link"}
      </button>
      <p className="faint center" style={{ fontSize: 13, margin: "14px 0 0" }}>
        {android ? (
          <>
            Or tap <b>⋮</b> at the top and choose <b>Open in Chrome</b>.
          </>
        ) : (
          <>
            Or tap <b>⋯</b> at the top and choose <b>Open in external browser</b>, or paste the link in Safari.
          </>
        )}
      </p>
    </Sheet>
  );
}
