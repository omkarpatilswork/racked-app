"use client";

// The 30-second tour: what Racked is, logging a set, boards + prizes, the
// feed, and putting Racked on the home screen. New members see it once in
// /welcome (after the agreement, before the name step); anyone can replay it
// from Settings › How to use Racked (/tour). It saves nothing by itself.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import BoltMark from "@/components/BoltMark";
import { ArtClimb, ArtInstall, ArtLog, ArtShare, ArtWhat, type TourPrize } from "@/components/tour/TourArt";
import { createClient } from "@/lib/supabase/client";
import { fetchRewardsOverview, isStrength, prizeForRank, timeLeft } from "@/lib/rewards";
import { onInstallChange, promptInstall } from "@/lib/install";
import { installInfo, markTourSeen, type InstallInfo } from "@/lib/tour";
import { LEGAL } from "@/lib/legal";
import { SITE_URL } from "@/lib/site";
import { haptic } from "@/lib/haptics";
import { toast } from "@/lib/toast";

export type TourMode = "welcome" | "replay";
type Key = "what" | "log" | "climb" | "share" | "install";

export function TourTop({ children }: { children?: React.ReactNode }) {
  return (
    <div className="tr-top">
      <div className="brand">
        <BoltMark className="brand-bolt" />
        <span className="brand-word">RACKED</span>
        <span className="brand-sub">× BIJLEE</span>
      </div>
      {children}
    </div>
  );
}

export function TourDots({ total, on }: { total: number; on: number }) {
  return (
    <>
      <div className="tr-dots" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i === on ? "on" : ""} />
        ))}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="tour-step">
        Step {on + 1} of {total}
      </p>
    </>
  );
}

const NO_PRIZE: TourPrize = { title: null, imageUrl: null, strength: true, endsIn: null, period: "week" };

