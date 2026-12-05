<div align="center">

<img src="docs/assets/hero.svg" alt="Racked by Bijlee: tap a machine, log your set, climb the live leaderboard" width="100%"/>

<br/>

[![Live app](https://img.shields.io/badge/live%20app-www.racked.site-EF4444?style=for-the-badge)](https://www.racked.site)
[![Bijlee](https://img.shields.io/badge/runs%20at-Bijlee-111111?style=for-the-badge)](https://bijlee.run)

![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%C2%B7%20Realtime-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![NFC](https://img.shields.io/badge/NFC-10%20tagged%20machines-374151?style=flat-square)

**[Why](#01--why-it-exists)** ·
**[The product](#02--the-product)** ·
**[How it works](#03--how-it-works)** ·
**[Built in public](#04--built-in-public)** ·
**[Where it stands](#05--where-it-stands)** ·
**[Run it](#07--run-it-yourself)**

</div>

---

## 01 · Why it exists

Gym progress lives in people's heads, or in a notes app nobody opens twice. **Racked** puts a small NFC sticker on each machine. Tap it and you see your history and best lift on that machine, log the set in seconds, and see where you rank against everyone else in the gym.

It's also an experiment for **[EZZ BILL](https://github.com/omkarpatilswork/ezz-bill)**. EZZ BILL's restaurant flow depends on people being willing to tap an NFC tag to get something. Racked tests that habit cheaply, with real people, before EZZ BILL bets on it. It runs at **[Bijlee](https://bijlee.run)**, a Pune community for runners, founders and builders.

## 02 · The product

<table>
<tr>
<td width="33%"><img src="docs/screenshots/machines.webp" alt="Machines list with the ten tagged machines"/><br/><sub><b>Machines.</b> All ten tagged machines, each with its muscle groups.</sub></td>
<td width="33%"><img src="docs/screenshots/ranks.webp" alt="Leaderboard for today, the week, the month or all time"/><br/><sub><b>Leaderboard.</b> Overall or per machine, for today, the week, the month or all time.</sub></td>
<td width="33%"><img src="docs/screenshots/tapin.webp" alt="Tap in to unlock a machine"/><br/><sub><b>Tap in.</b> A machine unlocks when you tap its sticker.</sub></td>
</tr>
</table>

| | |
|---|---|
| **Landing page** | `/` explains Racked to new visitors: a scroll-driven walkthrough of tap → log → PB → leaderboard on a phone, the live gym TV, and one big "Start lifting" button. Members go straight to the app at `/home` |
| **Tap to log** | Each machine's NFC tag (or QR code) opens that machine: your history, your best lift and a quick set logger |
| **Live leaderboards** | One simple Ranks page: This week or All time, Men / Women / Everyone, all machines or one, ranked by **Score** (kg lifted ÷ body weight × 100, so it's fair for your size), **Kg moved** or **Heaviest lift**. Updates the moment anyone logs a set |
| **Streaks and progress** | Attendance streaks and a calendar of the days you trained. XP and levels still count in the background but are switched off for launch (`lib/featureFlags.ts`) |
| **Rewards** | Two tabs, Win and Partners. Win: this week's prizes (#1 and #2 from partner brands, coupons for #3–10), your place in the race (full board on Ranks), one weekly special challenge with its own leaderboard, last week's winners. Partners: a showcase with click tracking for sponsor reports; tap a brand on a prize to open it. Weekly missions, streaks and badges live on Ranks. The XP shop is built but switched off until it opens |
| **Home** | Kept simple: your streak and sets this week, one big **Log a set** button (tap or scan the sticker; "Log next set" right after you do), a "Share a PR, photo or note" bar, and the gym's own feed: PRs, workouts, pump checks, members' posts, photos and transformations, gym notices, partner offers and last week's winners. Kudos (double-tap), comments, reporting and staff review. A **+** in the bottom bar posts text, photos, a transformation or a pump check, and lists all 10 machines. Archived extras (feed tabs, prize and challenge cards, level) are one switch away in `lib/features.ts` |
| **Progress photos** | Optional before-and-after photos, with kudos and reporting for moderation |
| **Gym TV mode** | `/tv` turns the gym's TV into a live screen that teaches and recruits: a scan-to-join QR, how it works in three steps, each machine's top 3 ("beat this?"), today's kg moved, this week's prize, live challenges, partner ads with a QR to their shop, and last week's winners. Staff choose how often and how long each slide shows. First names only |
| **Machine cards** | Every machine has a 2.9 in card with a QR code and an NFC tag behind it. Both open a short link, `racked.site/t/<code>`; the codes live only in the database, every scan is counted, and a scan unlocks logging on that machine for a short window |
| **Join page** | `/join` is where the TV's QR lands: today's live numbers, a lift to beat, one-tap Google sign-in |
| **House lifts** | Staff can put a real lift on a machine's board for someone not on the app yet; short boards also fill up with the machine's best-ever lifts, clearly marked. Never fake names |
| **Machine guides** | A form guide with animation for each machine, and a way to report problems with the machine |
| **Share to Stories** | Instagram Story / WhatsApp Status images for a PB, a session, a rank, a streak, a badge, a win or your week. Every machine has its own design, and you can put the stats over your own gym photo |
| **Go-live basics** | One-time agreement to the Terms, Privacy policy and Prize rules with an 18+ check, a "Show me on the gym TV" switch, and a download of your own data |
| **Admin tools** | A staff dashboard for machines, tap analytics, fair-play review and reports (posts, comments and photos members flagged), plus R&R Controls: a CMS for prizes (with photos), weekly challenges, partner brands, gym notices and offers on the feed, the XP shop, the TV and the gym's branding |

## 03 · How it works

<div align="center">
<img src="docs/assets/loop.svg" alt="Tap the NFC tag, see your history, log the set, the log_set function updates best lift and XP atomically, and the leaderboard, gym TV and feed update in realtime" width="100%"/>
</div>

**Design decisions**

- **Server-side truth.** Best lifts, XP and levels are written by one atomic Postgres function, `log_set`. Two phones can't race each other, and no client can fake a best lift by writing to the database directly.
- **Realtime, not refresh.** The leaderboard subscribes to Postgres changes, so everyone watching sees a new set within a second or two.
- **Privacy by default.** Row-level security is on every table. The TV shows first names and anonymous counts only, and Instagram handles are visible only to signed-in members.
- **Real accounts.** Google sign-in through Supabase Auth. Admin rights come from a flag on the account, not a shared passcode.

<details>
<summary><b>Stack</b></summary>
<br/>

| Layer | What's used |
|---|---|
| **Web** | Next.js 14 (App Router), TypeScript, Tailwind CSS |
| **Data** | Supabase Postgres with row-level security, Realtime and Storage (photos) |
| **Auth** | Supabase Auth with Google sign-in |
| **Hardware** | An NFC sticker on each machine, with a QR code fallback |
| **Hosting** | Vercel |

</details>

## 04 · Built in public

Racked began as a Claude Artifact prototype, became a deployable app in **September–October 2026**, was redesigned in **November**, and went live for members in **December 2026**. Every feature shipped as a numbered database migration:

| Migrations | What shipped |
|---|---|
| `0001`–`0008` | Core schema, leaderboards, admin tools, NFC vs QR tap tracking, gym TV, home feed and kudos, progress photos, Instagram handles |
| `0009`–`0010` | Onboarding, account settings and deletion, tighter photo privacy; the staff console's fair-play tools and machine weight limits |
| `0011`–`0012` | Rewards (weekly prizes, partner brands) and R&R Controls, a staff CMS for prizes, challenges, notices and the TV |
| `0013`–`0014` | Gym TV, take 2, with house lifts; Home becomes the gym's social feed with posts, comments, notices and offers |
| `0015`–`0016` | Strength for your size: score = kg ÷ body weight × 100, Men's and Women's boards, and the simpler Ranks page |
| `0017`–`0019` | Safer admin writes, machine cards with private codes and scan counts, and the go-live agreement |
| `0020` | The gym's own page (photos, plans and prices, amenities) and coach profiles, with a gold COACH badge on every board |

The notes written for each update are kept in [`docs/updates/`](docs/updates).

## 05 · Where it stands

|  |  |
|---|---|
| **Status** | Live at [www.racked.site](https://www.racked.site) since December 2026, at Club 360, Pune, for the Bijlee community. Old racked-app-liard.vercel.app links redirect there. |
| **Coverage** | 10 machines, defined in [`lib/machines.ts`](lib/machines.ts) |
| **Database** | 19 migrations in [`supabase/migrations/`](supabase/migrations), replayed on an in-memory Postgres by the tests in [`tests/sql/`](tests/sql) |
| **Fair play** | Impossible weights are refused by the database; suspicious jumps go to a staff review queue. Staff can remove any set or reset a member or machine; members get a note explaining why. |
| **Tests** | Database tests (in-memory Postgres) and browser tests with a mocked backend in [`tests/`](tests) — see [tests/README.md](tests/README.md). |
| **App** | Installable (Add to Home Screen), dark-first with a light mode, works with a slow or dropped connection. |
| **Demo data** | `npm run seed` fills the leaderboards with demo members so a fresh install doesn't look empty. |

## 06 · What it does not do

- **It doesn't count reps for you.** Sets are logged by hand after the tap.
- **One gym.** Machines and leaderboards are set up for a single location.
- **NFC needs a phone that reads it.** Most Android phones and iPhones do; the QR code covers the rest.
- **The leaderboard trusts what people log.** `log_set` stops clients writing results directly, but it can't check that the weight on the stack matches what was entered.

## 07 · Run it yourself

The full setup takes about 20 minutes (Supabase project, Google sign-in, Vercel deploy and NFC stickers) and is written up in **[docs/SETUP.md](docs/SETUP.md)**.

```bash
git clone https://github.com/omkarpatilswork/racked-app.git
cd racked-app
npm install
cp .env.example .env.local   # add your Supabase URL and anon key
npm run dev                  # http://localhost:3000
```

```bash
npm run seed                 # optional: demo members and sets
npm run build
```

## Repository map

```
racked-app/
├── app/
│   ├── page.tsx             the public landing page (members are sent to /home)
│   ├── home/                the app home (feed, streak, level, pump check)
│   ├── about/               the landing page again, for members too
│   ├── machines/            the list of tagged machines
│   ├── machine/[id]/        one machine: history, log, guide, feedback
│   ├── leaderboard/         overall and per-machine ranks
│   ├── landing/             the landing page at a link members can open too (/brands, /gyms jump to sections)
│   ├── profile/             You: your numbers, attendance calendar, progress photos, your bests
│   ├── settings/            You · App · Account: name, Instagram, body weight, theme, rest timer, sign out, delete
│   ├── welcome/             first-time onboarding: agreement, the 30-second tour, your name
│   ├── tour/                How to use Racked (the same tour, from Settings)
│   ├── privacy/             plain-language data summary
│   ├── tv/                  full-screen gym TV slideshow (join, how-to, boards, prize, ads)
│   ├── go/[id]/             counts a partner-ad QR scan, then opens the brand's site
│   ├── join/                where the TV's QR code lands
│   ├── t/[code]/            a machine card's short link (QR or NFC)
│   ├── rewards/             Win · Partners
│   ├── rnr/                 R&R Controls, the staff CMS
│   ├── terms/ privacy/ prize-rules/   the legal pages members agree to
│   └── admin/               staff console (review queue, members, machine limits, feedback, activity) and photo moderation
├── components/              feed cards, share sheet, photo upload, landing/ (landing page), tv/, admin/, …
├── lib/                     machines, gamification, streaks, share cards
├── supabase/migrations/     0001–0020
├── tests/                   database + browser tests (not run on deploy)
├── public/                  app icons, service worker, offline page
├── scripts/seed.ts          demo data
└── docs/                    setup guide, update notes, screenshots
```

---

<div align="center">
<sub>Built by <a href="https://www.omkarpatil.in">Omkar Patil</a> for <a href="https://bijlee.run">Bijlee</a> · Founder, <a href="https://ezzbill.com">EZZ BILL</a></sub>
</div>
