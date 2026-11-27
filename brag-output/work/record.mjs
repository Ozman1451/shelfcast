// Records real ShelfCast footage for the launch video (CDP screencast → raw/<clip>/frames + timeline.json).
// Needs: `next start` on :3000 and the worker running with WORKER_POLL_SECONDS=1 MOCK_UPLOAD_DELAY_MS=350
// (demo mode: real storage streaming, simulated YouTube call). The sidebar's "Demo mode" notice is hidden
// for the video only; every screen, number and status is the real app.
import { chromium } from "playwright";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = "http://localhost:3000";
const W = 1536, H = 864;
const only = process.argv.slice(2);

const INIT = `
addEventListener("DOMContentLoaded", () => {
  const s = document.createElement("style");
  s.textContent = \`
    #demo-cursor{position:fixed;z-index:2147483647;pointer-events:none;width:20px;height:20px;margin:-10px 0 0 -10px;
      border-radius:50%;background:rgba(255,255,255,.92);border:2px solid #ff5a5f;
      box-shadow:0 0 0 4px rgba(255,90,95,.25),0 2px 10px rgba(0,0,0,.5);transition:transform .12s ease}
    #demo-cursor.down{transform:scale(.75)}
    .demo-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:16px;height:16px;margin:-8px 0 0 -8px;
      border-radius:50%;border:3px solid #ffb547;animation:demo-rip .55s ease-out forwards}
    @keyframes demo-rip{to{transform:scale(4.2);opacity:0}}
    nextjs-portal{display:none!important}\`;
  document.head.appendChild(s);
  const c = document.createElement("div");
  c.id = "demo-cursor"; c.style.left = "${W / 2}px"; c.style.top = "${H / 2}px";
  document.body.appendChild(c);
  addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
  addEventListener("mousedown", (e) => {
    c.classList.add("down");
    const r = document.createElement("div");
    r.className = "demo-ripple"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
    document.body.appendChild(r); setTimeout(() => r.remove(), 600);
  }, true);
  addEventListener("mouseup", () => c.classList.remove("down"), true);
  const scrub = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode()); ) {
      if (n.nodeValue.includes("(demo channel)")) n.nodeValue = n.nodeValue.replace(" (demo channel)", "");
      if (n.nodeValue.includes("Demo mode: this link is simulated.") || n.nodeValue.includes("Demo mode: YouTube uploads")) n.parentElement.style.display = "none";
    }
  };
  new MutationObserver(scrub).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
});`;

