// Go-live (0019): "I'm 18+ and I agree" on sign-up, agreeing again after the
// terms change, the legal pages, Settings > Privacy & legal (TV switch,
// Download my data), the join line, the website footer and the 30-minute
// logging window. Run: see tests/README.md
const { chromium } = require("playwright");
const { defaultState, setup } = require("./mock");
const BASE = process.env.BASE_URL || "http://localhost:3111";
let n = 0, bad = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = (st, name) => st.calls.filter((c) => c.startsWith("POST rpc/" + name));
const UNLOCK = (min = 0) => `sessionStorage.setItem("racked:unlocked-machine", JSON.stringify({ machineId: "leg-press-08", unlockedAt: Date.now() - ${min} * 60000, source: "qr" }))`;

async function open(browser, url, mut = (s) => s, init) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Kolkata", colorScheme: "dark", acceptDownloads: true });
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

  // 1. brand-new member: the agreement comes first, no Skip, then the tour
  {
    const { ctx, page, st, errors } = await open(browser, "/home", (s) => { s.profile.onboarded_at = null; s.profile.terms_version = null; s.profile.show_on_tv = true; return s; });
    await page.waitForSelector('[data-testid="welcome-terms"]', { timeout: 10000 }).catch(() => {});
    check("new member: sent to the agreement first", page.url().includes("/welcome") && (await page.locator('[data-testid="welcome-terms"]').count()) === 1, page.url());
    const txt = await page.locator('[data-testid="welcome-terms"]').textContent();
    check("agreement: 18+, TV, own risk, links", /18\+/.test(txt) && txt.includes("gym TV") && txt.includes("own risk") && (await page.locator('[data-testid="welcome-terms"] a[href="/terms"]').count()) === 1 && (await page.locator('[data-testid="welcome-terms"] a[href="/privacy"]').count()) === 1 && (await page.locator('[data-testid="welcome-terms"] a[href="/prize-rules"]').count()) === 1, txt);
    check("agreement: no Skip", (await page.locator('[data-testid="tour-skip"]').count()) === 0);
    check("agreement: its own screen, before the tour", (await page.locator('[data-testid="tour"]').count()) === 0);
    await page.locator('[data-testid="welcome-agree"]').click();
    await page.waitForSelector('[data-testid="tour-next"]', { timeout: 8000 }).catch(() => {});
    check("agree -> accept_terms('1.0') once", calls(st, "accept_terms").length === 1 && calls(st, "accept_terms")[0].includes('"p_version":"1.0"'), JSON.stringify(calls(st, "accept_terms")));
    check("then the tour, Skip back", (await page.locator('[data-testid="tour-next"]').count()) === 1 && (await page.locator('[data-testid="tour-skip"]').count()) === 1);
    await page.locator('[data-testid="tour-skip"]').click();
    await page.waitForURL(/\/home/, { timeout: 8000 }).catch(() => {});
    check("skip after agreeing -> home", page.url().endsWith("/home"), page.url());
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 2. under 18: account deleted, signed out
  {
    const { ctx, page, st } = await open(browser, "/welcome", (s) => { s.profile.onboarded_at = null; s.profile.terms_version = null; return s; });
    await page.waitForSelector('[data-testid="welcome-under18"]', { timeout: 8000 }).catch(() => {});
    await page.locator('[data-testid="welcome-under18"]').click();
    await page.waitForSelector('[data-testid="confirm-sheet"]', { timeout: 5000 }).catch(() => {});
    await page.locator('[data-testid="confirm-sheet"] button', { hasText: "Delete my account" }).click();
    await sleep(1500);
    check("under 18: account deleted", st.deleted === true && calls(st, "accept_terms").length === 0);
    await ctx.close();
  }

  // 3. joined before go-live: agree once, then straight back where they were going
  {
    const { ctx, page, st } = await open(browser, "/leaderboard", (s) => { s.profile.terms_version = null; return s; });
    await page.waitForSelector('[data-testid="welcome-terms"]', { timeout: 10000 }).catch(() => {});
    check("existing member: sent to agree", page.url().includes("/welcome") && page.url().includes("terms=1"), page.url());
    check("shows what's new", (await page.locator('[data-testid="welcome-whats-new"]').count()) === 1 && (await page.locator(".ob-dots").count()) === 0);
    await page.locator('[data-testid="welcome-agree"]').click();
    await page.waitForURL(/\/leaderboard/, { timeout: 8000 }).catch(() => {});
    check("after agreeing: back to the page they wanted", page.url().endsWith("/leaderboard") && calls(st, "accept_terms").length === 1, page.url());
    await page.goto(BASE + "/home", { waitUntil: "networkidle" });
    await sleep(800);
    check("not asked again", !page.url().includes("/welcome"));
    await ctx.close();
  }

  // 4. old terms version -> asked again; current version -> never; before 0019 -> never
  {
    const { ctx, page } = await open(browser, "/home", (s) => { s.profile.terms_version = "0.9"; return s; });
    await page.waitForURL(/\/welcome/, { timeout: 8000 }).catch(() => {});
    check("older version: asked again", page.url().includes("terms=1"), page.url());
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/home", (s) => { s.profile.terms_version = "1.0"; s.profile.show_on_tv = true; return s; });
    await sleep(1200);
    check("current version: not asked", page.url().endsWith("/home"), page.url());
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/home");
    await sleep(1200);
    check("before 0019 (no field): not asked", page.url().endsWith("/home"), page.url());
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/terms", (s) => { s.profile.terms_version = null; return s; });
    await sleep(1200);
    check("legal pages open without the gate (read before agreeing)", page.url().endsWith("/terms"), page.url());
    await ctx.close();
  }

  // 5. legal pages: open for everyone, signed out
  for (const [path, title] of [["/terms", "Terms of use"], ["/privacy", "Privacy policy"], ["/prize-rules", "Prize rules"], ["/community-rules", "Community rules"], ["/help", "Help & complaints"]]) {
    const { ctx, page, errors } = await open(browser, path, (s) => { s.signedIn = false; return s; });
    const h1 = await page.locator("h1").first().textContent().catch(() => "");
    const secs = await page.locator(".legal-sec").count();
    check(`${path}: opens signed out, ${secs} sections`, h1 === title && secs >= 5 && errors.length === 0, `${h1} ${secs} ${errors.join(" | ")}`);
    if (path === "/terms") {
      await page.locator(".legal-sec summary").first().click();
      check("terms: a section opens", (await page.locator(".legal-sec[open] .legal-body").count()) === 1);
      check("terms: version line", (await page.locator(".legal-version").textContent()).includes("Version 1.0"));
    }
    if (path === "/help") check("help: grievance officer + email", (await page.locator('[data-testid="help-contact"]').textContent()).includes("Grievance") && (await page.locator('[data-testid="help-contact"] a[href^="mailto:"]').count()) >= 1);
    if (path === "/privacy") check("privacy: data table", (await page.locator(".legal-table tbody tr").count()) >= 5);
    await ctx.close();
  }

  // 6. Settings: Privacy & legal
  {
    const { ctx, page, st } = await open(browser, "/settings", (s) => { s.profile.terms_version = "1.0"; s.profile.show_on_tv = true; return s; });
    await page.waitForSelector('[data-testid="settings-tv"]', { timeout: 8000 }).catch(() => {});
    check("settings: TV switch on by default", (await page.locator('[data-testid="settings-tv"]').getAttribute("aria-checked")) === "true");
    await page.locator('[data-testid="settings-tv"]').click();
    await sleep(800);
    check("TV switch off -> set_show_on_tv(false)", calls(st, "set_show_on_tv").some((c) => c.includes('"p_on":false')) && (await page.locator('[data-testid="settings-tv"]').getAttribute("aria-checked")) === "false");
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }).catch(() => null), page.locator('[data-testid="settings-download"]').click()]);
    check("download my data -> a .json file", !!dl && /racked-my-data-.*\.json$/.test(dl.suggestedFilename()) && calls(st, "export_my_data").length === 1, dl && dl.suggestedFilename());
    for (const href of ["/terms", "/privacy", "/prize-rules", "/community-rules", "/help"]) {
      check(`settings links to ${href}`, (await page.locator(`a.list-row[href="${href}"]`).count()) === 1);
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/settings");
    await sleep(1200);
    check("settings before 0019: no TV switch, links still there", (await page.locator('[data-testid="settings-tv"]').count()) === 0 && (await page.locator('a.list-row[href="/terms"]').count()) === 1);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/settings", (s) => { s.signedIn = false; return s; });
    await sleep(1200);
    check("settings signed out: rules shown, no Account group", (await page.locator('a.list-row[href="/privacy"]').count()) === 1 && (await page.locator("#set-account").count()) === 0);
    await ctx.close();
  }

  // 7. join line + website footer
  {
    const { ctx, page } = await open(browser, "/join", (s) => { s.signedIn = false; return s; });
    const t = await page.locator('[data-testid="join-fine"]').textContent().catch(() => "");
    check("join: says what you agree to", t.includes("By joining you agree") && t.includes("18+") && (await page.locator('[data-testid="join-fine"] a[href="/terms"]').count()) === 1, t);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/landing", (s) => { s.signedIn = false; return s; });
    check("footer: Terms, Privacy, Prize rules, Help", (await page.locator('.lp-footer a[href="/terms"], .lp-footer a[href="/privacy"], .lp-footer a[href="/prize-rules"], .lp-footer a[href="/help"]').count()) === 4);
    check("footer: 18+ line", ((await page.locator(".lp-footer-note").textContent().catch(() => "")) || "").includes("18+"));
    const over = await page.evaluate(() => { const n = document.querySelector(".lp-footer nav"); return n ? n.scrollWidth - n.clientWidth : 99; });
    check("footer links fit the screen", over <= 1, String(over));
    await ctx.close();
  }

  // 8. 30-minute window on the log page
  {
    const { ctx, page } = await open(browser, "/machine/leg-press-08/log", (s) => s, new Function(UNLOCK(6)));
    await page.waitForSelector('[data-testid="window-pill"]', { timeout: 8000 }).catch(() => {});
    const t = await page.locator('[data-testid="window-pill"]').textContent().catch(() => "");
    check("timer shows minutes left (24 after 6)", /Logging open · 24 min left/.test(t), t);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/machine/leg-press-08/log", (s) => { s.requirePass = true; return s; }, new Function(UNLOCK(1)));
    await page.waitForSelector('[data-testid="log-submit"]', { timeout: 8000 }).catch(() => {});
    await page.locator('[data-testid="log-submit"]').click();
    await page.waitForSelector('[data-testid="time-up"]', { timeout: 5000 }).catch(() => {});
    const t = await page.locator('[data-testid="time-up"]').textContent().catch(() => "");
    check("pass ended (RK006): Time's up sheet", t.includes("Time’s up on Leg Press") && t.includes("30 minutes"), t);
    await page.locator('[data-testid="time-up-ok"]').click();
    await page.waitForURL(/\/machine\/leg-press-08$/, { timeout: 5000 }).catch(() => {});
    check("Got it -> machine page", page.url().endsWith("/machine/leg-press-08"), page.url());
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/machine/leg-press-08/log", (s) => s, new Function(UNLOCK(31)));
    await sleep(1500);
    check("after 30 minutes the machine locks again", (await page.locator('[data-testid="locked-machine"]').count()) === 1);
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
})();
