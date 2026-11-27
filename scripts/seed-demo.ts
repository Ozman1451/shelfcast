/**
 * Demo seller account: Noor & Co. (login demo@shelfcast.app / demo1234).
 * Products with multi-angle photos, a video library, and posts in every state.
 * Idempotent: re-running wipes and recreates the demo account.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { ImageAngle, PostStatus } from "@prisma/client";
import { prisma } from "../src/lib/db";
import { newKey, putBuffer } from "../src/lib/storage";
import { buildDescription, buildTitle } from "../src/lib/templates";

const MEDIA = path.join(__dirname, "demo-media");
const EMAIL = "demo@shelfcast.app";
const H = 3600_000;

const PRODUCTS = [
  { slug: "bag", name: "Hand-stitched Leather Tote", price: "Rs 8,900", category: "Bags", tags: ["leather bag", "handmade", "tote", "gift"], angles: ["FRONT", "BACK", "LEFT", "DETAIL"],
    description: "Full-grain cow leather, hand-stitched in Lahore. Fits a 14\" laptop, inner zip pocket, brass press-stud.\nColours: tan, chocolate, black." },
  { slug: "earrings", name: "Silver Jhumka Earrings", price: "Rs 3,450", category: "Jewelry", tags: ["jewelry", "earrings", "silver", "bridal"], angles: ["FRONT", "DETAIL", "LIFESTYLE"],
    description: "925 sterling silver jhumkas with ruby-pink stones and 9 hanging beads. Lightweight for all-day wear. Comes in a gift box." },
  { slug: "attar", name: "Oud & Rose Attar", price: "Rs 2,200", category: "Fragrance", tags: ["attar", "perfume", "eid collection", "gift"], angles: ["FRONT", "BACK", "DETAIL"],
    description: "Alcohol-free attar, 12 ml. Warm oud with Taifi rose; lasts 8+ hours on skin." },
  { slug: "candle", name: "Sandalwood Soy Candle", price: "Rs 1,800", category: "Home decor", tags: ["candles", "home decor", "handmade", "organic"], angles: ["FRONT", "LEFT", "DETAIL"],
    description: "Hand-poured soy wax in a reusable glass jar. Sandalwood & vanilla, 40-hour burn." },
];

async function upload(file: string, userId: string, kind: "images" | "videos", type: string) {
  const key = newKey(userId, kind, file);
  await putBuffer(key, await fs.readFile(path.join(MEDIA, file)), type);
  return key;
}

async function main() {
  await prisma.user.deleteMany({ where: { email: EMAIL } });
  const user = await prisma.user.create({
    data: {
      email: EMAIL, name: "Ayesha Noor", shopName: "Noor & Co.", passwordHash: await bcrypt.hash("demo1234", 10),
      shopUrl: "https://instagram.com/noorandco", whatsapp: "+92 300 1234567", defaultCta: "Order now: DM us or tap the link below 👇", timezone: "Asia/Karachi",
    },
  });
  const channel = await prisma.youTubeChannel.create({ data: { userId: user.id, channelId: "UC_demo_channel", title: "Noor & Co. (demo channel)", isDemo: true } });

  const products = [];
  for (const p of PRODUCTS) {
    const images = [];
    for (const [i, a] of p.angles.entries()) {
      const file = `${p.slug}-${a === "LIFESTYLE" ? "lifestyle" : a.toLowerCase()}.jpg`;
      images.push({ storageKey: await upload(file, user.id, "images", "image/jpeg"), angle: a as ImageAngle, order: i });
    }
    const { slug, angles, ...data } = p;
    void angles;
    products.push({ slug, ...(await prisma.product.create({ data: { ...data, userId: user.id, shopLink: `https://noorandco.pk/products/${slug}`, images: { create: images } } })) });
  }

  const VIDEOS = [
    { slug: "bag", title: "Leather tote: 360° showcase", folder: "Evergreen" },
    { slug: "earrings", title: "Silver jhumkas: close-up", folder: "Eid collection" },
    { slug: "attar", title: "Oud & Rose attar: unboxing", folder: "Eid collection" },
    { slug: "candle", title: "Sandalwood candle: cozy evening", folder: "Evergreen" },
    { slug: "attar", title: "Eid gift set teaser", folder: "Eid collection" },
    { slug: "bag", title: "Tote: what fits inside", folder: "Evergreen" },
    { slug: "earrings", title: "Jhumkas: bridal styling", folder: "Eid collection" },
  ];
  const videos = [];
  for (const v of VIDEOS) {
    const prod = products.find((p) => p.slug === v.slug)!;
    const buf = await fs.stat(path.join(MEDIA, `${v.slug}.mp4`));
    videos.push(await prisma.video.create({
      data: { userId: user.id, productId: prod.id, title: v.title, folder: v.folder, fileName: `${v.slug}.mp4`, contentType: "video/mp4", sizeBytes: BigInt(buf.size), durationSec: v.slug === "bag" ? 11.3 : 8.6, storageKey: await upload(`${v.slug}.mp4`, user.id, "videos", "video/mp4") },
    }));
  }

  const now = Date.now();
  const at = (days: number, hour: number) => {
    // a local (PKT, UTC+5) wall-clock time `days` from today
    const d = new Date(now + 5 * H);
    d.setUTCHours(hour, 0, 0, 0);
    return new Date(d.getTime() + days * 24 * H - 5 * H);
  };
  const PLAN: { v: number; status: PostStatus; when: Date; err?: string; peak?: number }[] = [
    { v: 0, status: "PUBLISHED", when: at(-9, 20), peak: 2400 },
    { v: 1, status: "PUBLISHED", when: at(-6, 21), peak: 3900 },
    { v: 2, status: "PUBLISHED", when: at(-3, 19), peak: 5200 },
    { v: 3, status: "PUBLISHED", when: at(-1, 13), peak: 900 },
    { v: 4, status: "SCHEDULED", when: at(1, 21) },
    { v: 5, status: "SCHEDULED", when: at(3, 20) },
    { v: 6, status: "FAILED", when: at(-2, 22), err: "YouTube daily upload quota reached. ShelfCast will retry later." },
  ];
  for (const [i, p] of PLAN.entries()) {
    const video = videos[p.v];
    const product = products.find((x) => x.id === video.productId)!;
    const published = p.status === "PUBLISHED";
    const ytId = `demo${(0xa1b2c3 + i * 7919).toString(16)}`;
    const post = await prisma.scheduledPost.create({
      data: {
        userId: user.id, videoId: video.id, channelId: channel.id, title: buildTitle(product, video.title), description: buildDescription(product, user),
        tags: [...product.tags, "noor and co"], privacy: "public", categoryId: "26", publishAt: p.when, status: p.status,
        attempts: published ? 1 : p.status === "FAILED" ? 3 : 0, lastError: p.err ?? null, progress: published ? 100 : 0,
        youtubeVideoId: published ? ytId : null, youtubeUrl: published ? `https://www.youtube.com/watch?v=${ytId}` : null, publishedAt: published ? new Date(p.when.getTime() + 40_000) : null,
        createdAt: new Date(p.when.getTime() - 3 * 24 * H),
      },
    });
    const logs: { message: string; level: string; createdAt: Date }[] = [{ message: `Scheduled for ${p.when.toISOString()}`, level: "info", createdAt: new Date(p.when.getTime() - 3 * 24 * H) }];
    if (published) {
      logs.push({ message: "Upload started (attempt 1/3)", level: "info", createdAt: new Date(p.when.getTime() + 2_000) });
      logs.push({ message: `Uploaded to YouTube as ${ytId} (public)`, level: "info", createdAt: new Date(p.when.getTime() + 38_000) });
      logs.push({ message: `Published: https://www.youtube.com/watch?v=${ytId}`, level: "success", createdAt: new Date(p.when.getTime() + 40_000) });
      // hourly stats history with a realistic launch curve
      const hours = Math.floor((now - p.when.getTime()) / H);
      const pts = [];
      for (let h = 0; h <= hours; h += Math.max(1, Math.floor(hours / 40))) {
        const views = Math.round(p.peak! * (1 - Math.exp(-h / 22)));
        pts.push({ postId: post.id, views, likes: Math.round(views * 0.046), comments: Math.round(views * 0.006), fetchedAt: new Date(p.when.getTime() + h * H) });
      }
      await prisma.videoStats.createMany({ data: pts });
    }
    if (p.status === "FAILED") {
      for (let a = 1; a <= 3; a++) logs.push({ message: a < 3 ? `${p.err} Retrying in ${2 ** a} min.` : `Failed: ${p.err}`, level: "error", createdAt: new Date(p.when.getTime() + (a * 3 - 2) * 60_000) });
    }
    await prisma.postLog.createMany({ data: logs.map((l) => ({ ...l, postId: post.id })) });
  }
  // one draft, so every state is visible
  await prisma.scheduledPost.create({
    data: { userId: user.id, videoId: videos[5].id, channelId: channel.id, title: "Tote bag: what fits inside? (draft)", description: buildDescription(products[0], user), tags: products[0].tags, publishAt: at(5, 20), status: "DRAFT" },
  });
  console.log(`demo seller ready: ${EMAIL} / demo1234 · ${products.length} products · ${videos.length} videos · ${PLAN.length + 1} posts`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
