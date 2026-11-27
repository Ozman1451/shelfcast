/** Glue between the engine and the app database: queued jobs, live ingest, result commit, nightly run. */
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/db";
import { runJob, type ClusterState } from "./coordinator";
import { readNameNode, writeNameNode, format, BlockWriter } from "./dfs";
import type { Vec } from "./jobs";

type Log = (...a: unknown[]) => void;

/** Append real stats deltas (VideoStats snapshots) from the app DB to ShelfDFS as new blocks. */
export async function liveIngest(log: Log) {
  let nn = await readNameNode();
  if (!nn) nn = await format(Number(process.env.ENGINE_REPLICATION ?? 2), 16 * 1024 * 1024);
  const since = nn.lastLiveIngestAt ? new Date(nn.lastLiveIngestAt) : new Date(0);
  const posts = await prisma.scheduledPost.findMany({
    where: { status: "PUBLISHED", publishedAt: { not: null } },
    include: { video: { select: { productId: true } }, stats: { orderBy: { fetchedAt: "asc" } } },
  });
  const w = new BlockWriter(nn, "live");
  let n = 0;
  for (const p of posts) {
    const pub = p.publishedAt!;
    const local = new Date(pub.getTime() + 5 * 3600_000);
    const head = `${p.userId},${p.video.productId ?? "none"},${p.id},${p.tags.map((t) => t.replace(/[,|]/g, " ")).join("|")},${local.getUTCDay()},${local.getUTCHours()}`;
    if (pub > since) { await w.write(`P,${Math.floor(pub.getTime() / 1000)},${head},0,0,0`, 0, 0, 0, 1); n++; }
    let prev = { views: 0, likes: 0, comments: 0 };
    for (const s of p.stats) {
      const d = { views: Math.max(0, s.views - prev.views), likes: Math.max(0, s.likes - prev.likes), comments: Math.max(0, s.comments - prev.comments) };
      prev = s;
      if (s.fetchedAt <= since || !(d.views || d.likes || d.comments)) continue;
      await w.write(`S,${Math.floor(s.fetchedAt.getTime() / 1000)},${head},${d.views},${d.likes},${d.comments}`, d.views, d.likes, d.comments, 0);
      n++;
    }
  }
  nn.lastLiveIngestAt = new Date().toISOString();
  await w.close();
  await writeNameNode(nn);
  if (n) log(`live ingest: ${n} event(s) from the app database → ShelfDFS`);
  return n;
}

/** Replace the insight tables with the job output. */
export async function commitResults(results: Map<string, Vec>) {
  const daily: Prisma.DailyStatCreateManyInput[] = [];
  const tag: Prisma.TagStatCreateManyInput[] = [];
  const hour: Prisma.HourStatCreateManyInput[] = [];
  for (const [k, v] of results) {
    const f = k.split("|");
    if (f[0] === "D") daily.push({ sellerId: f[1], productId: f[2], day: f[3], views: v[0], likes: v[1], comments: v[2] });
    else if (f[0] === "T") tag.push({ sellerId: f[1], tag: f[2], views: v[0], likes: v[1], posts: v[3] });
    else if (f[0] === "H") hour.push({ sellerId: f[1], dow: +f[2], hour: +f[3], views: v[0], posts: v[3] });
  }
  const chunks = <T,>(a: T[], n = 5000) => [...Array(Math.ceil(a.length / n))].map((_, i) => a.slice(i * n, (i + 1) * n));
  await prisma.$transaction(async (tx) => {
    await tx.dailyStat.deleteMany();
    await tx.tagStat.deleteMany();
    await tx.hourStat.deleteMany();
    for (const c of chunks(daily)) await tx.dailyStat.createMany({ data: c });
    for (const c of chunks(tag)) await tx.tagStat.createMany({ data: c });
    for (const c of chunks(hour)) await tx.hourStat.createMany({ data: c });
  }, { timeout: 120_000 });
  return { daily: daily.length, tag: tag.length, hour: hour.length };
}

export async function executeJob(jobId: string, log: Log) {
  const job = await prisma.engineJob.findUniqueOrThrow({ where: { id: jobId } });
  const seenKills = new Set<number>();
  let lastWrite = 0;
  try {
    await liveIngest(log);
    const { results, summary } = await runJob({
      jobId, nodes: job.nodes, failNode: job.failNode,
      pollKills: async () => {
        const j = await prisma.engineJob.findUnique({ where: { id: jobId }, select: { killNodes: true } });
        const fresh = (j?.killNodes ?? []).filter((k) => !seenKills.has(k));
        fresh.forEach((k) => seenKills.add(k));
        return fresh;
      },
      onState: async (s: ClusterState) => {
        if (Date.now() - lastWrite < 400 && s.phase !== "done") return;
        lastWrite = Date.now();
        await prisma.engineJob.update({ where: { id: jobId }, data: { state: s as unknown as Prisma.InputJsonValue } });
      },
    });
    const written = await commitResults(results);
    await prisma.engineJob.update({ where: { id: jobId }, data: { status: "SUCCEEDED", finishedAt: new Date(), summary: { ...summary, written } as unknown as Prisma.InputJsonValue } });
    log(`engine job ${jobId}: ${summary.records.toLocaleString()} records in ${summary.totalSeconds.toFixed(1)}s on ${summary.nodes} nodes · verified=${summary.verified}`);
  } catch (e) {
    await prisma.engineJob.update({ where: { id: jobId }, data: { status: "FAILED", finishedAt: new Date(), error: (e as Error).message } });
    log(`engine job ${jobId} failed: ${(e as Error).message}`);
  }
}

export async function runQueuedEngineJobs(log: Log) {
  const job = await prisma.engineJob.findFirst({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" } });
  if (!job) return;
  const claimed = await prisma.engineJob.updateMany({ where: { id: job.id, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date() } });
  if (claimed.count) await executeJob(job.id, log);
}

/** Once a day at ENGINE_NIGHTLY_HOUR (server time), queue a job. */
export async function queueNightlyJob(log: Log) {
  const hour = Number(process.env.ENGINE_NIGHTLY_HOUR ?? 2);
  const now = new Date();
  if (now.getHours() !== hour) return;
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  if (await prisma.engineJob.findFirst({ where: { trigger: "nightly", createdAt: { gte: today } } })) return;
  await prisma.engineJob.create({ data: { trigger: "nightly", nodes: Number(process.env.ENGINE_NODES ?? 4) } });
  log("queued nightly engine job");
}
