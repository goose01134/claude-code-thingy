/* Export the LUMINOS wallpapers as 1080 x 1920 PNG files (Galaxy S4 native
   resolution) for the Android build.

   Usage:  node tools/export-wallpapers.mjs [outDir] []
   Needs:  Playwright with Chromium (npm i -D playwright && npx playwright install chromium)

   The Horizon wallpaper is live (it follows the sun), so it is exported at
   five times of day: dawn, morning, noon, dusk and night. The other
   wallpapers are static. Files are written to outDir (default: ./export). */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const page = pathToFileURL(join(here, "..", "design-system.html")).href;
const out = resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || "export");
mkdirSync(out, { recursive: true });

const HORIZON_TIMES = { dawn: "07:05", morning: "09:30", noon: "12:30", dusk: "16:40", night: "21:00" };

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await tab.goto(page);
const ids = await tab.evaluate(() => L.wallpapers.map((w) => ({ id: w.id, live: !!w.live })));

const jobs = [];
for (const w of ids) {
  if (w.live) for (const [name, hm] of Object.entries(HORIZON_TIMES)) jobs.push({ id: w.id, file: `${w.id}-${name}.png`, hm });
  else jobs.push({ id: w.id, file: `${w.id}.png`, hm: null });
}

for (const j of jobs) {
  const svg = await tab.evaluate(({ id, hm }) => {
    const d = new Date();
    if (hm) { const [H, M] = hm.split(":").map(Number); d.setHours(H, M, 0, 0); }
    return L.wallpaperSVG(id, d);
  }, j);
  await tab.setContent(`<style>html,body{margin:0;background:#000}img{display:block;width:1080px;height:1920px}</style><img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`);
  await tab.waitForFunction(() => document.images[0] && document.images[0].complete);
  await tab.screenshot({ path: join(out, j.file) });
  await tab.goto(page);
  console.log("wrote", join(out, j.file));
}
await browser.close();
