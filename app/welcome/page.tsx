"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Icon from "@/components/Icon";
import BoltMark from "@/components/BoltMark";
import ConfirmSheet from "@/components/ConfirmSheet";
import { useAuth, type Profile } from "@/lib/auth-context";
import { createClient } from "@/lib/supabase/client";
import { deleteMyAccount, setInstagramHandle, updateMyProfile } from "@/lib/data";
import { acceptTerms, needsTerms } from "@/lib/consent";
import { LEGAL } from "@/lib/legal";
import { cleanHandle } from "@/lib/instagram";
import { cleanDisplayName } from "@/lib/profileRules";
import { haptic } from "@/lib/haptics";
import { toast } from "@/lib/toast";
import { safeNext as safePath } from "@/lib/safeNext";

const SKIP_KEY = "racked:welcome-skipped";
function safeNext(raw: string | null) {
  const p = safePath(raw, "/home");
  return p.startsWith("/welcome") || p === "/" ? "/home" : p;
}

export default function WelcomePage() {
  return (
    <Suspense fallback={null}>
      <Welcome />
    </Suspense>
  );
}

function Welcome() {
  const { session, profile, loading, setProfileData, refreshProfile, signOut } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // ?terms=1: a member who joined before go-live (or before the terms
  // changed) only agrees, then carries on. Otherwise: a new member agrees
  // first (0019), then the 20-second tour.
  const onlyTerms = params.get("terms") === "1";
  const [withTerms, setWithTerms] = useState<boolean | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [under18, setUnder18] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [ig, setIg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !session) router.replace("/");
  }, [loading, session, router]);

  useEffect(() => {
    if (profile && !name) setName(profile.display_name || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // decided once, when the profile arrives: does this visit start with the agreement?
  useEffect(() => {
    if (!profile || withTerms !== null) return;
    const must = needsTerms(profile);
    setWithTerms(must);
    if (onlyTerms && !must) router.replace(next); // already agreed
  }, [profile, withTerms, onlyTerms, next, router]);

  async function agree() {
    if (busy) return;
    setBusy(true);
    try {
      const row = await acceptTerms(supabase);
      if (row && profile) setProfileData({ ...profile, ...(row as Partial<Profile>) });
      haptic("success");
      setAgreed(true);
      if (onlyTerms) router.replace(next);
      else setBusy(false);
    } catch (err) {
      console.error(err);
      toast("Couldn't save — check your connection and try again");
      setBusy(false);
    }
  }

  // "I'm under 18": Racked is 18+, so the new account is deleted right away.
  async function leaveUnder18() {
    if (!session || busy) return;
    setBusy(true);
    try {
      await deleteMyAccount(supabase, session.user.id);
      await signOut();
      toast(`Account deleted. Racked is for members ${LEGAL.minAge} and over.`);
      router.replace("/");
    } catch (err) {
      console.error(err);
      toast("Couldn't delete — check your connection and try again");
      setBusy(false);
    }
  }

  async function markDone(displayName?: string) {
    try {
      const row = await updateMyProfile(supabase, { displayName: displayName ?? null, onboarded: true });
      if (row && profile) setProfileData({ ...profile, ...row });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // database update 0009 not run yet -> nothing to mark; carry on
      if (code !== "PGRST202" && code !== "42883") throw err;
    }
  }

  async function finish(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const n = cleanDisplayName(name);
    if (!n.ok) {
      setError(n.error);
      return;
    }
    const h = cleanHandle(ig);
    if (h === undefined) {
      setError("That Instagram handle doesn't look right — or leave it empty.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await markDone(n.value !== profile?.display_name ? n.value : undefined);
      if (h) await setInstagramHandle(supabase, h).catch(() => {});
      await refreshProfile();
      haptic("success");
      router.replace(next);
    } catch (err) {
      console.error(err);
      toast("Couldn't save — check your connection and try again");
      setBusy(false);
    }
  }

  async function skip() {
    if (busy) return;
    setBusy(true);
    try {
      await markDone();
    } catch {
      // Couldn't save (offline?). Remember the skip for this browser session
      // so the welcome doesn't bounce them straight back; it'll show again
      // next visit.
      try {
        window.sessionStorage.setItem(SKIP_KEY, "1");
      } catch {
        /* ignore */
      }
    }
    router.replace(next);
  }

  if (loading || !session || withTerms === null) return null;

  const showTerms = withTerms && !agreed;
  if (onlyTerms && !showTerms) return null;
  const steps = 3 + (withTerms ? 1 : 0);
  const dot = (withTerms ? 1 : 0) + (showTerms ? -1 : step);
  return (
    <div className="page stack-lg welcome" data-testid="welcome" style={{ paddingTop: "calc(16px + env(safe-area-inset-top, 0px))" }}>
      <div className="row">
        <div className="brand">
          <BoltMark className="brand-bolt" />
          <span className="brand-word">RACKED</span>
          <span className="brand-sub">× BIJLEE</span>
        </div>
        {!showTerms && (
          <button type="button" className="text-btn" onClick={skip} disabled={busy} data-testid="welcome-skip">
            Skip
          </button>
        )}
      </div>

      {showTerms && (
        <section className="stack-lg" aria-labelledby="wa" data-testid="welcome-terms">
          <div>
            <h1 id="wa" style={{ fontSize: 28, margin: "0 0 8px" }}>
              {onlyTerms ? "We\u2019ve updated our terms" : "One quick thing"}
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              {onlyTerms ? "Racked is going live. Here\u2019s what\u2019s new." : "Before your first set."}
            </p>
          </div>
          {onlyTerms && (
            <ul className="card wn-list" data-testid="welcome-whats-new">
              <li>Terms of use and a full Privacy policy</li>
              <li>Prize rules: who can win and how prizes are handed out</li>
              <li>Logging stays open for {LEGAL.windowMinutes} minutes after you scan or tap a machine</li>
              <li>A switch in Settings to hide your name on the gym TV</li>
            </ul>
          )}
          <div className="stack">
            <div className="ob-step">
              <div className="n">
                <Icon name="user" />
              </div>
              <div>
                <b>For members {LEGAL.minAge}+</b>
                <span>You need to be {LEGAL.minAge} or older to use Racked.</span>
              </div>
            </div>
            <div className="ob-step">
              <div className="n">
                <Icon name="tv" />
              </div>
              <div>
                <b>Your name on the TV</b>
                <span>First name and scores show on the gym TV and boards. Turn it off in Settings.</span>
              </div>
            </div>
            <div className="ob-step">
              <div className="n">
                <Icon name="shield" />
              </div>
              <div>
                <b>Train at your own risk</b>
                <span>Racked isn&rsquo;t medical advice. Lift within your limits.</span>
              </div>
            </div>
          </div>
          <p className="faint wn-agree">
            By tapping below you agree to the <Link href="/terms">Terms of use</Link>, <Link href="/privacy">Privacy policy</Link> and{" "}
            <Link href="/prize-rules">Prize rules</Link>.
          </p>
        </section>
      )}

      {!showTerms && step === 0 && (
        <section className="stack-lg" aria-labelledby="w0">
          <div className="ob-art" aria-hidden="true">
            <div className="ob-glyph">
              <Icon name="flame" />
            </div>
          </div>
          <div>
            <h1 id="w0" style={{ fontSize: 28, margin: "0 0 8px" }}>
              Welcome{profile?.display_name ? `, ${profile.display_name.split(" ")[0]}` : ""}.
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              Racked turns this gym&rsquo;s machines into a live training log. Here&rsquo;s the 20-second version.
            </p>
          </div>
          <div className="stack">
            <div className="ob-step">
              <div className="n">
                <Icon name="bolt" />
              </div>
              <div>
                <b>Log in two taps</b>
                <span>Weight, reps, done. We remember your last set.</span>
              </div>
            </div>
            <div className="ob-step">
              <div className="n">
                <Icon name="trophy" />
              </div>
              <div>
                <b>Beat your best</b>
                <span>Personal bests and a streak that keep you coming back.</span>
              </div>
            </div>
            <div className="ob-step">
              <div className="n">
                <Icon name="flame" />
              </div>
              <div>
                <b>Train together</b>
                <span>See what the gym is lifting and give kudos.</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {!showTerms && step === 1 && (
        <section className="stack-lg" aria-labelledby="w1">
          <div className="ob-art" aria-hidden="true">
            <div className="ob-phone">
              <Icon name="phone" />
              <span className="ob-waves">
                <Icon name="nfc" />
              </span>
            </div>
          </div>
          <div>
            <h1 id="w1" style={{ fontSize: 28, margin: "0 0 8px" }}>
              Tap or scan at any machine
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              Every machine has a Racked sticker. Sets can only be logged at the machine — that keeps the leaderboard honest.
            </p>
          </div>
          <div className="stack">
            <div className="ob-step">
              <div className="n">
                <Icon name="nfc" />
              </div>
              <div>
                <b>Hold your phone to the sticker</b>
                <span>The top of the phone, unlocked. Most phones open Racked instantly.</span>
              </div>
            </div>
            <div className="ob-step">
              <div className="n">
                <Icon name="qr" />
              </div>
              <div>
                <b>No NFC? Scan the QR code</b>
                <span>Point your camera at the code beside the sticker.</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {!showTerms && step === 2 && (
        <form className="stack-lg" onSubmit={finish} aria-labelledby="w2" noValidate>
          <div>
            <h1 id="w2" style={{ fontSize: 28, margin: "0 0 8px" }}>
              How should the gym see you?
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              Your name shows on the feed and leaderboards. You can change it any time in Settings.
            </p>
          </div>
          <div className="card stack">
            <div>
              <label className="field-label" htmlFor="w-name">
                Display name
              </label>
              <input
                id="w-name"
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="nickname"
                data-testid="welcome-name"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="w-ig">
                Instagram <span className="faint">(optional)</span>
              </label>
              <input
                id="w-ig"
                className="field"
                value={ig}
                onChange={(e) => setIg(e.target.value)}
                placeholder="@yourhandle"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <div className="field-hint">Shown next to your name for other members.</div>
            </div>
            {error && (
              <div className="field-error" role="alert">
                {error}
              </div>
            )}
          </div>
          <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>
            Your sets and personal bests are visible to other signed-in members of this gym. Photos are only shared if you choose.{" "}
            <Link href="/privacy" className="link">
              Privacy
            </Link>
          </p>
        </form>
      )}

      <div className="sticky-cta">
        {!onlyTerms && (
          <div className="ob-dots" aria-label={`Step ${dot + 1} of ${steps}`} style={{ marginBottom: 14 }}>
            {Array.from({ length: steps }, (_, i) => (
              <i key={i} className={i === dot ? "on" : ""} />
            ))}
          </div>
        )}
        {showTerms ? (
          <>
            <button type="button" className="btn btn-yellow btn-lg" onClick={agree} disabled={busy} data-testid="welcome-agree">
              {busy ? "Saving…" : `I\u2019m ${LEGAL.minAge}+ and I agree`} {!busy && <Icon name="chev" />}
            </button>
            <button type="button" className="text-btn wn-under" onClick={() => setUnder18(true)} disabled={busy} data-testid="welcome-under18">
              I&rsquo;m under {LEGAL.minAge}
            </button>
          </>
        ) : step < 2 ? (
          <button type="button" className="btn btn-yellow btn-lg" onClick={() => setStep((s) => s + 1)} data-testid="welcome-next">
            Next <Icon name="chev" />
          </button>
        ) : (
          <button type="button" className="btn btn-yellow btn-lg" onClick={() => finish()} disabled={busy} data-testid="welcome-finish">
            {busy ? "Saving…" : "Let's go"} {!busy && <Icon name="flame" />}
          </button>
        )}
        {!showTerms && step > 0 && (
          <button type="button" className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => setStep((s) => s - 1)} disabled={busy}>
            Back
          </button>
        )}
      </div>
      <ConfirmSheet
        open={under18}
        title={`Racked is for ${LEGAL.minAge}+`}
        body={<>We&rsquo;ll delete this account now. Nothing you&rsquo;ve added is kept. You can still train at the gym as usual.</>}
        confirmLabel="Delete my account"
        danger
        busy={busy}
        onConfirm={leaveUnder18}
        onClose={() => setUnder18(false)}
      />
    </div>
  );
}
