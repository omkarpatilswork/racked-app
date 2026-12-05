"use client";

// Home v4, kept simple for launch: a hello, one slim row (streak, sets this
// week, share), one big "Log a set" button (a tap-or-scan guide, or "Log next
// set" right after you tap or scan a machine), the composer bar and one gym
// feed (PRs, pump checks, posts, transformations, gym notices and offers,
// last week's winners). Archived bits (level, body-weight card, feed tabs,
// prize and challenge cards) are switches in lib/features.ts.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Topbar from "@/components/Topbar";
import Sheet from "@/components/Sheet";
import Icon from "@/components/Icon";
import { shouldAskBody, useMyBody } from "@/components/BodySheet";
import { openBodySheet } from "@/lib/body";
import HomeFeed from "@/components/feed/HomeFeed";
import SignInSheet from "@/components/SignInSheet";
import Avatar from "@/components/Avatar";
import StaffNotices from "@/components/StaffNotices";
import GymMark from "@/components/GymMark";
import ShareStudio from "@/components/share/ShareStudio";
import type { StoryData } from "@/lib/story";
import { useAuth } from "@/lib/auth-context";
import { createClient } from "@/lib/supabase/client";
import { fetchAttendance, fetchMyStats, fetchWeekSummary, overallFromStats, type WeekSummary } from "@/lib/data";
import { openCreate } from "@/lib/feed";
import { useFeature } from "@/lib/features";
import { calculateMachineLevel } from "@/lib/gamification";
import { computeStreaks, dateStr, type AttendanceMap } from "@/lib/streaks";
import { getActiveMachineId } from "@/lib/machineLock";
import { MACHINE_MAP, MACHINES } from "@/lib/machines";
import { markTourSeen, tourSeen } from "@/lib/tour";

export default function HomePage() {
  const { session, profile, loading } = useAuth();

  return (
    <>
      <Topbar
        right={
          session ? (
            <Link href="/profile" aria-label="Your profile" className="avatar-link">
              <Avatar name={profile?.display_name} url={profile?.avatar_url} size={40} />
            </Link>
          ) : undefined
        }
      />
      <div className={`page home-page${session ? " hx" : " stack-lg"}`}>{loading ? <HomeSkeleton /> : session ? <SignedInHome /> : <SignedOutHome />}</div>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ height: 28, width: "60%", marginBottom: 12 }} />
      <div className="skeleton" style={{ height: 34, width: "90%", marginBottom: 16, borderRadius: 99 }} />
      <div className="fx-skel-card" />
    </div>
  );
}

