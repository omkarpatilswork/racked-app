"use client";

// The pictures on the tour's screens. Each one is drawn on a fixed 358 × 372
// stage with the app's own styles (no screenshots to go stale) and scaled to
// fit the phone (see Stage). Screen 1 reuses the landing page's two photos.
// Names on the pictures are examples, never real members.

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import QrCode from "@/components/tv/QrCode";
import type { InstallInfo } from "@/lib/tour";

const W = 358;
const H = 372;

// Scales the 358 × 372 drawing to whatever room the screen has.
export function Stage({ label, children, live = false }: { label: string; children: React.ReactNode; live?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setScale(Math.min(r.width / W, r.height / H));
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  // live: the picture holds a real button (the in-app "Copy link"), so it
  // isn't announced as one image.
  return (
    <div ref={ref} className="tr-art" {...(live ? { "aria-label": label, role: "group" } : { role: "img", "aria-label": label })}>
      <div className="tr-stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }} {...(live ? {} : { "aria-hidden": true })}>
        {children}
      </div>
    </div>
  );
}

function Arrow({ x, y, w, h, rot = 0 }: { x: number; y: number; w: number; h: number; rot?: number }) {
  return (
    <svg className="tr-arrow" style={{ left: x, top: y, width: w, height: h, transform: `rotate(${rot}deg)` }} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M10 90 C 30 60, 50 34, 86 16 M64 12 C 72 14, 80 15, 88 15 C 86 23, 83 30, 81 38" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// 1 · What Racked is: the gym TV, a machine card, the app.
export function ArtWhat() {
  return (
    <Stage label="The leaderboard on the gym TV, the Racked card on a machine, and the app on a phone">
      <div className="tr1">
        <div className="tr-tv">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/hero/tv-board.webp" alt="" width={1280} height={720} />
        </div>
        <div className="tr-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/hero/card.webp" alt="" width={636} height={639} />
        </div>
        <div className="tr-phone">
          <div className="tr-screen">
            <div className="tr-mini-h">Leaderboard</div>
            <div className="tr-mini-row">
              <i className="g">1</i>
              <span>Rahul</span>283
            </div>
            <div className="tr-mini-row me">
              <i>2</i>
              <span>You</span>255
            </div>
            <div className="tr-mini-row">
              <i>3</i>
              <span>Kabir</span>240
            </div>
            <div className="tr-mini-row">
              <i>4</i>
              <span>Dev</span>120
            </div>
          </div>
        </div>
        <div className="tr-mk" style={{ left: 18, top: 330 }}>
          free · no app needed
        </div>
      </div>
    </Stage>
  );
}

// 2 · Log a set: the card, the log screen, three numbered notes.
export function ArtLog({ windowMinutes }: { windowMinutes: number }) {
  return (
    <Stage label={`Tap or scan the card on the machine, pick weight and reps, then tap Log. Logging stays open ${windowMinutes} minutes.`}>
      <div className="tr2">
        <span className="tr-ripple" style={{ left: 44, top: 118, width: 80, height: 80 }} />
        <span className="tr-ripple faint" style={{ left: 24, top: 98, width: 120, height: 120 }} />
        <div className="tr-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/hero/card.webp" alt="" width={636} height={639} />
        </div>
        <div className="tr-phone">
          <div className="tr-screen">
            <span className="tr-mno">MACHINE 08</span>
            <h4>Leg Press</h4>
            <div className="tr-box">
              <em>−</em>
              <div>
                <b>120</b>
                <small>KG</small>
              </div>
              <em>+</em>
            </div>
            <div className="tr-box">
              <em>−</em>
              <div>
                <b>10</b>
                <small>REPS</small>
              </div>
              <em>+</em>
            </div>
            <div className="tr-go">
              <Icon name="check" /> Log set · 120 kg × 10
            </div>
          </div>
        </div>
        <div className="tr-mk num" style={{ left: 22, top: 30 }}>
          <b>1</b>tap or scan
        </div>
        <div className="tr-mk num" style={{ left: 14, top: 236 }}>
          <b>2</b>
          <span>
            weight
            <br />+ reps
          </span>
        </div>
        <div className="tr-mk num" style={{ left: 22, top: 318 }}>
          <b>3</b>log it
        </div>
        <Arrow x={104} y={296} w={56} h={34} rot={28} />
      </div>
    </Stage>
  );
}

export type TourPrize = { title: string | null; imageUrl: string | null; strength: boolean; endsIn: string | null; period: "week" | "month" };

// 3 · Climb the board: a Ranks list, this week's prize, the Ranks and Rewards tabs.
export function ArtClimb({ prize }: { prize: TourPrize }) {
  const word = prize.period === "month" ? "month" : "week";
  const who = prize.strength ? "#1 Men & #1 Women" : "#1 wins";
  return (
    <Stage
      label={`A leaderboard with you at number 2. ${prize.title ? `This ${word}'s prize: ${prize.title}.` : `A prize every ${word}.`} The Ranks and Rewards tabs are at the bottom.`}
    >
      <div className="tr3">
        <div className="tr-rk">
          <div className="tr-rk-h">
            <span>THIS {word.toUpperCase()}{prize.strength ? " · MEN" : ""}</span>
            <span>SCORE</span>
          </div>
          <div className="tr-row">
            <span className="tr-n g1">1</span>
            <span className="tr-av">R</span>
            <span className="tr-nm">Rahul</span>
            <b>283</b>
          </div>
          <div className="tr-row me">
            <span className="tr-n g2">2</span>
            <span className="tr-av">Y</span>
            <span className="tr-nm">You</span>
            <b>255</b>
          </div>
          <div className="tr-row">
            <span className="tr-n g3">3</span>
            <span className="tr-av">K</span>
            <span className="tr-nm">Kabir</span>
            <b>240</b>
          </div>
        </div>
        <div className="tr-prize" data-testid="tour-prize">
          <span className="tr-prize-g">
            {prize.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={prize.imageUrl} alt="" />
            ) : (
              <Icon name="gift" />
            )}
          </span>
          <span className="tr-prize-t">
            <small>{prize.title ? `THIS ${word.toUpperCase()}’S PRIZE` : `A PRIZE EVERY ${word.toUpperCase()}`}</small>
            <b>{prize.title || `Win this ${word}’s prize`}</b>
            <span>
              {who}
              {prize.endsIn ? ` · ends in ${prize.endsIn}` : ""}
            </span>
          </span>
        </div>
        <div className="tr-nav">
          <div>
            <Icon name="home" />
            Home
          </div>
          <div className="lit">
            <Icon name="trophy" />
            Ranks
          </div>
          <span className="tr-plus">
            <Icon name="plus" />
          </span>
          <div className="lit">
            <Icon name="gift" />
            Rewards
          </div>
          <div>
            <Icon name="user" />
            You
          </div>
        </div>
        <span className="tr-ring" style={{ left: 80, bottom: 8, width: 66, height: 62 }} />
        <span className="tr-ring" style={{ right: 80, bottom: 8, width: 72, height: 62 }} />
        <div className="tr-mk" style={{ left: 118, top: 262, transform: "rotate(-3deg)" }}>
          find them here
        </div>
      </div>
    </Stage>
  );
}

// 4 · Share it with the gym: a post with kudos, and the + menu.
export function ArtShare() {
  return (
    <Stage label="A personal best on the gym feed with kudos, and the plus menu: Post, Transformation, Pump check">
      <div className="tr4">
        <div className="tr-post">
          <div className="tr-who">
            <span className="tr-av">R</span>
            <div>
              <b>Rahul</b>
              <small>New PB · 2m ago</small>
            </div>
          </div>
          <div className="tr-plate">
            <div>
              <small>08 · LEG PRESS</small>
              <b>140 kg × 10</b>
            </div>
            <em>PB</em>
          </div>
          <div className="tr-acts">
            <span className="k">
              <Icon name="flame" />
              12 kudos
            </span>
            <span>
              <Icon name="msg" />3
            </span>
          </div>
        </div>
        <div className="tr-sheet">
          <div className="tr-opt">
            <i>
              <Icon name="pen" />
            </i>
            <div>
              <b>Post</b>
              <small>Words, photos or both</small>
            </div>
          </div>
          <div className="tr-opt">
            <i>
              <Icon name="compare" />
            </i>
            <div>
              <b>Transformation</b>
              <small>Then vs now</small>
            </div>
          </div>
          <div className="tr-opt">
            <i>
              <Icon name="camera" />
            </i>
            <div>
              <b>Pump check</b>
              <small>Today’s pre &amp; post photos</small>
            </div>
          </div>
        </div>
        <div className="tr-mk" style={{ left: 148, top: 132, fontSize: 17, transform: "rotate(-4deg)" }}>
          PBs post themselves
        </div>
      </div>
    </Stage>
  );
}

function HomeScreen() {
  const apps = ["Photos", "Maps", "Music", "Notes", "Racked", "Mail", "Clock", "Files", "Wallet", "Health", "Books", "News"];
  return (
    <>
      <div className="tr-home">
        <div className="tr-screen">
          {apps.map((a) => (
            <span key={a} className={`tr-app${a === "Racked" ? " r" : ""}`}>
              <i />
              {a}
            </span>
          ))}
        </div>
        <div className="tr-dock">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="tr-mk" style={{ left: 14, top: 150, transform: "rotate(-6deg)" }}>
        one tap
        <br />
        to Racked
      </div>
      <Arrow x={70} y={118} w={74} h={34} rot={-8} />
    </>
  );
}

function ShareSheet({ first, firstIcon, host }: { first: string; firstIcon: string; host: string }) {
  return (
    <>
      <div className="tr-bar">
        <Icon name="back" />
        <span className="tr-url">{host}</span>
        <span className="tr-bar-hit">
          <Icon name={firstIcon} />
        </span>
      </div>
      <span className="tr-ring" style={{ right: 20, top: 18, width: 62, height: 62 }} />
      <div className="tr-step" style={{ right: 18, top: 94 }}>
        <b>1</b>
        {first}
      </div>
      <div className="tr-shsheet">
        <div className="tr-shrow">
          Copy <Icon name="copy" />
        </div>
        <div className="tr-shrow">
          Add to Reading List <Icon name="book" />
        </div>
        <div className="tr-shrow hit">
          Add to Home Screen <Icon name="addsq" />
        </div>
        <div className="tr-shrow">
          Add Bookmark <Icon name="bookmark" />
        </div>
      </div>
      <span className="tr-ring wide" style={{ left: 6, top: 224, width: 346, height: 62 }} />
      <div className="tr-step" style={{ left: 18, top: 328 }}>
        <b>2</b>Tap Add to Home Screen
      </div>
    </>
  );
}

// 5 · Put Racked on your home screen: fits the phone and browser.
export function ArtInstall({ info, onCopy, copied, origin }: { info: InstallInfo; onCopy: () => void; copied: boolean; origin: string }) {
  const k = info.kind;
  const host = origin.replace(/^https?:\/\//, "");
  if (k === "inapp") {
    // real-size text and a real button, not a scaled picture: on a small
    // phone this card is the whole point of the screen
    const app = info.app || "this app";
    return (
      <div className="tr-inapp" role="group" aria-label={`You opened Racked inside ${app}`}>
        <p className="tr-eyebrow">You’re inside {app}</p>
        <p className="tr-p sm">
          {app === "this app" ? "This browser" : `${app}’s browser`} can’t add icons. Open Racked in <b>Safari</b> or <b>Chrome</b> first.
        </p>
        <div className="tr-url-box">{host}</div>
        <button type="button" className="btn btn-ghost tr-copybtn" onClick={onCopy} data-testid="tour-copy">
          <Icon name={copied ? "check" : "copy"} /> {copied ? "Link copied" : "Copy link"}
        </button>
        <p className="tr-p xs">
          Or tap <b>⋯</b> at the top and choose <b>Open in browser</b>.
        </p>
      </div>
    );
  }
  if (k === "desktop") {
    return (
      <Stage label="A QR code that opens Racked on your phone" live>
        <div className="tr5">
          <div className="tr-desk">
            <QrCode value={`${origin}/`} className="tr-qr" label={`QR code to ${host}`} />
            <p className="tr-p sm">
              Point your phone’s camera here to open <b>{host}</b>
            </p>
          </div>
        </div>
      </Stage>
    );
  }
  if (k === "ios-safari" || k === "ios-chrome" || k === "ios-other") {
    const dots = k === "ios-safari" && info.dotsFirst;
    return (
      <Stage label={dots ? "In Safari, tap the three dots, then Share, then Add to Home Screen" : "Tap Share, then Add to Home Screen"}>
        <div className="tr5">
          <ShareSheet first={dots ? "Tap ⋯ then Share" : "Tap Share"} firstIcon={dots ? "more" : "share"} host={host} />
        </div>
      </Stage>
    );
  }
  return (
    <Stage label="The Racked icon on a phone's home screen">
      <div className="tr5">
        <HomeScreen />
      </div>
    </Stage>
  );
}
