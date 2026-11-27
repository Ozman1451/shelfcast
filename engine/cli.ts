/**
 * ShelfCast Engine CLI
 *   seed  --events 5000000 [--replication 2] [--block-mb 16]
 *   run   [--nodes 4] [--fail-node 2] [--no-commit]
 *   bench [--runs 2]
 */
import { prisma } from "../src/lib/db";
import { seed } from "./seed";
import { executeJob, runQueuedEngineJobs } from "./runner";
import { bench } from "./bench";

const [cmd, ...rest] = process.argv.slice(2);
const arg = (name: string, def?: number) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] !== undefined ? Number(rest[i + 1]) : def;
};

async function main() {
  if (cmd === "seed") {
    await seed({ events: arg("events", 5_000_000)!, replication: arg("replication", Number(process.env.ENGINE_REPLICATION ?? 2))!, blockMB: arg("block-mb", 16)! });
  } else if (cmd === "run") {
    const job = await prisma.engineJob.create({
      data: { trigger: "cli", status: "RUNNING", startedAt: new Date(), nodes: arg("nodes", Number(process.env.ENGINE_NODES ?? 4))!, failNode: arg("fail-node") ?? null },
    });
    await executeJob(job.id, console.log);
    const done = await prisma.engineJob.findUniqueOrThrow({ where: { id: job.id } });
    console.log(JSON.stringify(done.summary ?? { error: done.error }, null, 2));
  } else if (cmd === "bench") {
    console.log("benchmarking (best of N runs per size)…");
    await bench([1, 2, 4, 8], arg("runs", 2));
  } else if (cmd === "drain") {
    await runQueuedEngineJobs(console.log);
  } else {
    console.log("usage: engine/cli.ts seed|run|bench");
  }
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