function SignedInHome() {
  const { session, profile } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const uid = session!.user.id;
  const [overall, setOverall] = useState<ReturnType<typeof overallFromStats> | null>(null);
  const [attendance, setAttendance] = useState<AttendanceMap | null>(null);
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [share, setShare] = useState<StoryData | null>(null);
  const [guide, setGuide] = useState(false);
  const showLevel = useFeature("homeLevel");
  const showBodyCard = useFeature("homeBodyCard");
  const body = useMyBody();
  const [askBody, setAskBody] = useState(false);
  useEffect(() => setAskBody(shouldAskBody()), [body]);
  // "New here?": members in their first week who haven't seen the tour on
  // this phone (those who joined at a machine skipped it there)
  const [newHere, setNewHere] = useState(false);
  useEffect(() => {
    const since = profile?.onboarded_at || profile?.created_at;
    const fresh = !!since && Date.now() - new Date(since).getTime() < 7 * 86400000;
    setNewHere(fresh && !tourSeen());
  }, [profile?.onboarded_at, profile?.created_at]);

  useEffect(() => {
    setActiveId(getActiveMachineId());
    fetchMyStats(supabase, uid)
      .then((s) => setOverall(overallFromStats(s)))
      .catch(() => setOverall(overallFromStats({})));
    fetchAttendance(supabase, uid)
      .then(setAttendance)
      .catch(() => setAttendance({}));
    fetchWeekSummary(supabase, uid)
      .then(setWeek)
      .catch(() => setWeek(null));
  }, [supabase, uid]);

  const firstName = (profile?.display_name || "").split(" ")[0];
  const streaks = attendance ? computeStreaks(attendance) : null;
  const lvl = overall ? calculateMachineLevel(overall.totalXp) : null;
  const pct = lvl ? Math.min(100, Math.round((100 * lvl.into) / lvl.need)) : 0;
  const active = activeId ? MACHINE_MAP[activeId] : null;
  const firstSet = overall != null && overall.totalSets === 0;

  function shareWeek() {
    if (!week) return;
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const days = Object.keys(attendance || {}).filter((d) => d >= dateStr(monday)).length;
    setShare({
      kind: "week",
      title: `Week of ${monday.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
      sets: week.sets,
      volume: week.volume,
      pbs: week.pbs,
      days,
    });
  }

  return (
    <>
      <header className="hx-top">
        <div className="hx-hello">
          <h1>{firstName ? `Hey ${firstName}` : "Hey there"}</h1>
          <GymMark variant="chip" label="at" linkToPage />
        </div>
        <div className="hx-you" data-testid="you-line">
          <Link href="/leaderboard#progress" className="hx-chip" data-testid="tile-streak" aria-label={`${streaks ? streaks.current : 0} day streak, best ${streaks?.best ?? 0}`}>
            <Icon name="flame" />
            <b className="t-value num">{streaks ? streaks.current : "–"}</b>
            <span>day streak</span>
          </Link>
          <span className="hx-chip" data-testid="tile-week">
            <Icon name="bolt" />
            <b className="num">{week ? week.sets : "–"}</b>
            <span>{week?.sets === 1 ? "set" : "sets"} this week</span>
          </span>
          {showLevel && (
            <Link href="/profile" className="hx-chip" data-testid="tile-level" aria-label={lvl ? `Level ${lvl.level}, ${lvl.need - lvl.into} XP to the next` : "Your level"}>
              <span className="hx-ring" style={{ ["--p" as string]: pct }} aria-hidden="true" />
              <b className="num">{lvl ? lvl.level : "–"}</b>
              <span>level</span>
            </Link>
          )}
          {week && week.sets > 0 && (
            <button type="button" className="hx-chip hx-share" onClick={shareWeek} aria-label="Share your week" data-testid="share-week">
              <Icon name="share" />
            </button>
          )}
        </div>
      </header>

      <StaffNotices supabase={supabase} uid={uid} />

      {active ? (
        <Link href={`/machine/${active.id}/log`} className="hx-log" data-testid="resume-card">
          <span className="hx-log-ic num" aria-hidden="true">
            {active.number}
          </span>
          <span className="hx-log-copy">
            <b>Log next set</b>
            <small>{active.name} · you&rsquo;re here</small>
          </span>
          <span className="hx-log-go" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </Link>
      ) : (
        <button type="button" className="hx-log" onClick={() => setGuide(true)} data-testid="home-log">
          <span className="hx-log-ic" aria-hidden="true">
            <Icon name="nfc" />
            <span className="hx-log-qr">
              <Icon name="qr" />
            </span>
          </span>
          <span className="hx-log-copy">
            <b>{firstSet ? "Log your first set" : "Log a set"}</b>
            <small>Tap or scan the sticker</small>
          </span>
          <span className="hx-log-go" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </button>
      )}

      {newHere && (
        <div className="hx-bodycta hx-tourcta" data-testid="home-tour">
          <span className="hx-bodycta-ic" aria-hidden="true">
            <Icon name="play" />
          </span>
          <span className="hx-bodycta-copy">
            <b>New here? 30-second tour</b>
            <span>How to log, win prizes and keep Racked on your phone.</span>
          </span>
          <Link href="/tour?from=home" className="btn btn-primary btn-sm" data-testid="home-tour-open">
            Watch
          </Link>
          <button
            type="button"
            className="hx-tourcta-x"
            aria-label="Hide the tour card"
            data-testid="home-tour-hide"
            onClick={() => {
              markTourSeen();
              setNewHere(false);
            }}
          >
            <Icon name="x" />
          </button>
        </div>
      )}

      {showBodyCard && body && body !== "off" && body.body_kg == null && askBody && (
        <div className="hx-bodycta" data-testid="home-add-body">
          <span className="hx-bodycta-ic" aria-hidden="true">
            <Icon name="scale" />
          </span>
          <span className="hx-bodycta-copy">
            <b>Get on the strength boards</b>
            <span>Your score = what you lift ÷ your body weight × 100. Men&rsquo;s and Women&rsquo;s boards.</span>
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={openBodySheet} data-testid="home-add-body-btn">
            Add
          </button>
        </div>
      )}

      <div className="hx-compose" data-testid="composer">
        <Avatar name={profile?.display_name} url={profile?.avatar_url} size={36} />
        <button type="button" className="hx-compose-field" onClick={() => openCreate("post")} data-testid="composer-open">
          Share a PR, photo or note…
        </button>
        <button type="button" className="hx-compose-ic" onClick={() => openCreate("photo")} aria-label="Post a photo" data-testid="composer-photo">
          <Icon name="image" />
        </button>
      </div>

      <HomeFeed />
      <TapGuide open={guide} onClose={() => setGuide(false)} />
      {share && <ShareStudio story={share} title="Share your week" onClose={() => setShare(null)} />}
    </>
  );
}

// "Log a set" when you're not at a machine yet: logging only opens at the
// machine, from its sticker (NFC tap or QR scan), so this says how.
function TapGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Log a set" testId="tap-guide">
      <ol className="hx-guide">
        <li>
          <span className="hx-guide-ic" aria-hidden="true">
            <Icon name="nfc" />
          </span>
          <span>
            <b>Tap</b> your phone on the sticker on any machine
          </span>
        </li>
        <li>
          <span className="hx-guide-ic" aria-hidden="true">
            <Icon name="qr" />
          </span>
          <span>
            <b>or scan</b> its QR code with your camera
          </span>
        </li>
        <li>
          <span className="hx-guide-ic" aria-hidden="true">
            <Icon name="dumbbell" />
          </span>
          <span>
            <b>Log</b> the weight and reps. That&rsquo;s it.
          </span>
        </li>
      </ol>
      <p className="field-hint hx-guide-hint">Tap not working? Scan the QR instead.</p>
      <Link href="/machines" className="btn btn-ghost" onClick={onClose} data-testid="guide-machines">
        <Icon name="grid" /> See all {MACHINES.length} machines
      </Link>
    </Sheet>
  );
}

function SignedOutHome() {
  const [signIn, setSignIn] = useState(false);
  return (
    <>
      <section className="hero-machine" style={{ padding: "26px 22px 22px" }}>
        <div className="eyebrow">Racked × Bijlee Run Club</div>
        <div style={{ marginTop: 10 }}>
          <GymMark variant="chip" onDark label="Live at" />
        </div>
        <h1 style={{ fontSize: 30, margin: "10px 0 10px" }}>
          Tap or scan. Log. <em>Win.</em>
        </h1>
        <p style={{ margin: "0 0 22px", fontSize: 15 }}>
          Tap or scan the sticker on any machine, log your set and win weekly prizes.
        </p>
        <button type="button" className="btn-slab" onClick={() => setSignIn(true)} data-testid="hero-signin">
          <span>
            <i className="g-chip" aria-hidden="true">
              <Icon name="google" />
            </i>
            Continue with Google
          </span>
        </button>
        <Link href="/landing" className="text-link-on-dark" style={{ display: "inline-block", marginTop: 18 }}>
          What is Racked? <span aria-hidden="true">→</span>
        </Link>
        <Link href="/machines" className="btn" style={{ marginTop: 10, background: "rgba(255,255,255,.1)", color: "#fff", border: "1px solid rgba(255,255,255,.16)" }}>
          <Icon name="grid" /> Browse the {MACHINES.length} machines
        </Link>
      </section>

      <section className="card">
        <h2 style={{ fontSize: 17, margin: "0 0 14px" }}>How it works</h2>
        <div className="stack">
          <div className="ob-step">
            <div className="n">1</div>
            <div>
              <b>Tap or scan</b>
              <span>Hold your phone to the sticker on any machine, or scan its QR code.</span>
            </div>
          </div>
          <div className="ob-step">
            <div className="n">2</div>
            <div>
              <b>Log your set</b>
              <span>Weight and reps in two taps. We remember what you did last time.</span>
            </div>
          </div>
          <div className="ob-step">
            <div className="n">3</div>
            <div>
              <b>Win</b>
              <span>Top the Men&rsquo;s or Women&rsquo;s board this week and win partner prizes.</span>
            </div>
          </div>
        </div>
      </section>

      <Link href="/leaderboard" className="action-card">
        <div className="glyph yellow">
          <Icon name="trophy" />
        </div>
        <div className="body">
          <div className="title">See who&rsquo;s on top</div>
          <div className="sub">This gym&rsquo;s live leaderboard</div>
        </div>
        <div className="chev">
          <Icon name="chev" />
        </div>
      </Link>
      <Link href="/rewards" className="action-card rw-teaser" data-testid="rw-teaser-out">
        <div className="glyph gold">
          <Icon name="gift" />
        </div>
        <div className="body">
          <div className="title">This week&rsquo;s prize</div>
          <div className="sub">#1 Men and #1 Women win partner prizes every week</div>
        </div>
        <div className="chev">
          <Icon name="chev" />
        </div>
      </Link>
      <SignInSheet open={signIn} onClose={() => setSignIn(false)} next="/home" />
    </>
  );
}
