import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { userIdOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

type NN = { replication: number; blockBytes: number; disks: number; blocks: { id: number; replicas: number[]; records: number; bytes: number; source: string }[] };

export async function GET() {
  if (!(await userIdOrNull())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let dfs: NN | null = null;
  try { dfs = JSON.parse(await fs.readFile(path.resolve(process.cwd(), "engine-data/namenode.json"), "utf8")); } catch {}
  const [job, history, bench] = await Promise.all([
    prisma.engineJob.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.engineJob.findMany({ orderBy: { createdAt: "desc" }, take: 12, select: { id: true, status: true, nodes: true, failNode: true, trigger: true, createdAt: true, summary: true, error: true } }),
    prisma.benchRun.findMany({ orderBy: { nodes: "asc" } }),
  ]);
  return NextResponse.json({
    job, history,
    bench: bench.map((b) => ({ ...b, bytes: Number(b.bytes) })),
    dfs: dfs && { replication: dfs.replication, blockMB: dfs.blockBytes / 1048576, disks: dfs.disks, records: dfs.blocks.reduce((a, b) => a + b.records, 0), bytes: dfs.blocks.reduce((a, b) => a + b.bytes, 0), blocks: dfs.blocks.map((b) => ({ id: b.id, replicas: b.replicas, records: b.records, source: b.source })) },
  });
}
