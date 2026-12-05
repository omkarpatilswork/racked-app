"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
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
import Tour, { TourDots, TourTop } from "@/components/tour/Tour";
import { useGym } from "@/lib/gym";
import { installInfo } from "@/lib/tour";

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
  // first (0019), then the 30-second tour (components/tour), then the name
  // step. The same tour is in Settings › How to use Racked (/tour).
  const onlyTerms = params.get("terms") === "1";
  // Joined by scanning a machine card: after the agreement, straight to
  // logging there (name from Google). The tour waits on Home ("New here?").
  const atMachine = next.startsWith("/machine/");
  const quick = useRef(false);
  const [withTerms, setWithTerms] = useState<boolean | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [under18, setUnder18] = useState(false);
  const [phase, setPhase] = useState<"tour" | "name">("tour");
  const [tourStart, setTourStart] = useState<0 | -1>(0);
  const gym = useGym();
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

  // at a machine: no tour, no name step, back to the machine to log
  useEffect(() => {
    if (!atMachine || onlyTerms || withTerms === null || (withTerms && !agreed) || quick.current) return;
    quick.current = true;
    (async () => {
      setBusy(true);
      try {
        await markDone();
      } catch {
        try {
          window.sessionStorage.setItem(SKIP_KEY, "1");
        } catch {
          /* ignore */
        }
      }
      haptic("success");
      toast("You\u2019re in. Log your first set.");
      router.replace(next);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atMachine, onlyTerms, withTerms, agreed]);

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
  const firstName = profile?.display_name ? profile.display_name.trim().split(/\s+/)[0] : null;
  if (atMachine && !showTerms) return null; // on the way back to the machine

  // the tour, then the name step, both full screen (no bottom nav here)
  if (!showTerms && phase === "tour") {
    return (
      <div data-testid="welcome">
        <Tour
          mode="welcome"
          firstName={firstName}
          gymName={gym.name}
          start={tourStart}
          extraDots={1}
          busy={busy}
          onSkip={skip}
          onFinish={() => setPhase("name")}
        />
      </div>
    );
  }
  if (!showTerms) {
    const total = (installInfo().kind === "installed" ? 4 : 5) + 1;
    return (
      <div data-testid="welcome">
        <form className="tr tr-name" onSubmit={finish} aria-labelledby="w2" noValidate>
          <TourTop>
            <button type="button" className="tr-skip" onClick={skip} disabled={busy} data-testid="tour-skip">
              Skip
            </button>
          </TourTop>
          <div className="tr-copy">
            <p className="tr-eyebrow">Last thing</p>
            <h1 className="tr-h" id="w2">
              How should the gym see you?
            </h1>
            <p className="tr-p">Your name shows on the boards and the feed. Change it any time in Settings.</p>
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
          <div className="tr-foot">
            <TourDots total={total} on={total - 1} />
            <div className="tr-btns">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setTourStart(-1);
                  setPhase("tour");
                }}
                disabled={busy}
                data-testid="welcome-back"
              >
                Back
              </button>
              <button type="submit" className="btn btn-yellow" disabled={busy} data-testid="welcome-finish">
                {busy ? "Saving…" : "Let’s go"} {!busy && <Icon name="flame" />}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // the agreement (no Skip: it's the legal step)
  return (
    <div className="page stack-lg welcome" data-testid="welcome" style={{ paddingTop: "calc(16px + env(safe-area-inset-top, 0px))" }}>
      <div className="row">
        <div className="brand">
          <BoltMark className="brand-bolt" />
          <span className="brand-word">RACKED</span>
          <span className="brand-sub">× BIJLEE</span>
        </div>
      </div>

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

      <div className="sticky-cta">
        <button type="button" className="btn btn-yellow btn-lg" onClick={agree} disabled={busy} data-testid="welcome-agree">
          {busy ? "Saving…" : `I\u2019m ${LEGAL.minAge}+ and I agree`} {!busy && <Icon name="chev" />}
        </button>
        <button type="button" className="text-btn wn-under" onClick={() => setUnder18(true)} disabled={busy} data-testid="welcome-under18">
          I&rsquo;m under {LEGAL.minAge}
        </button>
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
