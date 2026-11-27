/**
 * ShelfCast background worker.
 *  1. Publisher: claims due ScheduledPosts atomically and uploads them R2 → YouTube.
 *  2. Stats refresher: pulls views/likes/comments for published videos.
 *  3. Engine runner: executes queued MapReduce jobs (and a nightly one).
 *
 * Flags: --once (single tick, then exit) · --stats-now · --engine-now
 */
import { prisma } from "../src/lib/db";
import { getObjectStream } from "../src/lib/storage";
import { uploadVideo, setThumbnail, fetchStats, isMock } from "../src/lib/youtube";
import { runQueuedEngineJobs, queueNightlyJob } from "../engine/runner";

const POLL_MS = Number(process.env.WORKER_POLL_SECONDS ?? 5) * 1000;
const STATS_MS = Number(process.env.STATS_REFRESH_MINUTES ?? 60) * 60_000;
const MAX_ATTEMPTS = 3;
const args = new Set(process.argv.slice(2));

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

async function postLog(postId: string, message: string, level: "info" | "error" | "success" = "info") {
  await prisma.postLog.create({ data: { postId, message, level } }).catch(() => undefined);
}

/** Atomic claim: FOR UPDATE SKIP LOCKED means two workers never take the same post. */
async function claimDue(limit = 2): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "ScheduledPost" SET status = 'PENDING', attempts = attempts + 1, "updatedAt" = now()
    WHERE id IN (
      SELECT id FROM "ScheduledPost"
      WHERE status = 'SCHEDULED' AND "publishAt" <= now() AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= now())
      ORDER BY "publishAt" LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    ) RETURNING id`;
  return rows.map((r) => r.id);
}

function humanError(e: unknown): { msg: string; retry: boolean } {
  const err = e as { message?: string; code?: number | string; response?: { data?: { error?: { message?: string; errors?: { reason?: string }[] } | string } } };
  const data = err.response?.data?.error;
  const reason = typeof data === "object" ? data?.errors?.[0]?.reason : undefined;
  const raw = (typeof data === "object" ? data?.message : data) ?? err.message ?? String(e);
  if (raw.includes("invalid_grant") || reason === "authError" || err.code === 401) return { msg: "YouTube access was revoked or expired. Reconnect your channel in Settings.", retry: false };
  if (reason === "quotaExceeded" || reason === "uploadLimitExceeded") return { msg: "YouTube daily upload quota reached. ShelfCast will retry later.", retry: true };
  if (reason === "forbidden" || err.code === 403) return { msg: `YouTube refused the upload: ${raw}`, retry: false };
  if (/NoSuchKey|ENOENT/.test(raw)) return { msg: "The video file is missing from storage.", retry: false };
  return { msg: raw.slice(0, 500), retry: true };
}

async function publish(postId: string) {
  const post = await prisma.scheduledPost.findUnique({ where: { id: postId }, include: { video: true, channel: true } });
  if (!post) return;
  log(`publish ${post.id} "${post.title}" attempt ${post.attempts}`);
  await prisma.scheduledPost.update({ where: { id: post.id }, data: { status: "UPLOADING", progress: 0 } });
  await postLog(post.id, `Upload started (attempt ${post.attempts}/${MAX_ATTEMPTS})`);
  try {
    const { stream, size } = await getObjectStream(post.video.storageKey);
    let lastPct = -1;
    const res = await uploadVideo({
      channel: post.channel, stream, size: size || Number(post.video.sizeBytes),
      title: post.title, description: post.description, tags: post.tags, privacy: post.privacy,
      categoryId: post.categoryId, madeForKids: post.madeForKids,
      onProgress: (pct) => {
        if (pct - lastPct < 5) return;
        lastPct = pct;
        prisma.scheduledPost.update({ where: { id: post.id }, data: { progress: pct } }).catch(() => undefined);
      },
    });
    await postLog(post.id, `Uploaded to YouTube as ${res.videoId} (${res.privacy})`);
    if (post.thumbnailKey) {
      try {
        const t = await getObjectStream(post.thumbnailKey);
        await setThumbnail(post.channel, res.videoId, t.stream, post.thumbnailKey.endsWith(".png") ? "image/png" : "image/jpeg");
        await postLog(post.id, "Custom thumbnail set");
      } catch (e) {
        await postLog(post.id, `Thumbnail skipped: ${humanError(e).msg} (custom thumbnails need a phone-verified channel)`, "error");
      }
    }
    await prisma.scheduledPost.update({
      where: { id: post.id },
      data: { status: "PUBLISHED", progress: 100, youtubeVideoId: res.videoId, youtubeUrl: res.url, publishedAt: new Date(), lastError: null },
    });
    await prisma.videoStats.create({ data: { postId: post.id, views: 0, likes: 0, comments: 0 } });
    await postLog(post.id, `Published: ${res.url}`, "success");
    log(`published ${post.id} → ${res.url}`);
  } catch (e) {
    const { msg, retry } = humanError(e);
    const again = retry && post.attempts < MAX_ATTEMPTS;
    const delayMin = 2 ** post.attempts; // 2, 4 min backoff
    await prisma.scheduledPost.update({
      where: { id: post.id },
      data: again
        ? { status: "SCHEDULED", lastError: msg, nextAttemptAt: new Date(Date.now() + delayMin * 60_000), progress: 0 }
        : { status: "FAILED", lastError: msg, progress: 0 },
    });
    await postLog(post.id, again ? `${msg}. Retrying in ${delayMin} min.` : `Failed: ${msg}`, "error");
    log(`failed ${post.id}: ${msg} (${again ? "will retry" : "final"})`);
  }
}

/** Recover posts left mid-upload by a crashed worker. */
async function recoverStuck() {
  const r = await prisma.scheduledPost.updateMany({
    where: { status: { in: ["PENDING", "UPLOADING"] }, updatedAt: { lt: new Date(Date.now() - 30 * 60_000) } },
    data: { status: "SCHEDULED", progress: 0 },
  });
  if (r.count) log(`recovered ${r.count} stuck post(s)`);
}

/** Demo channels: a plausible growth curve so the analytics have something to show. */
function simulated(postId: string, publishedAt: Date) {
  const h = (Date.now() - publishedAt.getTime()) / 3_600_000;
  const seed = [...postId].reduce((a, c) => a + c.charCodeAt(0), 0);
  const scale = 400 + (seed % 7) * 260;
  const views = Math.round(scale * (1 - Math.exp(-h / 30)) + h * (seed % 5));
  return { views, likes: Math.round(views * (0.035 + (seed % 3) / 100)), comments: Math.round(views * 0.004) };
}

export async function refreshStats() {
  const posts = await prisma.scheduledPost.findMany({ where: { status: "PUBLISHED", youtubeVideoId: { not: null } }, include: { channel: true } });
  const byChannel = new Map<string, typeof posts>();
  for (const p of posts) byChannel.set(p.channelId, [...(byChannel.get(p.channelId) ?? []), p]);
  let n = 0;
  for (const list of byChannel.values()) {
    const ch = list[0].channel;
    try {
      const stats = ch.isDemo || isMock() ? null : await fetchStats(ch, list.map((p) => p.youtubeVideoId!));
      for (const p of list) {
        const s = stats ? stats.get(p.youtubeVideoId!) : simulated(p.id, p.publishedAt ?? p.updatedAt);
        if (!s) continue;
        await prisma.videoStats.create({ data: { postId: p.id, ...s } });
        n++;
      }
    } catch (e) {
      log(`stats failed for channel ${ch.title}: ${humanError(e).msg}`);
    }
  }
  log(`stats refreshed for ${n} video(s)`);
}

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    let ids: string[];
    while ((ids = await claimDue()).length) await Promise.all(ids.map(publish));
    await runQueuedEngineJobs(log);
  } catch (e) {
    log("tick error", e);
  } finally {
    busy = false;
  }
}

async function main() {
  log(`worker up · poll ${POLL_MS / 1000}s · stats every ${STATS_MS / 60_000} min · youtube ${isMock() ? "DEMO" : "live"}`);
  await recoverStuck();
  if (args.has("--stats-now")) await refreshStats();
  if (args.has("--engine-now")) await prisma.engineJob.create({ data: { trigger: "cli", nodes: Number(process.env.ENGINE_NODES ?? 4), replication: Number(process.env.ENGINE_REPLICATION ?? 2) } });
  await tick();
  if (args.has("--once")) return prisma.$disconnect();
  setInterval(tick, POLL_MS);
  setInterval(() => refreshStats().catch((e) => log("stats error", e)), STATS_MS);
  setInterval(() => queueNightlyJob(log).catch((e) => log("nightly error", e)), 60_000);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
