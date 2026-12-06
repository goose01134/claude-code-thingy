/* LUMINOS Web end-to-end smoke test.

   Drives the simulator the way a person would (mouse drags as finger
   swipes, the keyboard as the hardware keys) and checks the result of every
   step. Runs straight from the files (file://), so no server is needed.

   Usage:  node tools/smoke-test.mjs [--shots=DIR]
   Needs:  Playwright with Chromium (npm i -D playwright && npx playwright install chromium)
   Exit code 0 = every check passed and the page logged no errors. */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const URL_ = pathToFileURL(join(here, "..", "index.html")).href;
const shotsArg = process.argv.find((a) => a.startsWith("--shots="));
const SHOTS = shotsArg ? shotsArg.slice(8) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push("page error: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console.error: " + m.text()); });

let passed = 0, failed = 0;
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);
async function check(label, cond) {
  const ok = typeof cond === "function" ? await cond() : cond;
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  ok ? passed++ : failed++;
  return ok;
}
async function shot(name) {
  if (!SHOTS) return;
  const b = await page.locator("#screen").boundingBox();
  await page.screenshot({ path: join(SHOTS, name + ".png"), clip: b });
}
// Screen coordinates are in dp (360 x 640), like the phone.
async function pt(x, y) { const b = await page.locator("#screen").boundingBox(); const s = b.width / 360; return [b.x + x * s, b.y + y * s]; }
async function swipe(x1, y1, x2, y2, steps = 12, dur = 240) {
  const [a, b] = await pt(x1, y1), [c, d] = await pt(x2, y2);
  await page.mouse.move(a, b); await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(a + (c - a) * i / steps, b + (d - b) * i / steps); await wait(dur / steps); }
  await page.mouse.up(); await wait(600);
}
async function center(sel) { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error("not on screen: " + sel); return [b.x + b.width / 2, b.y + b.height / 2]; }
async function tap(sel, hold = 40) { const [x, y] = await center(sel); await page.mouse.move(x, y); await page.mouse.down(); await wait(hold); await page.mouse.up(); await wait(500); }
const press = async (sel) => tap(sel, 750);
const key = async (k) => { await page.keyboard.press(k); await wait(450); };
const st = () => ev(() => ({ app: L.am.current && L.am.current.id, locked: L.shell.lock.isLocked(), shade: L.shell.shade.isOpen(), recents: L.shell.recents.isOpen(), drawer: L.shell.drawer.isOpen(), fs: L.shell.fullscreen.active(), power: L.shell.power.isOpen(), dev: L.device.state }));
const visible = (sel) => ev((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; }, sel);

