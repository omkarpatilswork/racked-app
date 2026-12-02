// Machine cards (0018): racked.site/t/<code> -> tap_in -> machine page, the
// pass claimed after sign-in, and the RK006 refusal. Run: see tests/README.md
const { chromium } = require("playwright");
const { defaultState, setup } = require("./mock");
const BASE = process.env.BASE_URL || "http://localhost:3111";
let n = 0, bad = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = (st, name) => st.calls.filter((c) => c.startsWith("POST rpc/" + name));

async function open(browser, url, mut = (s) => s, init) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Kolkata", colorScheme: "dark" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  const st = mut(defaultState()) || defaultState();
  await setup(ctx, page, st, BASE);
  await page.goto(BASE + url, { waitUntil: "networkidle" }).catch(() => {});
  return { ctx, page, st, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

  // 1. signed in: card -> machine page, unlocked, one scan counted
  {
    const { ctx, page, st, errors } = await open(browser, "/t/qrtest1");
    await page.waitForURL(/\/machine\/lat-pulldown-01$/, { timeout: 10000 }).catch(() => {});
    await sleep(800);
    check("signed in: lands on the machine page", page.url().endsWith("/machine/lat-pulldown-01"), page.url());
    check("machine is unlocked", (await page.locator('[data-testid="locked-machine"]').count()) === 0 && (await page.locator('[data-testid="log-cta"]').count()) === 1);
    const tc = calls(st, "tap_in");
    check("tap_in called once, with the code", tc.length === 1 && tc[0].includes('"p_code":"QRTEST1"'), JSON.stringify(tc));
    check("no code left in the address", !page.url().includes("QRTEST1") && !page.url().includes("tap="));
    const rec = await page.evaluate(() => JSON.parse(sessionStorage.getItem("racked:unlocked-machine") || "{}"));
    check("unlock ends when the pass ends (~30 min)", rec.machineId === "lat-pulldown-01" && rec.source === "qr" && rec.expiresAt - Date.now() > 25 * 60000 && rec.expiresAt - Date.now() <= 30 * 60000, JSON.stringify(rec));
    await page.locator('[data-testid="log-cta"]').click();
    await page.waitForSelector('[data-testid="log-submit"]', { timeout: 8000 }).catch(() => {});
    check("log page opens from the card", (await page.locator('[data-testid="log-submit"]').count()) === 1);
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 2. NFC code + pass required: logging works with the pass
  {
    const { ctx, page, st } = await open(browser, "/t/NFTEST1", (s) => { s.requirePass = true; return s; });
    await page.waitForURL(/\/machine\/leg-press-08$/, { timeout: 10000 }).catch(() => {});
    await page.goto(BASE + "/machine/leg-press-08/log", { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="log-submit"]', { timeout: 8000 }).catch(() => {});
    await page.locator('[data-testid="log-submit"]').click();
    await sleep(1200);
    const t = (await page.locator(".toast").allTextContents()).join(" ");
    check("NFC card + pass: set logs", calls(st, "log_set").length === 1 && !t.includes("Scan or tap"), t);
    const rec = await page.evaluate(() => JSON.parse(sessionStorage.getItem("racked:unlocked-machine") || "{}"));
    check("NFC source kept", rec.source === "nfc");
    await ctx.close();
  }

  // 3. pass required but no pass (old sticker link / pass ran out): clear refusal
  {
    const { ctx, page } = await open(browser, "/machine/leg-press-08/log", (s) => { s.requirePass = true; return s; },
      () => sessionStorage.setItem("racked:unlocked-machine", JSON.stringify({ machineId: "leg-press-08", unlockedAt: Date.now(), source: "qr" })));
    await page.waitForSelector('[data-testid="log-submit"]', { timeout: 8000 }).catch(() => {});
    await page.locator('[data-testid="log-submit"]').click();
    await sleep(1200);
    const t = await page.locator('[data-testid="time-up"]').textContent().catch(() => "");
    check("no pass (RK006): 'Time's up' explains scan or tap again", t.includes("Scan or tap it again"), t);
    await ctx.close();
  }

  // 4. signed out: page opens, code kept for after sign-in
  {
    const { ctx, page, st } = await open(browser, "/t/QRTEST1", (s) => { s.signedIn = false; return s; });
    await page.waitForURL(/\/machine\/lat-pulldown-01$/, { timeout: 10000 }).catch(() => {});
    await sleep(600);
    check("signed out: lands on the machine page", page.url().endsWith("/machine/lat-pulldown-01"), page.url());
    const pending = await page.evaluate(() => JSON.parse(localStorage.getItem("racked:pending-tap") || "null"));
    check("signed out: code kept to claim the pass after sign-in", pending && pending.code === "QRTEST1" && pending.machineId === "lat-pulldown-01", JSON.stringify(pending));
    check("signed out: scan still counted once", calls(st, "tap_in").length === 1);
    await ctx.close();
  }

  // 5. signed in with a kept code: pass claimed once, not counted again
  {
    const { ctx, page, st } = await open(browser, "/home", (s) => s,
      () => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("racked:pending-tap", JSON.stringify({ code: "QRTEST1", machineId: "lat-pulldown-01", at: Date.now() })); } });
    await sleep(1500);
    const tc = calls(st, "tap_in");
    check("after sign-in: pass claimed with p_count false", tc.length === 1 && tc[0].includes('"p_count":false'), JSON.stringify(tc));
    check("kept code used up", (await page.evaluate(() => localStorage.getItem("racked:pending-tap"))) === null);
    const rec = await page.evaluate(() => JSON.parse(sessionStorage.getItem("racked:unlocked-machine") || "{}"));
    check("machine unlocked after sign-in", rec.machineId === "lat-pulldown-01");
    await page.reload({ waitUntil: "networkidle" });
    await sleep(800);
    check("not claimed twice", calls(st, "tap_in").length === 1);
    await ctx.close();
  }

  // 6. stale kept code (over 30 min) is dropped
  {
    const { ctx, st } = await open(browser, "/home", (s) => s,
      () => localStorage.setItem("racked:pending-tap", JSON.stringify({ code: "QRTEST1", machineId: "lat-pulldown-01", at: Date.now() - 31 * 60000 })));
    await sleep(1200);
    check("old kept code ignored", calls(st, "tap_in").length === 0);
    await ctx.close();
  }

  // 7. unknown card, before 0018, offline
  {
    const { ctx, page } = await open(browser, "/t/NOPE999");
    await page.waitForSelector('[data-testid="tap-unknown"]', { timeout: 8000 }).catch(() => {});
    check("unknown card: clear message", (await page.locator('[data-testid="tap-unknown"]').count()) === 1);
    check("no bottom nav on the card page", await page.evaluate(() => document.body.classList.contains("no-nav")));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/t/QRTEST1", (s) => { s.missingRpc = { ...(s.missingRpc || {}), tap_in: true }; return s; });
    await page.waitForSelector('[data-testid="tap-updating"]', { timeout: 8000 }).catch(() => {});
    check("before 0018: 'Racked is updating'", (await page.locator('[data-testid="tap-updating"]').count()) === 1);
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open(browser, "/t/QRTEST1", (s) => { s.failRpc = { ...(s.failRpc || {}), tap_in: true }; return s; });
    await page.waitForSelector('[data-testid="tap-offline"]', { timeout: 8000 }).catch(() => {});
    check("server error: try again", (await page.locator('[data-testid="tap-offline"]').count()) === 1);
    st.failRpc.tap_in = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await page.waitForURL(/\/machine\/lat-pulldown-01$/, { timeout: 10000 }).catch(() => {});
    check("try again works", page.url().endsWith("/machine/lat-pulldown-01"), page.url());
    await ctx.close();
  }

  // 8. locked machine page copy (one card for both)
  {
    const { ctx, page } = await open(browser, "/machine/squat-07");
    await page.waitForSelector('[data-testid="locked-machine"]', { timeout: 8000 }).catch(() => {});
    const txt = await page.locator('[data-testid="locked-machine"]').textContent();
    check("locked page: scan or tap the card", txt.includes("Scan or tap the card to log here") && txt.includes("30 minutes") && txt.includes("Scan the card") && txt.includes("Or tap it"), txt.slice(0, 200));
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
})();
