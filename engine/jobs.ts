/**
 * The analytics jobs. Input record (one CSV line per event):
 *
 *   type,ts,sellerId,productId,postId,tags,pubDow,pubHour,views,likes,comments
 *   type = P (a video was published) | S (a stats delta for a published video)
 *
 * Three jobs run fused in one pass over the data (one map reads each block once
 * and emits keys for all three). Every value is a vector [views, likes, comments, posts];
 * the reducer (and the combiner, since summing is associative) adds the vectors.
 *
 *   D|seller|product|day   → views per product per day      → DailyStat
 *   T|seller|tag           → views + posts per tag          → TagStat
 *   H|seller|dow|hour      → views per post by publish slot → HourStat
 */
export type Vec = [number, number, number, number];
export type Emit = (key: string, v0: number, v1: number, v2: number, v3: number) => void;

export function mapLine(line: string, emit: Emit) {
  if (!line) return;
  const f = line.split(",");
  if (f.length < 11) return;
  const type = f[0];
  const seller = f[2];
  const views = +f[8], likes = +f[9], comments = +f[10];
  const posts = type === "P" ? 1 : 0;
  const day = new Date(+f[1] * 1000).toISOString().slice(0, 10);
  emit(`D|${seller}|${f[3]}|${day}`, views, likes, comments, 0);
  const tags = f[5] ? f[5].split("|") : [];
  for (const t of tags) emit(`T|${seller}|${t}`, views, likes, 0, posts);
  emit(`H|${seller}|${f[6]}|${f[7]}`, views, 0, 0, posts);
}

/** In-memory combiner: aggregates map output before it is written for the shuffle. */
export function combiner() {
  const m = new Map<string, Vec>();
  const emit: Emit = (k, a, b, c, d) => {
    const v = m.get(k);
    if (v) { v[0] += a; v[1] += b; v[2] += c; v[3] += d; }
    else m.set(k, [a, b, c, d]);
  };
  return { m, emit };
}

export function reduceInto(target: Map<string, Vec>, entries: [string, Vec][]) {
  for (const [k, [a, b, c, d]] of entries) {
    const v = target.get(k);
    if (v) { v[0] += a; v[1] += b; v[2] += c; v[3] += d; }
    else target.set(k, [a, b, c, d]);
  }
}

/** FNV-1a: decides which reducer (partition) owns a key during the shuffle. */
export function partitionOf(key: string, partitions: number) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % partitions;
}
