/**
 * Big-data generator: millions of realistic YouTube stats events for ~120 shops over 90 days,
 * written straight into ShelfDFS blocks (replicated). If the demo seller exists in the DB, its
 * real products and tags get a share of the events, so its Analytics page shows real insights.
 *
 * Patterns baked in (so the MapReduce output has something true to discover):
 *  - evenings (19:00–22:00) and Fri–Sun publish slots earn more views
 *  - some tags pull more views than others
 *  - each video's views decay after publishing (most in the first 48 h)
 */
import { format, BlockWriter, type NameNode } from "./dfs";
import { prisma } from "../src/lib/db";

const TAGS = [
  "handmade", "leather bag", "tote", "jewelry", "earrings", "silver", "kurta", "lawn", "embroidery", "abaya", "hijab", "sneakers",
  "watch", "perfume", "attar", "skincare", "organic", "candles", "home decor", "ceramics", "cushion", "rug", "wallet", "phone case",
  "headphones", "smartwatch", "toys", "baby", "kids wear", "bridal", "mehndi", "eid collection", "sale", "gift", "unboxing", "review",
  "pottery", "crochet", "wooden", "art print", "calligraphy", "stationery", "kitchen", "spices", "honey", "tea", "dry fruits", "fitness",
];
const TAG_BOOST: Record<string, number> = { unboxing: 1.8, bridal: 1.6, "eid collection": 1.5, sale: 1.4, perfume: 1.35, sneakers: 1.3, review: 1.25, smartwatch: 1.2, handmade: 1.15, calligraphy: 0.8, stationery: 0.75, spices: 0.7 };
const HOUR_W = [0.25, 0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.35, 0.5, 0.6, 0.7, 0.75, 0.8, 0.8, 0.75, 0.75, 0.8, 0.95, 1.1, 1.35, 1.55, 1.6, 1.3, 0.7];
const DOW_W = [1.2, 0.85, 0.9, 0.9, 0.95, 1.25, 1.3]; // Sun..Sat
const TZ_OFFSET_H = 5; // sellers' local time (PKT) for publish slots

let s = 0x9e3779b9;
const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

interface Seller { id: string; products: { id: string; tags: string[] }[]; habitHours: number[]; weight: number }

async function demoSellers(): Promise<Seller[]> {
  try {
    const users = await prisma.user.findMany({ include: { products: true } });
    return users.filter((u) => u.products.length).map((u) => ({
      id: u.id, weight: 6,
      products: u.products.map((p) => ({ id: p.id, tags: p.tags.length ? p.tags.slice(0, 6) : [pick(TAGS), pick(TAGS)] })),
      habitHours: [9, 13, 17, 20, 21, 22],
    }));
  } catch {
    return [];
  }
}

export async function seed(opts: { events: number; replication: number; blockMB: number; days?: number; log?: (m: string) => void }) {
  const log = opts.log ?? console.log;
  const t0 = Date.now();
  s = 0x9e3779b9;
  const days = opts.days ?? 90;
  const sellers: Seller[] = await demoSellers();
  for (let i = 0; i < 120; i++) {
    const nProducts = 3 + Math.floor(rnd() * 10);
    const niche = [...Array(5)].map(() => pick(TAGS));
    sellers.push({
      id: `shop_${String(i).padStart(3, "0")}`, weight: 0.3 + rnd() * 1.7,
      products: [...Array(nProducts)].map((_, j) => ({ id: `shop_${String(i).padStart(3, "0")}_p${j}`, tags: [...new Set([pick(niche), pick(niche), pick(TAGS)])] })),
      habitHours: [...Array(4)].map(() => Math.floor(rnd() * 24)),
    });
  }
  const totalW = sellers.reduce((a, x) => a + x.weight, 0);
  const EVENTS_PER_POST = 240;
  const nn: NameNode = await format(opts.replication, opts.blockMB * 1024 * 1024);
  const w = new BlockWriter(nn, "synthetic");
  const now = Math.floor(Date.now() / 1000);
  const start = now - days * 86400;
  let written = 0;

  for (let p = 0; written < opts.events; p++) {
    let r = rnd() * totalW, seller = sellers[0];
    for (const x of sellers) { r -= x.weight; if (r <= 0) { seller = x; break; } }
    const product = pick(seller.products);
    const tags = product.tags;
    // publish slot: mostly the shop's habits, sometimes random
    const hour = rnd() < 0.7 ? pick(seller.habitHours) : Math.floor(rnd() * 24);
    const dayIdx = Math.floor(rnd() * days);
    const pubLocal = start + dayIdx * 86400 + hour * 3600 + Math.floor(rnd() * 3600);
    const pubTs = pubLocal - TZ_OFFSET_H * 3600;
    const d = new Date(pubLocal * 1000);
    const dow = d.getUTCDay(), h = d.getUTCHours();
    const tagBoost = tags.reduce((a, t) => a * (TAG_BOOST[t] ?? 1), 1) ** (1 / Math.max(1, tags.length)) ;
    const quality = Math.exp(0.45 * gauss());
    const totalViews = Math.max(20, Math.round(900 * HOUR_W[h] * DOW_W[dow] * tagBoost * quality * (0.6 + seller.weight / 2)));
    const postId = `${seller.id.slice(-8)}_v${p}`;
    const tagStr = tags.map((t) => t.replace(/[,|]/g, " ")).join("|");
    const head = `${seller.id},${product.id},${postId},${tagStr},${dow},${h}`;
    await w.write(`P,${pubTs},${head},0,0,0`, 0, 0, 0, 1);
    written++;
    const n = Math.min(EVENTS_PER_POST - 1, opts.events - written);
    // views decay: event i covers time span growing geometrically after publish
    let tsCursor = pubTs;
    for (let i = 0; i < n; i++) {
      tsCursor += Math.round(300 + i * i * 12 + rnd() * 600);
      if (tsCursor > now) break;
      const share = Math.exp(-i / 45) / 45;
      const views = Math.round(totalViews * share * (0.5 + rnd()));
      const likes = Math.round(views * (0.02 + rnd() * 0.05));
      const comments = rnd() < 0.15 ? Math.round(likes * 0.2 + rnd() * 2) : 0;
      await w.write(`S,${tsCursor},${head},${views},${likes},${comments}`, views, likes, comments, 0);
      written++;
    }
    if (p % 2000 === 0 && p) log(`  … ${written.toLocaleString()} events`);
  }
  await w.close();
  const bytes = nn.blocks.reduce((a, b) => a + b.bytes, 0);
  log(`seeded ${written.toLocaleString()} events · ${nn.blocks.length} blocks × ${opts.replication} replicas · ${(bytes / 1048576).toFixed(0)} MB logical / ${((bytes * opts.replication) / 1048576).toFixed(0)} MB on disk · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return { events: written, blocks: nn.blocks.length, bytes };
}
