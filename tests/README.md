# Tests

Nothing here runs on Vercel — these are for checking changes before you push.
They need a few dev tools that aren't in package.json (to keep deploys lean):

```bash
npm i --no-save playwright @electric-sql/pglite axe-core
npx playwright install chromium   # once
```

## 1. Database migrations (in-memory Postgres, no Supabase needed)

```bash
node tests/sql/0009_account_basics.test.mjs
node tests/sql/0009_photo_privacy.test.mjs
node tests/sql/0010_staff_moderation.test.mjs
node tests/sql/0011_rewards.test.mjs
node tests/sql/0012_rr_controls.test.mjs
node tests/sql/0013_tv_house_lifts.test.mjs
node tests/sql/0014_social_feed.test.mjs
node tests/sql/0015_strength_boards.test.mjs
node tests/sql/0016_ranks_board.test.mjs    # Ranks v2: score / kg moved / heaviest
node tests/sql/0017_safe_where.test.mjs     # no UPDATE / DELETE without WHERE (Supabase pg-safeupdate)
node tests/sql/0018_tap_passes.test.mjs     # machine cards: private codes, scan counts, 60-min passes, RK006
node tests/sql/0019_go_live.test.mjs        # go-live: agreement, TV switch on every board, my data, 30-min window
node tests/sql/0020_gym_page.test.mjs       # the gym page, coach profiles, COACH badge, prizes for members only
node tests/sql/demo_data.test.mjs           # supabase/demo seed + remove
```

They apply every file in `supabase/migrations/` in order to a throwaway
Postgres (PGlite) with small stand-ins for Supabase's `auth` and `storage`
schemas, then check behaviour as different users.

## 2. The redirect guard + the real-domain switch

```bash
npx tsx tests/safeNext.test.ts
node tests/domain.test.mjs    # old *.vercel.app links -> www.racked.site (next.config.mjs)
```

## 3. The app in a real browser (backend mocked)

```bash
# terminal 1 -- placeholder keys, never real ones
printf 'NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder-anon-key\n' > .env.local
npx next dev -p 3111

# terminal 2
node tests/e2e/app.e2e.js
node tests/e2e/strength.e2e.js # body weight, ×BW boards, Men/Women, TV (0015 on)
node tests/e2e/home.e2e.js     # Home v4 (Log a set, guide), feed, + button, comments, R&R Feed, Reports
node tests/e2e/staff.e2e.js    # staff console incl. house lifts
node tests/e2e/tv.e2e.js      # gym TV, /go and /join (takes ~5 min)
node tests/e2e/tap.e2e.js     # machine cards: /t/<code>, pass after sign-in, RK006 (24 checks)
node tests/e2e/golive.e2e.js  # go-live: agree on sign-up, legal pages, Settings, 30-min window (44 checks)
node tests/e2e/gym.e2e.js     # gym page + coach profiles, COACH badge on every board, R&R Gym & page (92 checks)
node tests/e2e/tour.e2e.js    # first-time tour, How to use Racked, screen 5 on every phone, bottom nav while typing (89 checks)
node tests/e2e/launch.e2e.js  # pre-launch fixes: sign-in in app browsers, compact log screen, joining at a machine, iPhone wording (56 checks)
node tests/e2e/rewards.e2e.js  # Rewards (Win · Partners; archived Shop/XP switched on), Ranks, Home feed reward cards, Profile, R&R Controls (incl. TV)
node tests/e2e/share.e2e.js    # story images + share studio
node tests/e2e/landing.e2e.js # landing page + / -> /home routing (takes ~4 min)
```

`tests/e2e/mock.js` fakes a signed-in member and answers every Supabase call
with sample data, so the flows (onboarding, logging a set, rest timer, PB,
offline, settings, delete account, leaderboard) can be driven end to end. It
also runs an axe accessibility scan and checks for sideways scrolling at
360px. **Delete `.env.local` when you're done** if it holds placeholder keys.

Archived features (`lib/features.ts`) are off in the app but still tested: a test switches one back on for its browser with `opts.features` in `open()`, which sets `localStorage["racked:feature:<key>"] = "on"` before the page loads (read by `useFeature()`).