async function run() {
  console.log("Boot and lock screen");
  await page.goto(URL_);
  await ev(() => { localStorage.clear(); L.settings.set("skipBoot", true); });
  await page.goto(URL_); await wait(2600);
  await check("device is on and locked after start", async () => { const s = await st(); return s.dev === "on" && s.locked; });
  await shot("01-lock");
  await swipe(180, 560, 180, 200, 14, 260);
  await check("swipe up unlocks to Home", async () => { const s = await st(); return !s.locked && !s.app; });

  console.log("Every built-in app opens");
  const ids = await ev(() => L.apps.list.map((a) => a.id));
  for (const id of ids) {
    await ev((i) => L.am.launch(i), id); await wait(700);
    await check("opens: " + id, async () => (await st()).app === id && (await visible(`.window[data-app=${id}]`)));
    await key("h"); await wait(300);
  }

  console.log("Apps keep their state");
  await ev(() => L.am.launch("calculator")); await wait(600);
  await page.keyboard.type("12*3+4"); await wait(200);
  await key("h");
  await ev(() => L.am.launch("calculator")); await wait(600);
  await check("calculator keeps the expression after Home and reopen", async () => (await ev(() => document.querySelector(".window[data-app=calculator] .calc-expr").textContent)).replace(/\s/g, "").includes("12×3+4"));
  await key("h");

  console.log("Messages");
  await tap("#home .dock [data-app=messages]"); await wait(300);
  await check("dock icon opens Messages", async () => (await st()).app === "messages");
  await tap(".window[data-app=messages] .thread-row");
  await tap(".window[data-app=messages] .composer-input");
  await page.keyboard.type("Hello from the smoke test"); await key("Enter"); await wait(600);
  await check("typed message appears as a sent bubble", async () => (await ev(() => [...document.querySelectorAll(".window[data-app=messages] .bubble.me")].pop().textContent)).includes("Hello from the smoke test"));
  await shot("02-conversation");
  await key("Escape"); await key("Escape");
  await check("Back twice returns Home", async () => !(await st()).app);

  console.log("Recents, drawer, Settings");
  await key("r"); await wait(300);
  await check("menu key (R) opens Recents", async () => (await st()).recents);
  await shot("03-recents");
  await key("Escape");
  await check("Back closes Recents", async () => !(await st()).recents);
  await page.keyboard.down("h"); await wait(800); await page.keyboard.up("h"); await wait(400);
  await check("holding Home (H) opens Recents", async () => (await st()).recents);
  await key("Escape");
  await swipe(180, 450, 180, 120);
  await check("swipe up on Home opens the app drawer", async () => (await st()).drawer);
  await tap("#drawer [data-app=settings]");
  await check("drawer icon opens Settings", async () => (await st()).app === "settings");
  await tap(".window[data-app=settings] .row >> text=Display"); await wait(300);
  await tap(".window[data-app=settings] .seg button >> text=Night");
  await check("Display > Night switches the theme", async () => (await ev(() => document.getElementById("screen").dataset.theme)) === "night");
  await shot("04-display-night");
  await tap(".window[data-app=settings] .seg button >> text=Auto");
  await key("h");
  await check("Home key (H) returns Home", async () => !(await st()).app);

  console.log("Notification shade and quick settings");
  await swipe(180, 4, 180, 300);
  await check("swipe down from the top opens the shade", async () => (await st()).shade);
  await shot("05-shade");
  const wifi0 = await ev(() => L.settings.get("wifi"));
  await tap(".qs-tile");
  await check("Wi-Fi tile toggles Wi-Fi", async () => (await ev(() => L.settings.get("wifi"))) === !wifi0);
  await tap(".qs-tile");
  await press(".qs-tile"); await wait(500);
  await check("long-press on the tile opens Settings > Wi-Fi", async () => (await st()).app === "settings" && (await ev(() => [...document.querySelectorAll(".window[data-app=settings] .stack > section")].pop().querySelector(".title").textContent)) === "Wi-Fi");
  await key("h");

  console.log("Phone call");
  await tap("#home .dock [data-app=phone]");
  await page.keyboard.type("6135550100"); await key("Enter"); await wait(900);
  await check("dialling shows the in-call screen", async () => (await st()).fs && (await visible(".end-call")));
  await shot("06-in-call");
  await key("h");
  await check("Home minimises the call and shows the status-bar chip", async () => !(await st()).fs && (await visible(".call-chip")));
  await tap(".call-chip"); await wait(300);
  await check("tapping the chip returns to the call", async () => (await st()).fs);
  await tap(".end-call"); await wait(1800);
  await check("End call closes the in-call screen", async () => !(await st()).fs && !(await visible(".call-chip")));

  console.log("Clock: alarm and timer");
  await ev(() => L.am.launch("clock")); await wait(700);
  await press(".window[data-app=clock] .alarm-card");
  await tap(".menu-item >> text=Preview alarm"); await wait(500);
  await check("alarm preview rings full screen", async () => (await st()).fs && (await visible(".fs-surface.alarm-ring")));
  await shot("07-alarm");
  await tap(".fs-surface.alarm-ring .slide-track > span >> text=Dismiss");
  await check("Dismiss stops the alarm", async () => !(await st()).fs);
  await ev(() => L.timer.start(2000)); await wait(3600);
  await check("finished timer alerts full screen", async () => (await st()).fs && (await visible(".fs-surface.timer-done")));
  await tap(".fs-surface.timer-done .btn >> text=Stop");
  await check("Stop silences the timer", async () => !(await st()).fs);

  console.log("Simulated events");
  await page.click("[data-sim=call]"); await wait(900);
  await check("simulated incoming call rings", async () => (await st()).fs && (await visible(".fs-surface.incoming")));
  await shot("08-incoming");
  await tap(".fs-surface.incoming .slide-track > span >> text=Decline");
  await check("Decline ends it", async () => !(await st()).fs);
  await page.click("[data-sim=message]"); await wait(900);
  await swipe(180, 4, 180, 300);
  await tap(".notif"); await wait(400);
  await check("tapping the message notification opens Messages", async () => (await st()).app === "messages");

  console.log("Power key");
  await page.keyboard.down("p"); await wait(900); await page.keyboard.up("p"); await wait(500);
  await check("holding power (P) opens the power menu", async () => (await st()).power);
  await shot("09-power");
  await key("Escape");
  await check("Back closes the power menu", async () => !(await st()).power);
  await key("p"); await wait(500);
  await check("short press sleeps and locks", async () => { const s = await st(); return s.dev === "sleep" && s.locked; });
  await key("p"); await wait(500);
  await check("second press wakes to the lock screen", async () => { const s = await st(); return s.dev === "on" && s.locked; });
}

try { await run(); } catch (e) { failed++; console.log("  FAIL  test stopped: " + e.message); }
await browser.close();
console.log("");
if (errors.length) { console.log("Page errors:\n  " + errors.join("\n  ")); }
console.log(`${passed} passed, ${failed} failed, ${errors.length} page errors`);
process.exit(failed || errors.length ? 1 : 0);
