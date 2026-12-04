"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import CoachTag from "@/components/CoachTag";
import { Dots, PreviewNote, TopBar, sharePage, useStripIndex } from "@/components/gym/GymBits";
import { useAuth } from "@/lib/auth-context";
import { createClient } from "@/lib/supabase/client";
import { MACHINES } from "@/lib/machines";
import { needsMigration } from "@/components/admin/shared";
import {
  amenityIcon,
  deskLink,
  fetchGymPage,
  fmtTime,
  initials,
  mapLink,
  openState,
  roleLabel,
  rupees,
  trackGym,
  updatedLine,
  type GymPage,
} from "@/lib/gymPage";

// racked.site/gym: the gym's own page (0020). Opened from "at Club 360" on
// Home. Public, so coaches and the gym can share the link.
export default function GymRoute() {
  const supabase = useMemo(() => createClient(), []);
  const { session, signInWithGoogle } = useAuth();
  const [g, setG] = useState<GymPage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "missing">("loading");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setState("loading");
    fetchGymPage(supabase)
      .then((d) => {
        if (!alive) return;
        setG(d);
        setState("ready");
        if (d.on) trackGym(supabase, "view");
      })
      .catch((e) => alive && setState(needsMigration(e) ? "missing" : "error"));
    return () => {
      alive = false;
    };
  }, [supabase, reload]);

  const name = g?.name || "The gym";
  const back = session ? "/home" : "/";

  if (state === "loading") {
    return (
      <>
        <TopBar title="" back={back} />
        <div className="page gy" aria-busy="true">
          <div className="skeleton" style={{ height: 236, borderRadius: 24 }} />
          <div className="gy-facts">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton" style={{ height: 58, borderRadius: 16 }} />
            ))}
          </div>
          <div className="skeleton sk-line" style={{ width: "70%" }} />
        </div>
      </>
    );
  }
  if (state === "error" || state === "missing" || !g || (!g.on && !g.preview)) {
    return (
      <>
        <TopBar title={g?.name || ""} back={back} />
        <div className="page">
          <div className="card gy-off" data-testid="gy-off">
            <b>{state === "error" ? "Couldn't load the gym page" : "The gym page is on its way"}</b>
            <p className="faint" style={{ margin: "0 0 14px", fontSize: 13.5 }}>
              {state === "error" ? "Check your connection and try again." : "It isn't live yet. Check back soon."}
            </p>
            {state === "error" ? (
              <button type="button" className="btn btn-ghost btn-sm" style={{ margin: "0 auto" }} onClick={() => setReload((r) => r + 1)}>
                <Icon name="refresh" /> Try again
              </button>
            ) : (
              <Link href={back} className="btn btn-ghost btn-sm" style={{ margin: "0 auto" }}>
                Back
              </Link>
            )}
          </div>
        </div>
      </>
    );
  }

  const url = typeof window !== "undefined" ? `${window.location.origin}/gym` : "/gym";
  const open = openState(g.hours);
  const photos = g.photos || [];
  const plans = g.plans || [];
  const coaches = g.coaches || [];
  const amenities = g.amenities || [];
  const wa = deskLink(g.desk, `Hi ${name}, I saw your page on Racked and I'd like to know about membership.`);
  const map = mapLink(g);
  const share = () => sharePage(url, `${name} on Racked`).then((done) => done && trackGym(supabase, "share"));

  return (
    <>
      <TopBar title={name} back={back} onShare={share} />
      <div className="page gy" data-testid="gym-page">
        {g.preview && <PreviewNote what="this page" />}

        <Hero g={g} photos={photos} />

        <div className="gy-facts" data-testid="gy-facts">
          {open && (
            <div className="gy-fact">
              <b>
                <i className={`live${open.open ? "" : " off"}`} />
                {open.open ? "Open" : "Closed"}
              </b>
              <span>{open.line}</span>
            </div>
          )}
          <div className="gy-fact">
            <b>{MACHINES.length}</b>
            <span>machines on Racked</span>
          </div>
          {typeof g.today === "number" && (
            <div className="gy-fact">
              <b>{g.today}</b>
              <span>lifted here today</span>
            </div>
          )}
        </div>

        {g.about && (
          <section>
            <div className="gy-h">
              <h2>About</h2>
            </div>
            <p className="gy-about">{g.about}</p>
          </section>
        )}

        {amenities.length > 0 && (
          <section data-testid="gy-amenities">
            <div className="gy-h">
              <h2>Amenities</h2>
            </div>
            <div className="gy-am">
              {amenities.map((a) => (
                <div key={a}>
                  <Icon name={amenityIcon(a)} />
                  {a}
                </div>
              ))}
            </div>
          </section>
        )}

        {plans.length > 0 && (
          <section data-testid="gy-plans">
            <div className="gy-h">
              <h2>Plans</h2>
              {g.price_note && <small>{g.price_note}</small>}
            </div>
            <div className="gy-plans">
              {plans.map((p) => (
                <div key={p.id} className={`gy-plan${p.best ? " best" : ""}`} data-testid="gy-plan">
                  {p.best && <span className="flag">BEST VALUE</span>}
                  <h3>{p.name}</h3>
                  {p.length && <span className="len">{p.length}</span>}
                  <div className="price">
                    {p.mrp != null && p.mrp > p.price && <s aria-label={`was ${rupees(p.mrp)}`}>{rupees(p.mrp)}</s>}
                    {rupees(p.price)}
                  </div>
                  {p.includes.length > 0 && (
                    <ul>
                      {p.includes.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            <p className="gy-note">{updatedLine(name, g.prices_updated_at)}</p>
          </section>
        )}

        {coaches.length > 0 && (
          <section data-testid="gy-coaches">
            <div className="gy-h">
              <h2>Our coaches</h2>
              <small>Tap for rates</small>
            </div>
            <div className="gy-coaches">
              {coaches.map((c) => (
                <Link key={c.slug} href={`/gym/coach/${c.slug}`} className="gy-coach" data-testid="gy-coach">
                  <div className="ph">
                    {c.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.photo} alt="" loading="lazy" />
                    ) : (
                      <span className="ini" aria-hidden="true">
                        {initials(c.name)}
                      </span>
                    )}
                    <CoachTag slug={c.slug} link={false} />
                  </div>
                  <div className="body">
                    <h3>{c.name}</h3>
                    <div className="role">
                      {roleLabel(c.role)}
                      {c.years ? ` · ${c.years} ${c.years === 1 ? "year" : "years"}` : ""}
                    </div>
                    {c.specialties.length > 0 && <div className="sp">{c.specialties.slice(0, 2).join(" · ")}</div>}
                    {c.from_price != null && (
                      <div className="from">
                        PT from <b>{rupees(c.from_price)}</b>
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="card gy-find" data-testid="gy-find">
          <div className="gy-h" style={{ margin: 0 }}>
            <h2>Find us</h2>
          </div>
          <div className="gy-row">
            <Icon name="pin" />
            <span>
              <b>{name}</b>
              {g.address ? `, ${g.address}` : g.location ? `, ${g.location}` : ""}
            </span>
          </div>
          {(g.hours?.week || g.hours?.sun) && (
            <div className="gy-row">
              <Icon name="clock" />
              <span>
                {g.hours?.week && (
                  <>
                    Mon–Sat{" "}
                    <b>
                      {fmtTime(g.hours.week[0])} – {fmtTime(g.hours.week[1])}
                    </b>
                    <br />
                  </>
                )}
                Sunday{" "}
                {g.hours?.sun ? (
                  <b>
                    {fmtTime(g.hours.sun[0])} – {fmtTime(g.hours.sun[1])}
                  </b>
                ) : (
                  <b>closed</b>
                )}
              </span>
            </div>
          )}
          {g.instagram && (
            <div className="gy-row">
              <Icon name="instagram" />
              <a href={g.instagram} target="_blank" rel="noopener noreferrer">
                Instagram
              </a>
            </div>
          )}
          {(map || wa) && (
            <div className={`gy-btns${map && wa ? "" : " one"}`}>
              {map && (
                <a className="btn btn-ghost" href={map} target="_blank" rel="noopener noreferrer" onClick={() => trackGym(supabase, "map")} data-testid="gy-map">
                  <Icon name="pin" />
                  Directions
                </a>
              )}
              {wa && (
                <a className="btn btn-yellow" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => trackGym(supabase, "desk")} data-testid="gy-desk">
                  <Icon name="wa" />
                  WhatsApp the desk
                </a>
              )}
            </div>
          )}
        </section>

        {!session && (
          <section className="card gy-join" data-testid="gy-join">
            <b>Train here? Get on the board.</b>
            <p>Tap the card on any machine, log your set and see your name on the gym TV. Free, no app to download.</p>
            <button type="button" className="btn btn-yellow" onClick={() => signInWithGoogle("/home")}>
              Join with Google
            </button>
          </section>
        )}

        <p className="gy-foot">
          {name} on Racked · {url.replace(/^https?:\/\/(www\.)?/, "")}
        </p>
      </div>
    </>
  );
}

function Hero({ g, photos }: { g: GymPage; photos: string[] }) {
  const { ref, i } = useStripIndex(photos.length);
  const over = (
    <div className="gy-hero-over">
      <div>
        {g.logo_dark && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={g.logo_dark} alt="" className="gym-logo-img" />
        )}
        <h1>{g.name}</h1>
        {(g.location || g.address) && <p>{g.location || g.address}</p>}
      </div>
      <Dots count={photos.length} i={i} />
    </div>
  );
  if (!photos.length) {
    return (
      <div className="gy-hero" data-testid="gy-hero">
        {over}
      </div>
    );
  }
  return (
    <div className="gy-hero-wrap" data-testid="gy-hero">
      <div className="gy-strip" ref={ref} aria-label={`Photos of ${g.name}`}>
        {photos.map((p, n) => (
          <div key={p} className="gy-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt={`${g.name}, photo ${n + 1} of ${photos.length}`} loading={n < 2 ? "eager" : "lazy"} />
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0, width: photos.length > 1 ? "86%" : "100%", height: 236, pointerEvents: "none" }}>{over}</div>
    </div>
  );
}
