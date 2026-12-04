// The gym page (0020): Home's "at Club 360" opens /gym, the coach profiles,
// the gold COACH badge on Ranks / machine boards / TV / feed, and the editor
// in R&R Controls -> Gym & page. Run: see tests/README.md
const fs = require("fs");
const { chromium } = require("playwright");
const { defaultState, setup, enableStrength, enableGym } = require("./mock");
const BASE = process.env.BASE_URL || "http://localhost:3111";
let n = 0, bad = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = (st, name) => st.calls.filter((c) => c.startsWith("POST rpc/" + name));
const count = (page, sel) => page.locator(sel).count();
const gym = (opts = {}) => (s) => { enableStrength(s); enableGym(s, opts); if (opts.signedOut) s.signedIn = false; if (opts.staff) s.profile.is_staff = true; if (opts.mut) opts.mut(s); return s; };

async function open(browser, url, mut = (s) => s, w = 390, init) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, timezoneId: "Asia/Kolkata", colorScheme: "dark" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("racked:body-later", String(Date.now())));
  if (init) await page.addInitScript(init);
  const st = mut(defaultState()) || defaultState();
  await setup(ctx, page, st, BASE);
  await page.goto(BASE + url, { waitUntil: "networkidle" }).catch(() => {});
  return { ctx, page, st, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  async function axe(page) {
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
    await page.addScriptTag({ content: axeSrc });
    return page.evaluate(async () => {
      // eslint-disable-next-line no-undef
      const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa"], resultTypes: ["violations"] });
      return r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((x) => x.target.join(" ")).join(", ")}`);
    });
  }

  // 1. Home: "at Club 360" is a link once the page is on
  {
    const { ctx, page, errors } = await open(browser, "/home", gym());
    await page.waitForSelector('[data-testid="gym-mark"]', { timeout: 10000 });
    await sleep(600);
    const chip = page.locator('.hx-hello [data-testid="gym-mark"]');
    check("home: the gym chip is a link to /gym", (await chip.getAttribute("href")) === "/gym", await chip.evaluate((e) => e.outerHTML));
    check("home: with a chevron", (await count(page, ".hx-hello .gym-chip-link .chev-i")) === 1);
    await chip.click();
    await page.waitForURL(/\/gym$/, { timeout: 8000 }).catch(() => {});
    await page.waitForSelector('[data-testid="gym-page"]', { timeout: 8000 }).catch(() => {});
    check("tap -> the gym page", page.url().endsWith("/gym") && (await count(page, '[data-testid="gym-page"]')) === 1, page.url());
    check("no page errors (home -> gym)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/home", gym({ on: false }));
    await page.waitForSelector('[data-testid="gym-mark"]', { timeout: 10000 });
    await sleep(600);
    check("home: page off -> the chip is just a label", (await page.locator('.hx-hello [data-testid="gym-mark"]').getAttribute("href")) === null);
    await ctx.close();
  }

  // 2. the gym page, signed in
  {
    const { ctx, page, st, errors } = await open(browser, "/gym", gym());
    await page.waitForSelector('[data-testid="gym-page"]', { timeout: 10000 });
    const txt = await page.locator('[data-testid="gym-page"]').textContent();
    check("gym: name + location on the hero", /Club 360/i.test(await page.locator('[data-testid="gy-hero"] h1').textContent()));
    const facts = await page.locator('[data-testid="gy-facts"]').textContent();
    check("gym: quick facts (open/closed, machines, lifted today)", /(Open|Closed)/.test(facts) && /10\s*machines on Racked/.test(facts) && /38\s*lifted here today/.test(facts), facts);
    check("gym: about", txt.includes("A big strength floor in Kharadi"));
    check("gym: 9 amenities", (await count(page, '[data-testid="gy-amenities"] .gy-am > div')) === 9);
    check("gym: 4 plans (hidden one left out)", (await count(page, '[data-testid="gy-plan"]')) === 4 && !txt.includes("Couple yearly"));
    check("gym: Best value flag on Yearly", (await page.locator(".gy-plan.best h3").textContent()) === "Yearly" && (await count(page, ".gy-plan .flag")) === 1);
    check("gym: MRP crossed out", (await page.locator(".gy-plan s").first().textContent()) === "₹7,500");
    check("gym: real prices + note + updated line", txt.includes("₹18,000") && txt.includes("Prices incl. GST") && /As listed by Club 360 · updated/.test(txt));
    check("gym: 2 coaches (hidden one left out)", (await count(page, '[data-testid="gy-coach"]')) === 2 && !txt.includes("Rohan"));
    check("gym: coach card has the COACH badge + PT from", (await count(page, '[data-testid="gy-coach"] .cb-tag')) === 2 && txt.includes("PT from ₹800"));
    const wa = await page.locator('[data-testid="gy-desk"]').getAttribute("href");
    check("gym: WhatsApp goes to the FRONT DESK with a message", wa.startsWith("https://wa.me/919876543210?text=") && decodeURIComponent(wa).includes("I saw your page on Racked"), wa);
    check("gym: Directions searches the address", (await page.locator('[data-testid="gy-map"]').getAttribute("href")).includes("google.com/maps/search"));
    check("gym: hours", txt.includes("Mon–Sat") && txt.includes("5:30 am – 11 pm") && txt.includes("7 am – 1 pm"));
    check("gym: no join card when signed in", (await count(page, '[data-testid="gy-join"]')) === 0);
    check("gym: a view is counted once", st.gym.events.filter((e) => e[0] === "view" && !e[1]).length === 1, JSON.stringify(st.gym.events));
    check("gym: no body weight / emails on the page", !/body weight|@example|kg body/i.test(txt));
    check("axe: gym page", (await axe(page)).length === 0, JSON.stringify(await axe(page)));
    // scroll the coaches: the card opens the profile
    await page.locator('[data-testid="gy-coach"]').first().click();
    await page.waitForURL(/\/gym\/coach\/vikram-joshi$/, { timeout: 8000 }).catch(() => {});
    check("gym: coach card -> profile", page.url().endsWith("/gym/coach/vikram-joshi"), page.url());
    check("no page errors (gym)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 3. signed out: public, with a join card
  {
    const { ctx, page, errors } = await open(browser, "/gym", gym({ signedOut: true }));
    await page.waitForSelector('[data-testid="gym-page"]', { timeout: 10000 }).catch(() => {});
    check("signed out: the page opens (coaches can share it)", (await count(page, '[data-testid="gym-page"]')) === 1);
    check("signed out: join card", (await count(page, '[data-testid="gy-join"]')) === 1);
    check("no page errors (signed out)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 4. page off: members see "on its way", staff a preview
  {
    const { ctx, page } = await open(browser, "/gym", gym({ on: false }));
    await page.waitForSelector('[data-testid="gy-off"]', { timeout: 10000 }).catch(() => {});
    check("page off: members get 'on its way'", (await count(page, '[data-testid="gy-off"]')) === 1 && (await count(page, '[data-testid="gym-page"]')) === 0);
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open(browser, "/gym", gym({ on: false, staff: true }));
    await page.waitForSelector('[data-testid="gym-page"]', { timeout: 10000 }).catch(() => {});
    check("page off: staff see a preview with a note", (await count(page, '[data-testid="gy-preview"]')) === 1 && (await count(page, '[data-testid="gym-page"]')) === 1);
    check("page off: staff preview isn't counted", st.gym.events.length === 0);
    await ctx.close();
  }

  // 5. a coach's profile
  {
    const { ctx, page, st, errors } = await open(browser, "/gym/coach/vikram-joshi", gym());
    await page.waitForSelector('[data-testid="coach-page"]', { timeout: 10000 });
    const txt = await page.locator('[data-testid="coach-page"]').textContent();
    check("coach: name, COACH badge, role", (await page.locator('[data-testid="cp-hero"] h1').textContent()) === "Vikram Joshi" && (await count(page, '[data-testid="cp-hero"] .cb-tag')) === 1 && txt.includes("Head coach at Club 360 · 9 years"));
    check("coach: specialties", (await count(page, ".cp-chips span")) === 4);
    check("coach: facts (years, cert, #1 this week)", txt.includes("9 yrs") && txt.includes("ACE") && /#1\s*on Leg Press this week/.test(txt), txt.slice(0, 400));
    check("coach: in my words", txt.includes("Strong basics first") && txt.includes("In my words"));
    check("coach: 3 lifts on the boards, gold #1 THIS WEEK", (await count(page, '[data-testid="cp-lifts"] .cp-lift')) === 3 && (await page.locator(".cp-lift .pl.gold").first().textContent()) === "#1 THIS WEEK");
    check("coach: lifts as scores, no kg", (await page.locator('[data-testid="cp-lifts"]').textContent()).includes("Score 259 · 6 reps") && !/\bkg\b/.test(await page.locator('[data-testid="cp-lifts"]').textContent()));
    check("coach: rates + timings + updated line", (await count(page, ".cp-rate")) === 3 && txt.includes("₹21,000") && txt.includes("60 min") && txt.includes("Mon–Sat, 6–11 am and 5–9 pm") && /As listed by Club 360/.test(txt));
    const book = page.locator('[data-testid="cp-book"]');
    const href = await book.getAttribute("href");
    check("coach: Book a free trial -> desk WhatsApp with his name", (await book.textContent()).includes("Book a free trial session") && href.startsWith("https://wa.me/919876543210?text=") && decodeURIComponent(href).includes("Coach Vikram Joshi") && decodeURIComponent(href).includes("with Vikram"), href);
    check("coach: says it goes to the front desk", txt.includes("Opens WhatsApp to the Club 360 front desk with Vikram's name filled in"));
    check("coach: instagram", (await page.locator('a[href="https://instagram.com/vikram.lifts"]').count()) === 1);
    check("coach: no phone number of his own on the page", !/\b\d{10}\b/.test(txt));
    check("coach: view counted with his link", st.gym.events.some((e) => e[0] === "view" && e[1] === "vikram-joshi"));
    await book.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
    await book.click();
    await sleep(400);
    check("coach: trial tap counted", st.gym.events.some((e) => e[0] === "trial" && e[1] === "vikram-joshi"), JSON.stringify(st.gym.events));
    check("axe: coach page", (await axe(page)).length === 0, JSON.stringify(await axe(page)));
    check("no page errors (coach)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/gym/coach/rohan-s", gym());
    await page.waitForSelector('[data-testid="cp-off"]', { timeout: 10000 }).catch(() => {});
    check("hidden coach: not on the page", (await count(page, '[data-testid="cp-off"]')) === 1);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/gym/coach/sneha-kulkarni", gym({ mut: (s) => (s.gym.settings.gym_free_trial = false, s.gym.settings.gym_desk_phone = null) }));
    await page.waitForSelector('[data-testid="coach-page"]', { timeout: 10000 });
    check("no desk number: no Book button, Share instead", (await count(page, '[data-testid="cp-book"]')) === 0 && (await page.locator(".cp-cta").textContent()).includes("Share Sneha's profile"));
    await ctx.close();
  }

  // 6. the COACH badge on the boards
  {
    const { ctx, page, errors } = await open(browser, "/leaderboard", gym({ mut: (s) => (s.coachMarks = { Rahul: "vikram-joshi" }) }));
    await page.waitForSelector('[data-testid="rk-row"]', { timeout: 10000 });
    await sleep(500);
    const row = page.locator('[data-testid="rk-row"].coach').first();
    check("ranks: the coach's row has the badge + gold ring", (await page.locator('[data-testid="rk-row"].coach').count()) === 1 && (await row.locator('[data-testid="coach-tag"]').count()) === 1 && (await row.textContent()).includes("Rahul"));
    check("ranks: badge opens the profile", (await row.locator('[data-testid="coach-tag"]').getAttribute("href")) === "/gym/coach/vikram-joshi");
    check("ranks: 'coaches don't win prizes' note", (await count(page, '[data-testid="rk-coach-note"]')) === 1);
    check("axe: ranks with a coach", (await axe(page)).length === 0, JSON.stringify(await axe(page)));
    await row.locator('[data-testid="coach-tag"]').click();
    await page.waitForURL(/\/gym\/coach\/vikram-joshi$/, { timeout: 8000 }).catch(() => {});
    check("ranks: tap the badge -> profile", page.url().endsWith("/gym/coach/vikram-joshi"), page.url());
    check("no page errors (ranks)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/leaderboard", gym({ on: false, mut: (s) => (s.coachMarks = { Rahul: "vikram-joshi" }) }));
    await page.waitForSelector('[data-testid="rk-row"]', { timeout: 10000 });
    await sleep(500);
    check("ranks, page off: badge still shows but isn't a link", (await page.locator('[data-testid="coach-tag"]').count()) === 1 && (await page.locator('[data-testid="coach-tag"]').getAttribute("href")) === null);
    await ctx.close();
  }
  {
    const unlock = () => sessionStorage.setItem("racked:unlocked-machine", JSON.stringify({ machineId: "lat-pulldown-01", unlockedAt: Date.now(), source: "qr" }));
    const { ctx, page } = await open(browser, "/machine/lat-pulldown-01", gym(), 390, unlock);
    await page.waitForSelector(".lb-row", { timeout: 10000 });
    await sleep(500);
    check("machine page: the coach in the top 3 has the badge", (await page.locator(".lb-row.coach").count()) === 1 && (await page.locator(".lb-row.coach").textContent()).includes("Vikram"));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/home", gym());
    await page.waitForSelector('[data-testid="feed-text"]', { timeout: 10000 }).catch(() => {});
    await sleep(500);
    const post = page.locator(".fx-head.coach");
    check("feed: the coach's post has the badge", (await post.count()) === 1 && (await post.textContent()).includes("Vikram Joshi") && (await post.locator('[data-testid="coach-tag"]').count()) === 1);
    check("feed: members' posts don't", (await page.locator('.fx-head [data-testid="coach-tag"]').count()) === 1);
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, timezoneId: "Asia/Kolkata" });
    const page = await ctx.newPage();
    const st = gym({ signedOut: true })(defaultState());
    await setup(ctx, page, st, BASE);
    await page.goto(BASE + "/tv", { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForSelector('[data-testid="slide-join"]', { timeout: 12000 }).catch(() => {});
    for (let i = 0; i < 25; i++) {
      const t = (await page.locator('[data-testid="slide-board"]').textContent().catch(() => "")) || "";
      if (t.includes("Lat Pulldown")) break;
      await page.keyboard.press("ArrowRight");
      await sleep(350);
    }
    await sleep(900);
    const tvTxt = (await page.locator('[data-testid="slide-board"]').textContent().catch(() => "")) || "";
    if (tvTxt.includes("Vikram")) {
      check("TV: the coach row has the gold COACH badge", (await page.locator(".tv-mrow.coach .tv-coach").count()) >= 1);
      check("TV: badge isn't a link", (await page.locator(".tv-mrow a").count()) === 0);
      check("TV: 'Beat Coach Vikram's 91'", /Beat\s*Coach Vikram's 91/.test(await page.locator('[data-testid="tv-beat"]').textContent()), await page.locator('[data-testid="tv-beat"]').textContent());
    } else {
      check("TV: lat pulldown board on screen", false, tvTxt.slice(0, 200));
    }
    await ctx.close();
  }

  // 7. R&R Controls -> Gym & page
  {
    const { ctx, page, st, errors } = await open(browser, "/rnr?s=gym", gym({ staff: true }));
    await page.waitForSelector('[data-testid="gym-tabs"]', { timeout: 10000 });
    check("rnr: tabs Gym · Page · Photos · Amenities · Plans · Coaches", (await page.locator('[data-testid="gym-tabs"] button').allTextContents()).join(",") === "Gym,Page,Photos,Amenities,Plans,Coaches");
    check("rnr: Gym tab first, as before", (await count(page, '[data-testid="rr-gym"]')) === 1);
    // Page
    await page.locator('[data-testid="gym-tab-page"]').click();
    await page.waitForSelector('[data-testid="gp-page"]');
    check("rnr page: switch on + weekly counts", (await page.locator('[data-testid="gp-show"]').getAttribute("aria-checked")) === "true" && (await page.locator('[data-testid="gp-stats"]').textContent()).includes("118"));
    await page.locator("#gp-about").fill("Lose 5 kg in 30 days with our coaches!");
    check("rnr page: health-claim warning", (await count(page, '[data-testid="claim-warn"]')) === 1);
    await page.locator("#gp-about").fill("A big strength floor in Kharadi.");
    check("rnr page: warning goes away", (await count(page, '[data-testid="claim-warn"]')) === 0);
    await page.locator("#gp-desk").fill("12345");
    await page.locator('[data-testid="gp-save"]').click();
    await sleep(600);
    check("rnr page: bad WhatsApp number -> friendly error", ((await page.locator(".field-error").textContent().catch(() => "")) || "").includes("WhatsApp number"));
    await page.locator("#gp-desk").fill("98765 43210");
    await page.locator('[data-testid="gp-show"]').click();
    await page.locator('[data-testid="gp-save"]').click();
    await sleep(800);
    const last = calls(st, "admin_save_gym_page").pop() || "";
    check("rnr page: saves the switch, about, phone, hours", last.includes('"show_gym_page":false') && last.includes("A big strength floor") && last.includes('"gym_hours":{"week":["05:30","23:00"]'), last);
    check("rnr page: phone stored with the country code", st.gym.settings.gym_desk_phone === "919876543210");
    // Amenities
    await page.locator('[data-testid="gym-tab-amenities"]').click();
    await page.waitForSelector('[data-testid="gp-amenities"]');
    await page.locator('[data-testid="gp-amenities"] .ed-chips button', { hasText: "Air conditioned" }).click();
    await page.locator('[aria-label="Add your own amenity"]').fill("Boxing ring");
    await page.locator('[data-testid="gp-amenities"] button', { hasText: /^Add$/ }).click();
    await page.locator('[data-testid="gp-amen-save"]').click();
    await sleep(600);
    check("rnr amenities: preset + own saved", st.gym.settings.gym_amenities.includes("Air conditioned") && st.gym.settings.gym_amenities.includes("Boxing ring") && st.gym.settings.gym_amenities.length === 11, JSON.stringify(st.gym.settings.gym_amenities));
    // Plans
    await page.locator('[data-testid="gym-tab-plans"]').click();
    await page.waitForSelector('[data-testid="gp-plans"]');
    check("rnr plans: all 5 listed, hidden one marked", (await count(page, '[data-testid="gp-plan-row"]')) === 5 && (await page.locator('[data-testid="gp-plan-row"].off').textContent()).includes("Hidden"));
    await page.locator('[aria-label="Move Monthly up"]').click();
    await sleep(400);
    check("rnr plans: reorder saved", (calls(st, "admin_sort_gym").pop() || "").includes('"p_ids":[2,1,3,4,5]'), calls(st, "admin_sort_gym").pop());
    await page.locator('[data-testid="gp-add-plan"]').click();
    await page.locator("#pl-name").fill("Half-yearly");
    await page.locator("#pl-len").fill("6 months");
    await page.locator("#pl-price").fill("11,000");
    await page.locator('[aria-label="Included 1"]').fill("All floors");
    await page.locator('[data-testid="pl-save"]').click();
    await sleep(700);
    check("rnr plans: new plan saved (₹11,000)", st.gym.plans.some((p) => p.name === "Half-yearly" && p.price === 11000 && p.includes.join() === "All floors"));
    check("rnr plans: back to the list with 6", (await count(page, '[data-testid="gp-plan-row"]')) === 6);
    // Coaches
    await page.locator('[data-testid="gym-tab-coaches"]').click();
    await page.waitForSelector('[data-testid="gp-coaches"]');
    const list = await page.locator('[data-testid="gp-coaches"]').textContent();
    check("rnr coaches: list with badge, links and weekly counts", (await count(page, '[data-testid="gp-coach-row"]')) === 3 && list.includes("linked to Vikram Joshi") && list.includes("3 house lifts") && list.includes("42") && list.includes("Hidden"));
    check("axe: rnr coaches", (await axe(page)).length === 0, JSON.stringify(await axe(page)));
    await page.locator('[data-testid="gp-add-coach"]').click();
    await page.waitForSelector('[data-testid="gp-coach-form"]');
    await page.locator("#co-name").fill("Arjun Deshmukh");
    await page.locator("#co-role").selectOption("trainer");
    await page.locator("#co-years").fill("3");
    await page.locator('[data-testid="gp-coach-form"] .ed-chips button', { hasText: "Bodybuilding" }).click();
    await page.locator("#co-bio").fill("I guarantee you will lose 10 kg.");
    check("rnr coach: health-claim warning on the bio", (await count(page, '[data-testid="claim-warn"]')) === 1);
    await page.locator("#co-bio").fill("Train hard, train smart.");
    await page.locator("text=+ Add a rate").click();
    await page.locator('[aria-label="Rate 1: what"]').fill("1 session · 60 min");
    await page.locator('[aria-label="Rate 1: price in rupees"]').fill("600");
    await page.locator('[data-testid="co-search"]').fill("Asha");
    await page.waitForSelector('[data-testid="gp-coach-form"] .chip-row .chip', { timeout: 5000 }).catch(() => {});
    await page.locator('[data-testid="gp-coach-form"] .chip-row .chip').first().click();
    check("rnr coach: account linked", (await count(page, '[data-testid="co-linked"]')) === 1);
    await page.locator('[data-testid="co-house"]').selectOption("Meera");
    await page.locator('[data-testid="co-save"]').click();
    await sleep(300);
    check("rnr coach: needs the 'they said OK' tick", ((await page.locator('[data-testid="gp-coach-form"] .field-error').textContent().catch(() => "")) || "").includes("said OK") && calls(st, "admin_save_gym_coach").length === 0);
    await page.locator('[data-testid="co-consent"]').check();
    await page.locator('[data-testid="co-save"]').click();
    await sleep(800);
    const saved = calls(st, "admin_save_gym_coach").pop() || "";
    check("rnr coach: saved with rates, account and house lifts", saved.includes('"name":"Arjun Deshmukh"') && saved.includes('"rates":[{"label":"1 session · 60 min","price":600}]') && saved.includes('"uid":"u1"') && saved.includes('"house_name":"Meera"') && saved.includes('"specialties":["Bodybuilding"]'), saved);
    check("rnr coach: back to the list with 4", (await count(page, '[data-testid="gp-coach-row"]')) === 4);
    check("no page errors (rnr)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/rnr?s=gym", (s) => (s.profile.is_staff = true, s));
    await page.waitForSelector('[data-testid="gym-tabs"]', { timeout: 10000 });
    await page.locator('[data-testid="gym-tab-coaches"]').click();
    await page.waitForSelector('[data-testid="needs-0020"]', { timeout: 6000 }).catch(() => {});
    check("rnr: before 0020 -> 'run database update 0020'", (await count(page, '[data-testid="needs-0020"]')) === 1);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "/gym", (s) => s);
    await page.waitForSelector('[data-testid="gy-off"]', { timeout: 10000 }).catch(() => {});
    check("/gym before 0020 -> 'on its way', no crash", (await count(page, '[data-testid="gy-off"]')) === 1);
    await ctx.close();
  }

  // 8. phone widths: nothing spills sideways
  for (const w of [320, 390]) {
    for (const url of ["/gym", "/gym/coach/vikram-joshi"]) {
      const { ctx, page } = await open(browser, url, gym(), w);
      await sleep(800);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${w}px ${url}: no sideways scroll`, over <= 0, String(over));
      await ctx.close();
    }
  }

  for (const t of ["page", "photos", "amenities", "plans", "coaches"]) {
    const { ctx, page } = await open(browser, "/rnr?s=gym", gym({ staff: true }), 360);
    await page.waitForSelector('[data-testid="gym-tabs"]', { timeout: 10000 });
    await page.locator(`[data-testid="gym-tab-${t}"]`).click();
    await sleep(700);
    if (t === "coaches") { await page.locator('[aria-label="Edit Vikram Joshi"]').click(); await sleep(400); }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`360px rnr ${t}: no sideways scroll`, over <= 0, String(over));
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
})();
