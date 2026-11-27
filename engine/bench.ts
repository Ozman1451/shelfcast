/** Speedup benchmark: the same job on 1, 2, 4 and 8 nodes over the same ShelfDFS data. */
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { runJob } from "./coordinator";
import { readNameNode } from "./dfs";
import { prisma } from "../src/lib/db";

export const RESULTS = path.resolve(process.cwd(), "engine/bench/results.json");

export async function bench(nodeCounts = [1, 2, 4, 8], runs = 2) {
  const nn = await readNameNode();
  if (!nn) throw new Error("ShelfDFS is empty. Run `make engine-seed` first.");
  const rows: { nodes: number; seconds: number; records: number; bytes: number; recordsPerSec: number; speedup: number; verified: boolean }[] = [];
  let base = 0;
  for (const n of nodeCounts) {
    let best = Infinity, records = 0, bytes = 0, verified = true;
    for (let r = 0; r < runs; r++) {
      const { summary } = await runJob({ jobId: `bench-${n}-${r}`, nodes: n, quiet: true });
      best = Math.min(best, summary.totalSeconds);
      records = summary.records; bytes = summary.bytes; verified &&= summary.verified;
    }
    if (!base) base = best;
    const row = { nodes: n, seconds: +best.toFixed(2), records, bytes, recordsPerSec: Math.round(records / best), speedup: +(base / best).toFixed(2), verified };
    rows.push(row);
    console.log(`  ${n} node(s): ${row.seconds}s · ${row.recordsPerSec.toLocaleString()} rec/s · speedup ×${row.speedup} · verified=${verified}`);
  }
  const out = {
    measuredAt: new Date().toISOString(), cpu: os.cpus()[0]?.model.trim(), cores: os.cpus().length, memGB: Math.round(os.totalmem() / 2 ** 30),
    blocks: nn.blocks.length, replication: nn.replication, blockMB: nn.blockBytes / 1048576, runsPerSize: runs, rows,
  };
  await fs.mkdir(path.dirname(RESULTS), { recursive: true });
  await fs.writeFile(RESULTS, JSON.stringify(out, null, 2) + "\n");
  await prisma.benchRun.deleteMany();
  await prisma.benchRun.createMany({ data: rows.map((r) => ({ nodes: r.nodes, records: r.records, bytes: BigInt(r.bytes), seconds: r.seconds, speedup: r.speedup, recordsPerSec: r.recordsPerSec })) });
  return out;
}
