"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MACHINE_MAP } from "@/lib/machines";
import { savePendingTap, tapIn, unlockMachine } from "@/lib/machineLock";
import { BrandMark } from "@/components/Topbar";

// racked.site/t/<code>: where every machine card's QR code and NFC tag point
// (0018_tap_passes.sql). The database checks the code (tap_in): it counts
// the scan for that card, and a signed-in member gets a 30-minute pass for (0019)
// that machine. Then we go straight to the machine page. Scanned while
// signed out: the code is kept so the pass is claimed right after sign-in.
type View = "opening" | "unknown" | "offline" | "updating";

export default function TapPage({ params }: { params: { code: string } }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>("opening");
  const [attempt, setAttempt] = useState(0);
  const started = useRef<number>(-1);

  useEffect(() => {
    if (started.current === attempt) return; // React dev double-run: count a scan once
    started.current = attempt;
    const code = decodeURIComponent(params.code || "").trim().toUpperCase();
    (async () => {
      const { data: r, error } = await tapIn(supabase, code);
      if (error) {
        setView(error.code === "PGRST202" ? "updating" : "offline");
        return;
      }
      if (!r?.ok || !r.machine_id || !MACHINE_MAP[r.machine_id]) {
        setView("unknown");
        return;
      }
      const source = r.source === "nfc" ? "nfc" : "qr";
      unlockMachine(r.machine_id, source, r.pass ? r.expires_at : null);
      if (!r.pass && r.reason === "signed_out") savePendingTap(code, r.machine_id);
      router.replace(`/machine/${r.machine_id}`);
    })();
    // no cleanup on purpose: React's dev double-run skips the second call
    // (see the ref above), so the first one must be allowed to finish
  }, [params.code, attempt, router, supabase]);

  return (
    <main className="page stack-lg" data-testid="tap-page" style={{ minHeight: "80vh", justifyContent: "center", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
      <BrandMark />
      {view === "opening" && (
        <p className="muted" data-testid="tap-opening" aria-live="polite">
          Opening your machine…
        </p>
      )}
      {view === "unknown" && (
        <div className="stack" data-testid="tap-unknown">
          <h1 style={{ fontSize: 22, margin: 0 }}>This card isn’t linked to a machine</h1>
          <p className="muted" style={{ margin: 0 }}>Ask the front desk, or scan the card on another machine.</p>
          <Link href="/home" className="btn btn-primary">
            Go to Racked
          </Link>
        </div>
      )}
      {view === "offline" && (
        <div className="stack" data-testid="tap-offline">
          <h1 style={{ fontSize: 22, margin: 0 }}>Couldn’t reach Racked</h1>
          <p className="muted" style={{ margin: 0 }}>Check your internet, then try again.</p>
          <button type="button" className="btn btn-primary" onClick={() => { setView("opening"); setAttempt((a) => a + 1); }}>
            Try again
          </button>
        </div>
      )}
      {view === "updating" && (
        <div className="stack" data-testid="tap-updating">
          <h1 style={{ fontSize: 22, margin: 0 }}>Racked is updating</h1>
          <p className="muted" style={{ margin: 0 }}>Give it a minute, then scan the card again.</p>
        </div>
      )}
    </main>
  );
}
