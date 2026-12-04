"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Icon from "@/components/Icon";
import { Dots, PreviewNote, TopBar, sharePage, useStripIndex } from "@/components/gym/GymBits";
import { createClient } from "@/lib/supabase/client";
import { needsMigration } from "@/components/admin/shared";
import {
  deskLink,
  fetchCoach,
  firstName,
  initials,
  liftPlace,
  machineLabel,
  rateParts,
  roleLabel,
  rupees,
  trackGym,
  updatedLine,
  type CoachProfile,
} from "@/lib/gymPage";

// racked.site/gym/coach/<slug>: one coach (0020). Public, so they can share
// it. "Book" opens WhatsApp to the gym's front desk with their name in it.
export default function CoachRoute() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "").toLowerCase();
  const supabase = useMemo(() => createClient(), []);
  const [d, setD] = useState<CoachProfile | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "missing">("loading");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setState("loading");
    fetchCoach(supabase, slug)
      .then((r) => {
        if (!alive) return;
        setD(r);
        setState("ready");
        if (r.on && r.coach && !r.preview) trackGym(supabase, "view", slug);
      })
      .catch((e) => alive && setState(needsMigration(e) ? "missing" : "error"));
    return () => {
      alive = false;
    };
  }, [supabase, slug, reload]);

  if (state === "loading") {
    return (
      <>
        <TopBar title="Coach" back="/gym" />
        <div className="page cp" aria-busy="true">
          <div className="skeleton" style={{ height: 330, borderRadius: 26 }} />
          <div className="skeleton sk-line" style={{ width: "60%" }} />
          <div className="skeleton" style={{ height: 90, borderRadius: 22 }} />
        </div>
      </>
    );
  }
  const c = d?.coach;
  if (state !== "ready" || !d || !c) {
    return (
      <>
        <TopBar title="Coach" back="/gym" />
        <div className="page">
          <div className="card gy-off" data-testid="cp-off">
            <b>{state === "error" ? "Couldn't load this coach" : "This coach isn't on the page"}</b>
            <p className="faint" style={{ margin: "0 0 14px", fontSize: 13.5 }}>
              {state === "error" ? "Check your connection and try again." : "The link may be old. See everyone on the gym page."}
            </p>
            {state === "error" ? (
              <button type="button" className="btn btn-ghost btn-sm" style={{ margin: "0 auto" }} onClick={() => setReload((r) => r + 1)}>
                <Icon name="refresh" /> Try again
              </button>
            ) : (
              <Link href="/gym" className="btn btn-ghost btn-sm" style={{ margin: "0 auto" }}>
                See the gym
              </Link>
            )}
          </div>
        </div>
      </>
    );
  }

  const gymName = d.gym?.name || "the gym";
  const first = firstName(c.name);
  const url = typeof window !== "undefined" ? `${window.location.origin}/gym/coach/${c.slug}` : `/gym/coach/${c.slug}`;
  const free = !!d.gym?.free_trial;
  const wa = deskLink(d.gym?.desk, `Hi ${gymName}, I saw Coach ${c.name} on Racked and I'd like to book a ${free ? "free " : ""}trial session with ${first}.`);
  const lifts = d.lifts || [];
  const top = lifts[0];
  const topPlace = top ? liftPlace(top) : null;
  const board = c.division === "men" ? "Men's board" : c.division === "women" ? "Women's board" : "";
  const share = () => sharePage(url, `${c.name}, ${roleLabel(c.role).toLowerCase()} at ${gymName}`).then((done) => done && trackGym(supabase, "share", c.slug));

  return (
    <>
      <TopBar title="Coach" back="/gym" onShare={share} />
      <div className="page cp" data-testid="coach-page">
        {d.preview && <PreviewNote what="this coach" />}

        <Hero name={c.name} photos={c.photos} sub={`${roleLabel(c.role)} at ${gymName}${c.years ? ` · ${c.years} ${c.years === 1 ? "year" : "years"}` : ""}`} />

        {c.specialties.length > 0 && (
          <div className="cp-chips">
            {c.specialties.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        )}

        {(c.years || c.cert || (top && topPlace && topPlace.text)) && (
          <div className="gy-facts">
            {c.years ? (
              <div className="gy-fact">
                <b>{c.years} yrs</b>
                <span>coaching</span>
              </div>
            ) : null}
            {c.cert && (
              <div className="gy-fact">
                <b>{c.cert}</b>
                <span>certified</span>
              </div>
            )}
            {top && top.week_rank === 1 ? (
              <div className="gy-fact">
                <b>#1</b>
                <span>on {machineLabel(top.machine_id, top.mode).name} this week</span>
              </div>
            ) : top && top.all_rank ? (
              <div className="gy-fact">
                <b>#{top.all_rank}</b>
                <span>on {machineLabel(top.machine_id, top.mode).name}</span>
              </div>
            ) : null}
          </div>
        )}

        {c.bio && (
          <div className="card cp-quote">
            <p>{c.bio}</p>
            <small>In my words</small>
          </div>
        )}

        {lifts.length > 0 && (
          <section className="card" data-testid="cp-lifts">
            <div className="gy-h">
              <h2 style={{ fontSize: 18 }}>On the boards</h2>
              <small>{board}</small>
            </div>
            {lifts.map((l) => {
              const m = machineLabel(l.machine_id, l.mode);
              const pl = liftPlace(l);
              return (
                <Link key={`${l.machine_id}-${l.mode}`} href={`/machine/${l.machine_id}`} className="cp-lift">
                  <span className="mno" aria-hidden="true">
                    {m.number || "•"}
                  </span>
                  <span>
                    <b>{m.name}</b>
                    <span>
                      Score {Math.round(Number(l.ratio) * 100)} · {l.reps} {l.reps === 1 ? "rep" : "reps"}
                    </span>
                  </span>
                  {pl.text && <span className={`pl${pl.gold ? " gold" : ""}`}>{pl.text}</span>}
                </Link>
              );
            })}
          </section>
        )}

        {(c.rates.length > 0 || c.timings) && (
          <section className="card" data-testid="cp-rates">
            <div className="gy-h">
              <h2 style={{ fontSize: 18 }}>Personal training</h2>
            </div>
            {c.rates.map((r) => {
              const [main, small] = rateParts(r.label);
              return (
                <div key={r.label} className="cp-rate">
                  <span>
                    {main}
                    {small && <small>{small}</small>}
                  </span>
                  <b>{rupees(r.price)}</b>
                </div>
              );
            })}
            {c.timings && (
              <div className="gy-row" style={{ marginTop: c.rates.length ? 10 : 0 }}>
                <Icon name="clock" />
                <span>
                  On the floor <b>{c.timings}</b>
                </span>
              </div>
            )}
            {c.rates.length > 0 && <p className="gy-note" style={{ marginTop: 10 }}>{updatedLine(gymName, d.gym?.prices_updated_at)}</p>}
          </section>
        )}

        {c.instagram && (
          <a className="gy-row" href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noopener noreferrer" style={{ alignItems: "center", textDecoration: "none" }}>
            <Icon name="instagram" />
            <b>@{c.instagram}</b>
          </a>
        )}

        <div className={`cp-cta${wa ? "" : " solo"}`}>
          {wa ? (
            <a className="btn btn-yellow" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => trackGym(supabase, "trial", c.slug)} data-testid="cp-book">
              <Icon name="wa" />
              Book a {free ? "free " : ""}trial session
            </a>
          ) : null}
          <button type="button" className={wa ? "iconbtn" : "btn btn-ghost"} onClick={share} aria-label={`Share ${first}'s profile`}>
            <Icon name="share" />
            {wa ? null : `Share ${first}'s profile`}
          </button>
        </div>
        {wa && <p className="gy-foot">Opens WhatsApp to the {gymName} front desk with {first}&apos;s name filled in</p>}
        <Link href="/gym" className="gy-foot" style={{ textDecoration: "none" }}>
          See {gymName} and all the coaches →
        </Link>
      </div>
    </>
  );
}

function Hero({ name, photos, sub }: { name: string; photos: string[]; sub: string }) {
  const { ref, i } = useStripIndex(photos.length);
  return (
    <div className="cp-hero" data-testid="cp-hero">
      {photos.length ? (
        <div className="cp-strip" ref={ref} aria-label={`Photos of ${name}`}>
          {photos.map((p, n) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={p} alt={`${name}, photo ${n + 1} of ${photos.length}`} loading={n ? "lazy" : "eager"} />
          ))}
        </div>
      ) : (
        <span className="ini" aria-hidden="true">
          {initials(name)}
        </span>
      )}
      <Dots count={photos.length} i={i} />
      <div className="cp-over">
        <span className="cb-tag">
          <Icon name="bolt" />
          COACH
        </span>
        <h1>{name}</h1>
        <p>{sub}</p>
      </div>
    </div>
  );
}
