// End-to-end smoke test in a real browser: register → product → upload video → schedule "publish now" → published,
// then demo account pages + an engine job with a node killed from the dashboard. Screenshots → docs/screens/ (gitignored).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = "docs/screens"; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
const step = (m) => console.log("✓", m);

await p.goto(BASE); await shot("01-landing"); step("landing");
const email = `e2e${Date.now()}@test.dev`;
await p.goto(`${BASE}/register`);
await p.fill("#name", "Test Seller"); await p.fill("#shopName", "Test Shop"); await p.fill("#email", email); await p.fill("#password", "password123");
await p.click("button:has-text('Create account')"); await p.waitForURL(`${BASE}/app`); step("register → dashboard");

await p.goto(`${BASE}/api/youtube/connect`); await p.waitForURL(/settings/); step("connect (demo) channel");

await p.goto(`${BASE}/app/products/new`);
await p.fill("#name", "E2E Leather Tote"); await p.fill("#price", "Rs 5,000"); await p.fill("#description", "Test product"); await p.fill("#tags", "leather, test");
await p.setInputFiles("input[type=file]", ["scripts/demo-media/bag-front.jpg", "scripts/demo-media/bag-back.jpg"]);
await p.waitForSelector("button:has-text('Create product'):not([disabled])", { timeout: 20000 });
await p.click("button:has-text('Create product')"); await p.waitForURL(/\/app\/products\/c/); step("product with 2 angle photos");

await p.goto(`${BASE}/app/videos`);
await p.setInputFiles("input[type=file][accept^=video]", "scripts/demo-media/bag.mp4");
await p.selectOption("select >> nth=0", { label: "E2E Leather Tote" });
await p.click("button:has-text('Upload to library')");
await p.waitForSelector("a[href^='/app/posts/new']", { timeout: 30000 }); await p.waitForTimeout(800); step("video uploaded");
await p.click("a[href^='/app/posts/new'] >> nth=0"); await p.waitForURL(/posts\/new/);
step("schedule form pre-filled: " + (await p.inputValue("input[name=title]")));
await p.click("button:has-text('Publish now')"); await p.waitForURL(/\/app\/posts\/c/);
await p.waitForSelector("text=Published", { timeout: 60000 }); await p.waitForSelector("a[href*='youtube.com/watch']", { timeout: 10000 });
step("auto-published: " + (await p.textContent("a[href*='youtube.com/watch']")).trim());

// demo account tour
await ctx.clearCookies();
await p.goto(`${BASE}/login`); await p.fill("#email", "demo@shelfcast.app"); await p.fill("#password", "demo1234");
await p.click("button:has-text('Log in')"); await p.waitForURL(`${BASE}/app`); await shot("02-dashboard"); step("demo login");
for (const [path, name] of [["/app/products", "03-products"], ["/app/videos", "04-videos"], ["/app/posts", "05-schedule"], ["/app/analytics", "07-analytics"], ["/app/settings", "09-settings"]]) {
  await p.goto(BASE + path); await p.waitForLoadState("networkidle"); await shot(name); step(path);
}
await p.goto(`${BASE}/app/posts?tab=published`); await p.click("a[href^='/app/posts/c'] >> nth=0"); await p.waitForLoadState("networkidle"); await shot("06-post"); step("post detail");
await p.goto(`${BASE}/app/videos`); await p.click("a[href^='/app/posts/new'] >> nth=0"); await p.waitForLoadState("networkidle"); await shot("08-schedule-form"); step("schedule form with best-time suggestion: " + ((await p.locator("text=Best time").count()) > 0));

await p.goto(`${BASE}/app/engine`); await p.waitForSelector("text=Run MapReduce job");
await p.click("button:has-text('Run MapReduce job')");
await p.waitForSelector("button:has-text('Kill node')", { timeout: 20000 }); await p.waitForTimeout(2500);
await p.click("button:has-text('Kill node') >> nth=2"); step("killed node-2 from dashboard");
await p.waitForTimeout(3500); await shot("10-engine-running");
await p.waitForSelector("text=verified against ingest checksums", { timeout: 90000 }); await p.waitForTimeout(1500); await shot("11-engine-done"); step("engine job verified after node kill");
console.log(errors.length ? "page errors:\n" + errors.join("\n") : "no page errors");
await b.close();
