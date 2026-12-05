// The first-time tour (components/tour): in /welcome after the agreement,
// the replay from Settings › How to use Racked (/tour), screen 5 on every
// kind of phone, swipe and keys, small phones, accessibility — plus the
// bottom-nav fix (tucked away while typing on a phone, no transform).
// Run: see tests/README.md
const { chromium } = require("playwright");
const fs = require("fs");
const { defaultState, setup, enableStrength } = require("./mock");
const BASE = process.env.BASE_URL || "http://localhost:3111";
let n = 0, bad = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = (st, name) => st.calls.filter((c) => c.startsWith("POST rpc/" + name));

const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  ios26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  ios18: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/129.0.6668.69 Mobile/15E148 Safari/604.1",
  insta: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_6)",
  whatsapp: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.0.0 Mobile Safari/537.36 WhatsApp/2.24",
};

async function open(browser, url, mut = (s) => s, opts = {}) {
  const mobile = !!opts.ua;
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 390, height: opts.height || 844 },
    deviceScaleFactor: 1,
    timezoneId: "Asia/Kolkata",
    colorScheme: opts.theme === "light" ? "light" : "dark",
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    ...(mobile ? { userAgent: opts.ua, isMobile: true, hasTouch: true } : {}),
  });
  if (opts.clipboard) await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((t) => { localStorage.setItem("racked:theme", t); localStorage.setItem("racked:body-later", String(Date.now())); }, opts.theme || "dark");
  if (opts.standalone) await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
  if (opts.prompt) {
    // Chrome's install box: fired once, early (AppEffects keeps it)
    await page.addInitScript(() => {
      window.__prompted = 0;
      window.addEventListener("DOMContentLoaded", () => setTimeout(() => {
        const e = new Event("beforeinstallprompt");
        e.prompt = async () => { window.__prompted++; };
        e.userChoice = Promise.resolve({ outcome: "accepted" });
        window.dispatchEvent(e);
      }, 50));
    });
  }
  const st = mut(defaultState()) || defaultState();
  await setup(ctx, page, st, BASE);
  await page.goto(BASE + url, { waitUntil: "networkidle" }).catch(() => {});
  return { ctx, page, st, errors };
}
const newMember = (s) => { enableStrength(s); s.profile.onboarded_at = null; return s; };
const screen = (page) => page.locator('[data-testid="tour"]').getAttribute("data-screen");
const install = (page) => page.locator('[data-testid="tour"]').getAttribute("data-install");
async function nextTo(page, key, max = 6) {
  for (let i = 0; i < max && (await screen(page)) !== key; i++) {
    await page.locator('[data-testid="tour-next"]').click();
    await sleep(120);
  }
  return (await screen(page)) === key;
}
async function swipe(page, dx) {
  await page.evaluate((d) => {
    const el = document.querySelector('[data-testid="tour"]');
    const mk = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    el.dispatchEvent(new TouchEvent("touchstart", { touches: [mk(200)], changedTouches: [mk(200)], bubbles: true }));
    el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [mk(200 + d)], bubbles: true }));
  }, dx);
  await sleep(150);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });

  // 1. a new member (laptop): agreement done -> 5 screens -> name step
  {
    const { ctx, page, st, errors } = await open(browser, "/home", newMember);
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.waitForSelector('[data-testid="tour"]', { timeout: 10000 });
    check("new member lands on the tour", (await page.locator('[data-testid="tour"]').getAttribute("data-mode")) === "welcome");
    check("no bottom nav on the tour", (await page.locator(".bottom-nav").count()) === 0);
    check("screen 1: what Racked is", (await screen(page)) === "what");
    check("screen 1: 'Welcome, Omi' + headline", (await page.locator(".tr-eyebrow").first().textContent()) === "Welcome, Omi" && (await page.locator("#tr-h").textContent()) === "Every machine has a leaderboard.");
    check("screen 1: names the gym", (await page.locator(".tr-p").first().textContent()).includes("Club 360"));
    check("screen 1: Next only, no Back", (await page.locator('[data-testid="tour-next"]').count()) === 1 && (await page.locator('[data-testid="tour-back"]').count()) === 0);
    check("screen 1: Skip", (await page.locator('[data-testid="tour-skip"]').textContent()).trim() === "Skip");
    check("6 dots (5 screens + name)", (await page.locator(".tr-dots i").count()) === 6 && (await page.locator(".tr-dots i.on").count()) === 1);
    check("step text for screen readers", (await page.locator('[data-testid="tour-step"]').textContent()) === "Step 1 of 6");
    check("pictures are described", (await page.locator('.tr-art[role="img"]').getAttribute("aria-label")).length > 30);
    const order = [];
    for (let i = 0; i < 5; i++) {
      order.push(await screen(page));
      if (i < 4) { await page.locator('[data-testid="tour-next"]').click(); await sleep(150); }
    }
    check("order: what, log, climb, share, install", order.join(",") === "what,log,climb,share,install", order.join(","));
    check("laptop: screen 5 is the phone QR", (await install(page)) === "desktop" && (await page.locator('[data-testid="tour"] [data-testid="tv-qr"]').count()) === 1 && (await page.locator("#tr-h").textContent()) === "Racked lives on your phone.");
    check("focus moves to the new headline", await page.evaluate(() => document.activeElement?.id === "tr-h"));
    await page.locator('[data-testid="tour-back"]').click(); await sleep(150);
    check("Back goes back one", (await screen(page)) === "share");
    await page.locator('[data-testid="tour-back"]').click(); await sleep(150);
    check("screen 3: this week's real prize", (await page.locator('[data-testid="tour-prize"]').textContent()).includes("Training jersey"));
    check("screen 3: Men & Women race", (await page.locator('[data-testid="tour-prize"]').textContent()).includes("#1 Men & #1 Women") && (await page.locator(".tr-p").first().textContent()).includes("#1 Women"));
    await page.keyboard.press("ArrowRight"); await sleep(150);
    check("→ key moves on", (await screen(page)) === "share");
    check("screen 4: + menu rows", (await page.locator(".tr-opt b").allTextContents()).join(",") === "Post,Transformation,Pump check");
    await page.keyboard.press("ArrowLeft"); await sleep(150);
    check("← key moves back", (await screen(page)) === "climb");
    await nextTo(page, "install");
    await page.locator('[data-testid="tour-next"]').click();
    await page.waitForSelector('[data-testid="welcome-name"]', { timeout: 5000 }).catch(() => {});
    check("after screen 5: the name step", (await page.locator('[data-testid="welcome-name"]').count()) === 1 && (await page.locator("#w2").textContent()) === "How should the gym see you?");
    check("name step: last dot on", (await page.locator(".tr-dots i").count()) === 6 && (await page.locator(".tr-dots i").nth(5).getAttribute("class")) === "on");
    check("name step: filled in from Google", (await page.locator('[data-testid="welcome-name"]').inputValue()) === "Omi Patil");
    check("nothing saved yet", calls(st, "update_my_profile").length === 0);
    await page.locator('[data-testid="welcome-back"]').click();
    await page.waitForSelector('[data-testid="tour"]', { timeout: 5000 }).catch(() => {});
    check("Back from the name step -> screen 5", (await screen(page)) === "install");
    await page.locator('[data-testid="tour-next"]').click();
    await page.waitForSelector('[data-testid="welcome-name"]');
    await page.locator('[data-testid="welcome-name"]').fill("Omi P");
    await page.locator('[data-testid="welcome-finish"]').click();
    await page.waitForURL(/\/home$/, { timeout: 10000 }).catch(() => {});
    const call = calls(st, "update_my_profile")[0] || "";
    check("Let's go saves name + onboarded, then Home", page.url().endsWith("/home") && call.includes('"p_display_name":"Omi P"') && call.includes('"p_onboarded":true'), call);
    check("no page errors (welcome)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 2. Skip on a middle screen saves "done" and carries on to where they were going
  {
    const { ctx, page, st } = await open(browser, "/welcome?next=%2Frewards", newMember);
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "climb");
    await page.locator('[data-testid="tour-skip"]').click();
    await page.waitForURL(/\/rewards$/, { timeout: 10000 }).catch(() => {});
    check("Skip on screen 3 -> onboarded, then next", page.url().endsWith("/rewards") && (calls(st, "update_my_profile")[0] || "").includes('"p_onboarded":true'), page.url());
    await ctx.close();
  }

  // 3. Settings › How to use Racked -> replay, Close and Done back to Settings, nothing saved
  {
    const { ctx, page, st, errors } = await open(browser, "/settings", (s) => (enableStrength(s), s));
    await page.waitForSelector('[data-testid="settings-tour"]');
    const first = await page.evaluate(() => document.querySelector("#set-app").parentElement.querySelector(".list .list-row")?.getAttribute("data-testid"));
    check("Settings › App: How to use Racked is the first row", first === "settings-tour", first);
    check("row says 30-second tour", (await page.locator('[data-testid="settings-tour"]').textContent()).includes("30-second tour"));
    await page.locator('[data-testid="settings-tour"]').click();
    await page.waitForSelector('[data-testid="tour"]', { timeout: 10000 });
    check("opens /tour", new URL(page.url()).pathname === "/tour");
    check("replay mode, no nav", (await page.locator('[data-testid="tour"]').getAttribute("data-mode")) === "replay" && (await page.locator(".bottom-nav").count()) === 0);
    check("replay: 'How to use Racked' + Close", (await page.locator(".tr-eyebrow").first().textContent()) === "How to use Racked" && (await page.locator('[data-testid="tour-skip"]').textContent()).trim() === "Close");
    check("replay: 5 dots, no name step", (await page.locator(".tr-dots i").count()) === 5);
    await page.locator('[data-testid="tour-skip"]').click();
    await page.waitForURL(/\/settings$/, { timeout: 8000 }).catch(() => {});
    check("Close -> back to Settings", page.url().endsWith("/settings"), page.url());
    await page.locator('[data-testid="settings-tour"]').click();
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "install");
    check("last replay screen says Done", (await page.locator('[data-testid="tour-done"]').textContent()).trim() === "Done" && (await page.locator('[data-testid="tour-next"]').count()) === 0);
    await page.locator('[data-testid="tour-done"]').click();
    await page.waitForURL(/\/settings$/, { timeout: 8000 }).catch(() => {});
    check("Done -> back to Settings", page.url().endsWith("/settings"), page.url());
    check("replay saved nothing", calls(st, "update_my_profile").length === 0 && calls(st, "accept_terms").length === 0);
    check("no page errors (replay)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 4. /tour signed out works too; Esc closes it
  {
    const { ctx, page, errors } = await open(browser, "/tour", (s) => ((s.signedIn = false), s));
    await page.waitForSelector('[data-testid="tour"]', { timeout: 10000 });
    check("signed out: the tour shows", (await screen(page)) === "what");
    check("signed out: prize falls back or shows", (await nextTo(page, "climb")) && (await page.locator('[data-testid="tour-prize"]').count()) === 1);
    await page.keyboard.press("Escape");
    await page.waitForURL((u) => u.pathname === "/" || u.pathname === "/home", { timeout: 8000 }).catch(() => {});
    check("Esc closes the replay", !page.url().includes("/tour"), page.url());
    check("no page errors (signed out)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 5. no prize set in R&R -> "Win this week's prize"
  {
    const { ctx, page } = await open(browser, "/tour", (s) => { enableStrength(s); if (s.rewards?.overview?.season) s.rewards.overview.season.prizes = []; return s; });
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "climb");
    check("no prize: 'Win this week's prize'", (await page.locator('[data-testid="tour-prize"]').textContent()).includes("Win this week’s prize"));
    await ctx.close();
  }

  // 6. screen 5 on each kind of phone
  {
    // Android Chrome with the install box
    const { ctx, page, st } = await open(browser, "/welcome", newMember, { ua: UA.android, prompt: true });
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "install");
    check("Android Chrome: one install button + Later", (await install(page)) === "prompt" && (await page.locator('[data-testid="tour-install"]').count()) === 1 && (await page.locator('[data-testid="tour-later"]').count()) === 1);
    await page.locator('[data-testid="tour-install"]').click();
    await page.waitForSelector('[data-testid="welcome-name"]', { timeout: 5000 }).catch(() => {});
    check("install opens Chrome's box, then the name step", (await page.evaluate(() => window.__prompted)) === 1 && (await page.locator('[data-testid="welcome-name"]').count()) === 1);
    check("installing saves nothing by itself", calls(st, "update_my_profile").length === 0);
    await ctx.close();
  }
  for (const [ua, kind, test] of [
    ["samsung", "android", async (p) => (await p.locator("#tr-h ~ .tr-p").textContent()).includes("⋮")],
    ["ios26", "ios-safari", async (p) => (await p.locator("#tr-h ~ .tr-p").textContent()).includes("⋯, then Share") && (await p.locator('.tr-art[role="img"]').getAttribute("aria-label")).includes("three dots")],
    ["ios18", "ios-safari", async (p) => !(await p.locator("#tr-h ~ .tr-p").textContent()).includes("⋯") && (await p.locator("#tr-h ~ .tr-p").textContent()).includes("Share")],
    ["iosChrome", "ios-chrome", async (p) => (await p.locator("#tr-h ~ .tr-p").textContent()).includes("In Chrome")],
    ["insta", "inapp", async (p) => (await p.locator(".tr-inapp").textContent()).includes("inside Instagram")],
    ["whatsapp", "inapp", async (p) => (await p.locator(".tr-inapp").textContent()).includes("inside WhatsApp")],
  ]) {
    const { ctx, page, errors } = await open(browser, "/tour", (s) => s, { ua: UA[ua] });
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "install");
    check(`${ua}: screen 5 = ${kind}`, (await install(page)) === kind, await install(page));
    check(`${ua}: right steps`, await test(page));
    check(`${ua}: no page errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    // in-app browser: Copy link copies this site's address
    const { ctx, page } = await open(browser, "/tour", (s) => s, { ua: UA.insta, clipboard: true });
    await page.waitForSelector('[data-testid="tour"]');
    await nextTo(page, "install");
    await page.locator('[data-testid="tour-copy"]').click(); await sleep(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("Copy link copies the address", clip === BASE + "/" && (await page.locator('[data-testid="tour-copy"]').textContent()).includes("Link copied"), clip);
    await ctx.close();
  }
  {
    // opened from the home-screen icon: screen 5 is left out
    const { ctx, page } = await open(browser, "/welcome", newMember, { ua: UA.ios26, standalone: true });
    await page.waitForSelector('[data-testid="tour"]');
    check("from the icon: 5 dots (4 screens + name)", (await page.locator(".tr-dots i").count()) === 5 && (await install(page)) === "installed");
    await nextTo(page, "share");
    await page.locator('[data-testid="tour-next"]').click();
    await page.waitForSelector('[data-testid="welcome-name"]', { timeout: 5000 }).catch(() => {});
    check("from the icon: share -> name step", (await page.locator('[data-testid="welcome-name"]').count()) === 1);
    await ctx.close();
  }

  // 7. swipe
  {
    const { ctx, page } = await open(browser, "/tour", (s) => s, { ua: UA.android });
    await page.waitForSelector('[data-testid="tour"]');
    await swipe(page, -120);
    check("swipe left -> next", (await screen(page)) === "log");
    await swipe(page, 120);
    check("swipe right -> back", (await screen(page)) === "what");
    await swipe(page, -20);
    check("a small drag doesn't move", (await screen(page)) === "what");
    await ctx.close();
  }

  // 8. small phones + light theme: nothing sideways, buttons on screen; reduced motion
  for (const [w, h, theme] of [[320, 568, "dark"], [360, 740, "light"], [375, 667, "dark"]]) {
    const { ctx, page } = await open(browser, "/tour", (s) => s, { ua: UA.ios26, width: w, height: h, theme });
    await page.waitForSelector('[data-testid="tour"]');
    let over = 0, below = 0;
    for (let i = 0; i < 5; i++) {
      await sleep(320);
      const r = await page.evaluate(() => ({ o: document.documentElement.scrollWidth - innerWidth, b: document.querySelector(".tr-btns").getBoundingClientRect().bottom - innerHeight }));
      over = Math.max(over, r.o); below = Math.max(below, r.b);
      const b = page.locator('[data-testid="tour-next"], [data-testid="tour-done"]').first();
      if (i < 4) await b.click();
    }
    check(`${w}×${h} ${theme}: no sideways scroll`, over <= 0, String(over));
    check(`${w}×${h} ${theme}: buttons on screen`, below <= 0, String(below));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/tour", (s) => s, { reduced: true });
    await page.waitForSelector('[data-testid="tour"]');
    await page.locator('[data-testid="tour-next"]').click(); await sleep(100);
    check("reduced motion: no slide", await page.evaluate(() => getComputedStyle(document.querySelector(".tr-body")).animationName === "none"));
    await ctx.close();
  }

  // 9. accessibility (axe) on each screen, dark + light
  const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  for (const theme of ["dark", "light"]) {
    const { ctx, page } = await open(browser, "/welcome", newMember, { theme, width: 360 });
    await page.waitForSelector('[data-testid="tour"]');
    await page.addScriptTag({ content: axeSrc });
    const found = [];
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      const res = await page.evaluate(async () => {
        // eslint-disable-next-line no-undef
        const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa"], resultTypes: ["violations"] });
        return r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((x) => x.target.join(" ")).join(", ")}`);
      });
      found.push(...res.map((r) => `screen ${i + 1}: ${r}`));
      if (i < 5) await page.locator('[data-testid="tour-next"]').click();
      await sleep(150);
    }
    check(`axe: tour + name step (${theme})`, found.length === 0, found.join(" || "));
    await ctx.close();
  }

  // 10. the bottom nav: tucked away while typing on a phone, back after; no transform
  {
    const { ctx, page, errors } = await open(browser, "/settings", (s) => s, { ua: UA.ios26 });
    await page.waitForSelector(".bottom-nav");
    const pos = await page.evaluate(() => {
      const nav = document.querySelector(".bottom-nav");
      const r = nav.getBoundingClientRect();
      return { t: getComputedStyle(nav).transform, mid: Math.abs(r.left + r.width / 2 - innerWidth / 2), gap: innerHeight - r.bottom };
    });
    check("nav centred without a transform", pos.t === "none" && pos.mid < 1, JSON.stringify(pos));
    check("nav sits at the bottom", pos.gap >= 10 && pos.gap <= 14, JSON.stringify(pos));
    await page.locator("#display-name").focus(); await sleep(300);
    const typing = await page.evaluate(() => ({ cls: document.body.classList.contains("kb-open"), op: getComputedStyle(document.querySelector(".bottom-nav")).opacity, pe: getComputedStyle(document.querySelector(".bottom-nav")).pointerEvents }));
    check("typing: nav tucked away", typing.cls && typing.op === "0" && typing.pe === "none", JSON.stringify(typing));
    await page.locator("#display-name").blur(); await sleep(500);
    const after = await page.evaluate(() => ({ cls: document.body.classList.contains("kb-open"), op: getComputedStyle(document.querySelector(".bottom-nav")).opacity }));
    check("done typing: nav back", !after.cls && after.op === "1", JSON.stringify(after));
    await page.locator("#display-name").focus(); await sleep(100);
    await page.locator("#ig-handle").focus(); await sleep(300);
    check("moving between boxes keeps it tucked", await page.evaluate(() => document.body.classList.contains("kb-open")));
    await page.locator('[data-testid="settings-vibration"]').focus(); await sleep(400);
    check("a switch isn't typing", !(await page.evaluate(() => document.body.classList.contains("kb-open"))));
    const small = await page.evaluate(() => [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]), select, textarea")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.className));
    check("phone: every box is 16px+ (no iPhone zoom)", small.length === 0, small.join(","));
    check("no page errors (nav)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    // the Home feed's comment box (the most-typed box) is 16px+ on phones
    const { ctx, page } = await open(browser, "/home", (s) => s, { ua: UA.ios26 });
    await page.waitForSelector(".bottom-nav");
    const size = await page.evaluate(() => {
      const t = document.createElement("textarea");
      t.className = "fx-comment-input";
      document.body.appendChild(t);
      const fs = getComputedStyle(t).fontSize;
      t.remove();
      return fs;
    });
    check("comment box 16px on phones", size === "16px", size);
    await ctx.close();
  }
  {
    // laptops: nothing changes while typing
    const { ctx, page } = await open(browser, "/settings");
    await page.waitForSelector(".bottom-nav");
    await page.locator("#display-name").focus(); await sleep(300);
    check("laptop: nav stays while typing", !(await page.evaluate(() => document.body.classList.contains("kb-open"))));
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