export default function Tour({
  mode,
  firstName,
  gymName,
  start = 0,
  extraDots = 0,
  busy = false,
  onSkip,
  onFinish,
}: {
  mode: TourMode;
  firstName?: string | null;
  gymName: string;
  start?: number; // -1 = the last screen (back from the name step)
  extraDots?: number; // steps that come after the tour (the name step)
  busy?: boolean;
  onSkip: () => void; // Skip (welcome) or Close (replay)
  onFinish: () => void; // past the last screen
}) {
  const replay = mode === "replay";
  const [info, setInfo] = useState<InstallInfo | null>(null);
  const [prize, setPrize] = useState<TourPrize>(NO_PRIZE);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [copied, setCopied] = useState(false);
  const moved = useRef(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // seen once it opens, so Home's "New here?" card stops showing
  useEffect(() => markTourSeen(), []);

  // the phone/browser decides screen 5 (and whether it shows at all)
  useEffect(() => {
    setInfo(installInfo());
    return onInstallChange(() => setInfo(installInfo()));
  }, []);

  // this week's real prize, set in R&R; quietly falls back without it
  useEffect(() => {
    let live = true;
    fetchRewardsOverview(createClient())
      .then((ov) => {
        if (!live || !ov) return;
        const s = ov.season;
        const p = prizeForRank(s?.prizes, 1);
        setPrize({
          title: p?.title?.trim() || null,
          imageUrl: p?.image_url || null,
          strength: isStrength(ov),
          endsIn: s?.ends_at && timeLeft(s.ends_at) !== "Ended" ? timeLeft(s.ends_at).split(" ")[0] || null : null,
          period: ov.period === "month" ? "month" : "week",
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const keys = useMemo<Key[]>(() => {
    const k: Key[] = ["what", "log", "climb", "share"];
    if (info && info.kind !== "installed") k.push("install");
    return k;
  }, [info]);
  const last = keys.length - 1;

  // start on the last screen when coming back from the name step
  useEffect(() => {
    if (info && start === -1 && !moved.current) setI(last);
  }, [info, start, last]);

  const go = useCallback(
    (to: number) => {
      if (to < 0) return;
      if (to > last) {
        onFinish();
        return;
      }
      moved.current = true;
      setDir(to > i ? 1 : -1);
      setI(to);
    },
    [i, last, onFinish],
  );

  // after moving, put focus on the new headline so screen readers read it
  useEffect(() => {
    if (moved.current) headRef.current?.focus({ preventScroll: true });
  }, [i]);

  // ← → keys move; Esc closes the replay
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === "Escape" && replay) onSkip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, i, replay, onSkip]);

  if (!info) return null;
  const key = keys[Math.min(i, last)];
  const total = keys.length + extraDots;
  const isLast = i >= last;

  async function install() {
    const ok = await promptInstall().catch(() => false);
    if (ok) {
      haptic("success");
      toast("Racked is on your home screen");
    }
    go(i + 1);
  }

  // the address they're on (www.racked.site in production)
  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;

  async function copy() {
    const url = `${origin}/`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      haptic("tap");
    } catch {
      toast(url);
    }
  }

  const k = info.kind;
  const desk = k === "desktop";
  let eyebrow = "";
  let head = "";
  let body: React.ReactNode = null;
  let art: React.ReactNode = null;
  if (key === "what") {
    eyebrow = replay ? "How to use Racked" : firstName ? `Welcome, ${firstName}` : "Welcome";
    head = "Every machine has a leaderboard.";
    body = <>Log your sets at {gymName}, climb the boards and win prizes every week.</>;
    art = <ArtWhat />;
  } else if (key === "log") {
    eyebrow = "Step 1 · Log";
    head = "Log a set in 10 seconds.";
    body = <>Tap or scan the card on the machine, pick weight and reps, tap Log. Logging stays open {LEGAL.windowMinutes} minutes.</>;
    art = <ArtLog windowMinutes={LEGAL.windowMinutes} />;
  } else if (key === "climb") {
    const word = prize.period === "month" ? "month" : "week";
    eyebrow = "Step 2 · Climb";
    head = `Climb the board. Win every ${word}.`;
    body = prize.strength ? (
      <>
        Your score is the weight you lift for your size, so it&rsquo;s fair for everyone. <b>#1 Men</b> and <b>#1 Women</b> win the {word}&rsquo;s prize.
      </>
    ) : (
      <>Every set counts. The top of the board wins the {word}&rsquo;s prize.</>
    );
    art = <ArtClimb prize={prize} />;
  } else if (key === "share") {
    eyebrow = "Step 3 · Share";
    head = "Share it with the gym.";
    body = (
      <>
        Tap <b>+</b> to post a photo, a transformation or a pump check. Your PBs show up by themselves, and friends give kudos.
      </>
    );
    art = <ArtShare />;
  } else {
    eyebrow = "Step 4 · Quick in";
    head = desk ? "Racked lives on your phone." : "Put Racked on your home screen.";
    const dots = k === "ios-safari" && info.dotsFirst;
    // iPhone home-screen apps don't share Safari's sign-in (Apple's design),
    // so iPhone steps say to sign in once more from the icon.
    body =
      k === "ios-safari" ? (
        <>
          In Safari: tap {dots && (
            <>
              <b>⋯</b>, then{" "}
            </>
          )}
          <b>Share</b>, then <b>Add to Home Screen</b>. Open it from the icon and sign in once more.
        </>
      ) : k === "ios-chrome" ? (
        <>
          In Chrome: tap <b>Share</b> at the top, then <b>Add to Home Screen</b>. Open it from the icon and sign in once more.
        </>
      ) : k === "ios-other" ? (
        <>
          Tap <b>Share</b>, then <b>Add to Home Screen</b>. Open it from the icon and sign in once more.
        </>
      ) : k === "android" ? (
        <>
          In your browser, tap <b>⋮</b>, then <b>Add to Home screen</b> or <b>Install app</b>. One tap next time.
        </>
      ) : desk ? (
        <>Scan the code with your phone to open Racked there, then add it to your home screen.</>
      ) : k === "inapp" ? null : (
        <>One tap next time. You stay signed in, or just scan any machine card.</>
      );
    art = <ArtInstall info={info} onCopy={copy} copied={copied} origin={origin} />;
  }

  const prompt = key === "install" && k === "prompt";
  const doneLabel = replay ? "Done" : "Next";

  return (
    <div
      className="tr"
      data-testid="tour"
      data-mode={mode}
      data-screen={key}
      data-install={k}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const s = touch.current;
        const t = e.changedTouches[0];
        touch.current = null;
        if (!s || !t) return;
        const dx = t.clientX - s.x;
        const dy = t.clientY - s.y;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        if (dx < 0) go(i + 1);
        else go(i - 1);
      }}
    >
      <TourTop>
        <button type="button" className="tr-skip" onClick={onSkip} disabled={busy} data-testid="tour-skip">
          {replay ? (
            <>
              Close <Icon name="x" />
            </>
          ) : (
            "Skip"
          )}
        </button>
      </TourTop>

      <section key={key} className={`tr-body ${dir > 0 ? "in-next" : "in-back"}`} aria-labelledby="tr-h">
        {art}
        <div className="tr-copy">
          <p className="tr-eyebrow">{eyebrow}</p>
          <h1 className="tr-h" id="tr-h" ref={headRef} tabIndex={-1}>
            {head}
          </h1>
          {body && <p className="tr-p">{body}</p>}
        </div>
      </section>

      <div className="tr-foot">
        <TourDots total={total} on={i} />
        {prompt ? (
          <div className="tr-btns">
            <button type="button" className="btn btn-ghost" onClick={() => go(i + 1)} disabled={busy} data-testid="tour-later">
              Later
            </button>
            <button type="button" className="btn btn-yellow" onClick={install} disabled={busy} data-testid="tour-install">
              <Icon name="download" /> Add to Home screen
            </button>
          </div>
        ) : (
          <div className={`tr-btns${i === 0 ? " one" : ""}`}>
            {i > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => go(i - 1)} disabled={busy} data-testid="tour-back">
                Back
              </button>
            )}
            <button type="button" className="btn btn-yellow" onClick={() => go(i + 1)} disabled={busy} data-testid={isLast && replay ? "tour-done" : "tour-next"}>
              {isLast ? doneLabel : "Next"} <Icon name={isLast && replay ? "check" : "chev"} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
