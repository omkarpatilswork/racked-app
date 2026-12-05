// Pre-launch fixes (Dec 2026): Google sign-in inside apps' browsers, the
// compact log screen, joining at a machine without the tour (+ Home's
// "New here?" card), and the iPhone home-screen wording in the tour.
// Run: see tests/README.md
const { chromium } = require("playwright");
const { defaultState, setup, enableStrength, enableGym } = require("./mock");
const BASE = process.env.BASE_URL || "http://localhost:3111";
let n = 0, bad = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = (st, name) => st.calls.filter((c) => c.startsWith("POST rpc/" + name));
const oauth = (st) => st.calls.filter((c) => c.startsWith("auth:authorize"));

const UA = {
  instaIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_6)",
  instaAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0 Android",
  facebook: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0]",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36",
  ios26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
};

async function open(browser, url, mut = (s) => s, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 390, height: opts.height || 844 },
    deviceScaleFactor: 1,
    timezoneId: "Asia/Kolkata",
    colorScheme: "dark",
    ...(opts.ua ? { userAgent: opts.ua, isMobile: true, hasTouch: true } : {}),
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem("racked:theme", "dark"); localStorage.setItem("racked:body-later", String(Date.now())); });
  if (opts.seen) await page.addInitScript(() => localStorage.setItem("racked:tour-seen", "1"));
  const st = mut(defaultState()) || defaultState();
  await setup(ctx, page, st, BASE);
  await page.goto(BASE + url, { waitUntil: "networkidle" }).catch(() => {});
  return { ctx, page, st, errors };
}
const out = (s) => ((s.signedIn = false), s);
const newMember = (s) => { enableStrength(s); s.profile.onboarded_at = null; s.profile.terms_version = null; s.profile.created_at = new Date().toISOString(); return s; };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });

  // 1. Google sign-in inside apps' browsers -> "Open in Chrome / Safari"
  {
    const { ctx, page, st, errors } = await open(browser, "/join", out, { ua: UA.instaIos });
    await page.locator('[data-testid="join-page"] button', { hasText: "Join with Google" }).first().click();
    await sleep(600);
    const sheet = page.locator('[data-testid="open-in-browser"]');
    check("Instagram (iPhone) /join: Open in Safari sheet, no Google", (await sheet.count()) === 1 && oauth(st).length === 0, JSON.stringify(st.calls.filter((c) => c.startsWith("auth"))));
    const t = (await sheet.textContent()) || "";
    check("sheet names Instagram and Safari", t.includes("Instagram") && t.includes("Open Racked in Safari"), t.slice(0, 160));
    check("iPhone: no Chrome intent button", (await page.locator('[data-testid="open-in-chrome"]').count()) === 0);
    check("the page's button isn't stuck on 'Opening Google…'", !((await page.locator('[data-testid="join-page"]').textContent()) || "").includes("Opening Google"));
    await page.locator('[data-testid="open-in-copy"]').click(); await sleep(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("Copy link copies this page", clip === BASE + "/join" && (await page.locator('[data-testid="open-in-copy"]').textContent()).includes("Link copied"), clip);
    await page.keyboard.press("Escape"); await sleep(300);
    check("Escape closes it", (await sheet.count()) === 0);
    check("no page errors (Instagram /join)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open(browser, "/join", out, { ua: UA.instaAndroid });
    await page.locator('[data-testid="join-page"] button', { hasText: "Join with Google" }).first().click();
    await sleep(600);
    const href = (await page.locator('[data-testid="open-in-chrome"]').getAttribute("href")) || "";
    check("Instagram (Android): Open in Chrome button", href.startsWith("intent://localhost:3111/join#Intent;scheme=http;package=com.android.chrome;") && oauth(st).length === 0, href);
    check("Android sheet says Chrome", ((await page.locator('[data-testid="open-in-browser"]').textContent()) || "").includes("Open Racked in Chrome"));
    await ctx.close();
  }
  {
    // the sign-in sheet (Home hero, + button, machine pages) swaps itself for the open-in sheet
    const { ctx, page, st } = await open(browser, "/home", out, { ua: UA.facebook });
    await page.locator('[data-testid="hero-signin"]').first().click(); await sleep(400);
    await page.locator('[data-testid="signin-sheet"] button', { hasText: "Continue with Google" }).click(); await sleep(600);
    check("Facebook: sign-in sheet -> open-in sheet", (await page.locator('[data-testid="signin-sheet"]').count()) === 0 && (await page.locator('[data-testid="open-in-browser"]').count()) === 1 && oauth(st).length === 0);
    check("names Facebook", ((await page.locator('[data-testid="open-in-browser"]').textContent()) || "").includes("Facebook"));
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open(browser, "/gym", (s) => (out(s), enableGym(s), s), { ua: UA.instaIos });
    const b = page.locator("button", { hasText: /Google|Sign in|Join/ }).last();
    if (await b.count()) { await b.click(); await sleep(600); }
    check("gym page Google button -> open-in sheet", (await b.count()) === 0 || ((await page.locator('[data-testid="open-in-browser"]').count()) === 1 && oauth(st).length === 0));
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open(browser, "/", out, { ua: UA.instaIos });
    const start = page.locator('[data-testid^="lp"][data-testid*="start"], button:has-text("Start")').first();
    if (await start.count()) { await start.click(); await sleep(600); }
    check("landing Start -> open-in sheet", (await start.count()) === 0 || ((await page.locator('[data-testid="open-in-browser"]').count()) === 1 && oauth(st).length === 0));
    await ctx.close();
  }
  for (const ua of ["android", "ios26"]) {
    // a normal browser still goes to Google
    const { ctx, page, st } = await open(browser, "/join", out, { ua: UA[ua] });
    await page.locator('[data-testid="join-page"] button', { hasText: "Join with Google" }).first().click();
    await sleep(1200);
    check(`${ua} browser: Google sign-in starts as before`, oauth(st).length === 1 && (await page.locator('[data-testid="open-in-browser"]').count()) === 0, JSON.stringify(st.calls.filter((c) => c.startsWith("auth"))));
    await ctx.close();
  }

  // 2. joining at a machine: agreement -> straight back to log, no tour, no name step
  {
    const { ctx, page, st, errors } = await open(browser, "/t/QRTEST1", newMember, { ua: UA.android });
    await page.waitForSelector('[data-testid="welcome-agree"]', { timeout: 10000 }).catch(() => {});
    check("card scan -> agreement first", (await page.locator('[data-testid="welcome-terms"]').count()) === 1 && decodeURIComponent(page.url()).includes("next=/machine/lat-pulldown-01"), page.url());
    await page.locator('[data-testid="welcome-agree"]').click();
    await page.waitForURL(/\/machine\/lat-pulldown-01$/, { timeout: 10000 }).catch(() => {});
    check("agree -> straight back to the machine", page.url().endsWith("/machine/lat-pulldown-01"), page.url());
    check("no tour, no name step on the way", (await page.locator('[data-testid="tour"]').count()) === 0 && (await page.locator('[data-testid="welcome-name"]').count()) === 0);
    const call = calls(st, "update_my_profile")[0] || "";
    check("saved as onboarded, keeping the Google name", call.includes('"p_onboarded":true') && !call.includes('"p_display_name":"'), call);
    check("agreement saved once", calls(st, "accept_terms").length === 1);
    check("toast: You're in. Log your first set.", (await page.locator(".toast", { hasText: "Log your first set" }).count()) === 1);
    check("machine page can log", (await page.locator('a[href*="/log"]').count()) > 0);
    // Home: "New here?" card until watched or hidden
    st.profile.onboarded_at = new Date().toISOString();
    await page.goto(BASE + "/home", { waitUntil: "networkidle" }); await sleep(1000);
    const card = page.locator('[data-testid="home-tour"]');
    check("Home shows the 'New here?' tour card", (await card.count()) === 1 && ((await card.textContent()) || "").includes("30-second tour"));
    await page.locator('[data-testid="home-tour-open"]').click();
    await page.waitForSelector('[data-testid="tour"]', { timeout: 8000 }).catch(() => {});
    check("Watch opens the tour (replay)", new URL(page.url()).pathname === "/tour" && (await page.locator('[data-testid="tour"]').getAttribute("data-mode")) === "replay");
    await page.locator('[data-testid="tour-skip"]').click();
    await page.waitForURL(/\/home$/, { timeout: 8000 }).catch(() => {});
    await sleep(800);
    check("Close -> Home, and the card is gone", page.url().endsWith("/home") && (await card.count()) === 0, page.url());
    check("no page errors (machine join)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    // hide with the X; stays hidden after a reload
    const { ctx, page } = await open(browser, "/home", (s) => { s.profile.onboarded_at = new Date(Date.now() - 864e5).toISOString(); return s; });
    const card = page.locator('[data-testid="home-tour"]');
    check("new member (1 day): card shows", (await card.count()) === 1);
    await page.locator('[data-testid="home-tour-hide"]').click(); await sleep(300);
    check("X hides it", (await card.count()) === 0);
    await page.reload({ waitUntil: "networkidle" }); await sleep(800);
    check("still hidden after reload", (await card.count()) === 0);
    await ctx.close();
  }
  for (const [label, mut, opts] of [
    ["member for 40 days: no card", (s) => s, {}],
    ["new member who saw the tour: no card", (s) => { s.profile.onboarded_at = new Date().toISOString(); return s; }, { seen: true }],
  ]) {
    const { ctx, page } = await open(browser, "/home", mut, opts);
    await page.waitForSelector('[data-testid="composer"]', { timeout: 8000 }).catch(() => {});
    check(label, (await page.locator('[data-testid="home-tour"]').count()) === 0);
    await ctx.close();
  }
  {
    // the tour itself marks it seen (joined anywhere else)
    const { ctx, page } = await open(browser, "/welcome", (s) => { s.profile.onboarded_at = null; return s; });
    await page.waitForSelector('[data-testid="tour"]', { timeout: 8000 }).catch(() => {});
    check("welcome tour marks the tour seen", !!(await page.evaluate(() => localStorage.getItem("racked:tour-seen"))));
    await ctx.close();
  }

  // 3. the log screen after a set: weight, reps and both buttons fit
  for (const [w, h, ua] of [[375, 667, "ios26"], [360, 740, "android"], [390, 844, "ios26"], [320, 568, "android"]]) {
    const { ctx, page, errors } = await open(browser, "/t/QRTEST1", (s) => s, { ua: UA[ua], width: w, height: h });
    await page.locator('a[href*="/log"]').first().click();
    await page.waitForSelector('[data-testid="log-submit"]', { timeout: 10000 });
    await page.locator('[data-testid="log-submit"]').click();
    await page.waitForSelector('[data-testid="rest-timer"]', { timeout: 8000 });
    await sleep(400);
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const cta = box(".sticky-cta"), reps = box('button[aria-label="Increase Reps"]'), wt = box('button[aria-label="Increase Weight"]'), rest = box('[data-testid="rest-timer"]');
      const done = box('[data-testid="finish"]'), log = box('[data-testid="log-submit"]');
      return { ctaTop: cta.top, reps: reps.bottom, wt: wt.bottom, restH: rest.height, row: Math.abs(done.top - log.top) < 2, inView: log.bottom <= innerHeight, over: document.documentElement.scrollWidth - innerWidth, label: document.querySelector('[data-testid="log-submit"]').innerText };
    });
    check(`${w}×${h}: weight and reps steppers above the buttons`, r.wt <= r.ctaTop && r.reps <= r.ctaTop, JSON.stringify(r));
    check(`${w}×${h}: rest timer is one slim row`, r.restH <= 80, String(r.restH));
    check(`${w}×${h}: Done + Log set 2 side by side, on screen`, r.row && r.inView && r.label.includes("Log set 2"), JSON.stringify(r));
    check(`${w}×${h}: no sideways scroll`, r.over <= 0, String(r.over));
    if (w === 390) {
      await page.locator('button[aria-label="Increase Reps"]').click();
      check("reps + still works mid-rest", (await page.locator('[data-testid="reps"] input').inputValue()) === "11");
      await page.locator('[data-testid="finish"]').click();
      await page.waitForURL(/\/machine\/lat-pulldown-01$/, { timeout: 8000 }).catch(() => {});
      check("Done -> back to the machine", page.url().endsWith("/machine/lat-pulldown-01"));
    }
    check(`${w}×${h}: no page errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 4. tour step 4 wording: iPhone signs in once more; Android stays signed in
  {
    const { ctx, page } = await open(browser, "/tour", (s) => s, { ua: UA.ios26 });
    await page.waitForSelector('[data-testid="tour"]');
    for (let i = 0; i < 6 && (await page.locator('[data-testid="tour"]').getAttribute("data-screen")) !== "install"; i++) { await page.locator('[data-testid="tour-next"]').click(); await sleep(120); }
    const t = (await page.locator("#tr-h ~ .tr-p").textContent()) || "";
    check("iPhone: 'Open it from the icon and sign in once more'", t.includes("sign in once more") && !t.includes("stay signed in"), t);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/tour", (s) => s, { ua: UA.android });
    await page.evaluate(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(e); });
    await page.waitForSelector('[data-testid="tour"]');
    for (let i = 0; i < 6 && (await page.locator('[data-testid="tour"]').getAttribute("data-screen")) !== "install"; i++) { await page.locator('[data-testid="tour-next"]').click(); await sleep(120); }
    const t = (await page.locator("#tr-h ~ .tr-p").textContent()) || "";
    check("Android: 'You stay signed in'", t.includes("You stay signed in"), t);
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