const mouse = { x: W / 2, y: H / 2 };
const wait = (p, ms) => p.waitForTimeout(ms);
async function glide(p, x, y) {
  const d = Math.hypot(x - mouse.x, y - mouse.y);
  await p.mouse.move(x, y, { steps: Math.max(10, Math.min(45, Math.round(d / 18))) });
  mouse.x = x; mouse.y = y;
}
async function click(p, loc) {
  const l = typeof loc === "string" ? p.locator(loc).first() : loc;
  await l.scrollIntoViewIfNeeded();
  const b = await l.boundingBox();
  if (!b) throw new Error("no box " + loc);
  await glide(p, b.x + b.width / 2, b.y + b.height / 2);
  await wait(p, 160);
  await p.mouse.down(); await wait(p, 70); await p.mouse.up();
}
async function hoverOn(p, sel, dx = 0.5, dy = 0.5) {
  const b = await p.locator(sel).first().boundingBox();
  if (b) await glide(p, b.x + b.width * dx, b.y + b.height * dy);
}
async function smoothScroll(p, y1, ms = 1400) {
  await p.evaluate(async ([y1, ms]) => {
    const y0 = scrollY, t0 = performance.now();
    await new Promise((res) => { const f = (t) => { const k = Math.min(1, (t - t0) / ms); const e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, y0 + (y1 - y0) * e); k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
  }, [y1, ms]);
}

const CLIPS = {
  // library → Schedule → form pre-filled from the product → tap the best-time suggestion → Schedule
  async schedule(p, m) {
    await p.goto(WEB + "/app/videos", { waitUntil: "networkidle" });
    await wait(p, 1200);
    m("a");
    await wait(p, 500);
    const card = p.locator("div.rounded-2xl", { hasText: "Tote: what fits inside" }).last();
    await click(p, card.locator("a[href^='/app/posts/new']"));
    await p.waitForURL(/posts\/new/);
    await p.waitForSelector("text=Best time for your audience");
    await wait(p, 900);
    await hoverOn(p, "textarea[name=description]", 0.45, 0.3);
    await wait(p, 900);
    await click(p, "button:has-text('Best time for your audience')");
    await wait(p, 900);
    await click(p, "button[value=schedule]");
    await p.waitForURL(/\/app\/posts\/c/);
    await wait(p, 1800);
    m("b");
  },
  // a draft → Publish now → the worker uploads it → Published with the YouTube link
  async publish(p, m) {
    await p.goto(WEB + "/app/posts?tab=draft", { waitUntil: "networkidle" });
    await p.click("a[href^='/app/posts/c'] >> nth=0");
    await p.waitForSelector("button:has-text('Publish now')");
    await wait(p, 1000);
    m("a");
    await wait(p, 400);
    await click(p, "button:has-text('Publish now')");
    await p.waitForSelector("a[href*='youtube.com/watch']", { timeout: 60_000 });
    await wait(p, 600);
    await hoverOn(p, "a[href*='youtube.com/watch']", 0.5, 0.5);
    await wait(p, 1600);
    m("b");
  },
  // engine console: run on 4 nodes, kill node-2 mid-map, recovery, verified
  async engine(p, m) {
    await p.goto(WEB + "/app/engine", { waitUntil: "networkidle" });
    await wait(p, 1500);
    m("a");
    await click(p, "button:has-text('Run MapReduce job')");
    await p.waitForSelector("button:has-text('Kill node')", { timeout: 20_000 });
    await wait(p, 2600);
    await click(p, "button:has-text('Kill node') >> nth=2");
    m("k");
    await p.waitForSelector("text=verified against ingest checksums", { timeout: 120_000 });
    await wait(p, 600);
    await smoothScroll(p, 420, 1300);
    await wait(p, 1500);
    m("b");
  },
};

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
try {
  for (const [name, fn] of Object.entries(CLIPS)) {
    if (only.length && !only.includes(name)) continue;
    const OUT = join(HERE, "raw", name);
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(join(OUT, "frames"), { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.25, colorScheme: "dark" });
    await ctx.addInitScript(INIT);
    const p = await ctx.newPage();
    // log in first (not recorded)
    await p.goto(WEB + "/login");
    await p.fill("#email", "demo@shelfcast.app"); await p.fill("#password", "demo1234");
    await p.click("button:has-text('Log in')"); await p.waitForURL(WEB + "/app");
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const t0 = Date.now() / 1000;
    const frames = [], marks = {};
    const cdp = await ctx.newCDPSession(p);
    cdp.on("Page.screencastFrame", (ev) => {
      const f = `frames/${String(frames.length).padStart(6, "0")}.jpg`;
      writeFileSync(join(OUT, f), Buffer.from(ev.data, "base64"));
      frames.push({ f, t: (ev.metadata.timestamp ?? Date.now() / 1000) - t0 });
      cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080 });
    mouse.x = W / 2; mouse.y = H / 2;
    await fn(p, (k) => (marks[k] = Date.now() / 1000 - t0));
    await cdp.send("Page.stopScreencast");
    writeFileSync(join(OUT, "timeline.json"), JSON.stringify({ frames, ...marks, errors }, null, 1));
    console.log(name, "frames", frames.length, "span", (marks.b - marks.a).toFixed(2), "s", marks.k ? `kill at ${(marks.k - marks.a).toFixed(2)}s` : "", errors.length ? "errors: " + errors.join(" | ") : "");
    await ctx.close();
  }
} finally {
  await browser.close();
}
