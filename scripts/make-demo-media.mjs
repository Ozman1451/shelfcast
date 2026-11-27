// Renders demo product photos (SVG studio shots) with Chrome, then builds a product video per product with ffmpeg.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = join(dirname(fileURLToPath(import.meta.url)), "demo-media");
const PRODUCTS = { bag: ["front", "back", "left", "detail"], earrings: ["front", "detail", "lifestyle"], attar: ["front", "back", "detail"], candle: ["front", "left", "detail"] };
const SKIP = process.argv.includes("--videos-only");
const b = SKIP ? null : await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = SKIP ? null : await b.newPage({ viewport: { width: 1200, height: 1200 } });
for (const [prod, angles] of Object.entries(SKIP ? {} : PRODUCTS)) {
  for (const a of angles) {
    await p.goto(pathToFileURL(join(HERE, "studio.html")).href + `?p=${prod}&a=${a}`);
    await p.screenshot({ path: join(HERE, `${prod}-${a}.jpg`), type: "jpeg", quality: 86 });
  }
}
await b?.close();
const TITLES = { bag: "Hand-stitched Leather Tote", earrings: "Silver Jhumka Earrings", attar: "Oud & Rose Attar", candle: "Sandalwood Soy Candle" };
for (const [prod, angles] of Object.entries(PRODUCTS)) {
  const inputs = angles.flatMap((a) => ["-i", join(HERE, `${prod}-${a}.jpg`)]);
  const n = angles.length;
  const parts = angles.map((_, i) => `[${i}:v]scale=1280:1280,zoompan=z='min(zoom+0.0012,1.12)':d=96:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30,setsar=1,format=yuv420p[v${i}]`);
  let chain = "[v0]", fades = [];
  for (let i = 1; i < n; i++) {
    const out = i === n - 1 ? "[vx]" : `[x${i}]`;
    fades.push(`${chain}[v${i}]xfade=transition=fade:duration=0.5:offset=${(i * 2.7).toFixed(1)}${out}`);
    chain = out;
  }
  const title = TITLES[prod].replace(/&/g, "and").replace(/'/g, "");
  const filter = [...parts, ...fades, `${n > 1 ? "[vx]" : "[v0]"}drawbox=x=0:y=600:w=1280:h=120:color=black@0.45:t=fill,drawtext=text='${title}':fontcolor=white:fontsize=44:x=60:y=630,drawtext=text='Noor and Co. · Order on WhatsApp':fontcolor=0xffb547:fontsize=26:x=62:y=684[out]`].join(";");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-map", "[out]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-movflags", "+faststart", join(HERE, `${prod}.mp4`)]);
  console.log("video", prod);
}
