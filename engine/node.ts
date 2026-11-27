/**
 * A ShelfCast Engine compute node (one worker_thread = one machine in the simulated cluster).
 * It sends heartbeats, runs map tasks over blocks on its local disks, writes partitioned
 * map output to its own local scratch space, and runs reduce tasks that fetch partitions
 * from every node's scratch space (the shuffle).
 */
import { parentPort, workerData } from "node:worker_threads";
import { promises as fs } from "node:fs";
import path from "node:path";
import { mapLine, combiner, partitionOf, reduceInto, type Vec } from "./jobs";

const { id, scratch } = workerData as { id: number; scratch: string };
const port = parentPort!;
let crashed = false;

const hb = setInterval(() => !crashed && port.postMessage({ type: "hb", id, rss: process.memoryUsage().rss }), 200);

export interface MapTask { kind: "map"; taskId: string; blockFile: string; partitions: number; jobId: string }
export interface ReduceTask { kind: "reduce"; taskId: string; partition: number; inputs: string[]; jobId: string }

async function runMap(t: MapTask) {
  const text = await fs.readFile(t.blockFile, "utf8");
  const { m, emit } = combiner();
  let records = 0;
  let start = 0;
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", start)) {
    mapLine(text.slice(start, i), emit);
    start = i + 1;
    // progress doubles as a heartbeat: a busy loop would otherwise starve the heartbeat timer
    if (++records % 25000 === 0 && !crashed) port.postMessage({ type: "progress", id, taskId: t.taskId, records });
  }
  // partition the combined output for the shuffle
  const parts: [string, Vec][][] = Array.from({ length: t.partitions }, () => []);
  for (const e of m) parts[partitionOf(e[0], t.partitions)].push(e);
  const dir = path.join(scratch, "shuffle", t.jobId);
  await fs.mkdir(dir, { recursive: true });
  const outputs: string[] = [];
  let bytes = 0;
  for (let p = 0; p < parts.length; p++) {
    const f = path.join(dir, `${t.taskId}-p${p}.json`);
    const s = JSON.stringify(parts[p]);
    bytes += s.length;
    await fs.writeFile(f, s);
    outputs.push(f);
  }
  return { records, outputs, keys: m.size, bytesIn: Buffer.byteLength(text), bytesOut: bytes };
}

async function runReduce(t: ReduceTask) {
  const acc = new Map<string, Vec>();
  let bytes = 0;
  for (const f of t.inputs) {
    const s = await fs.readFile(f, "utf8"); // "network fetch" from the map node's scratch space
    bytes += s.length;
    reduceInto(acc, JSON.parse(s));
    if (!crashed) port.postMessage({ type: "hb", id, rss: process.memoryUsage().rss });
  }
  const dir = path.join(scratch, "out", t.jobId);
  await fs.mkdir(dir, { recursive: true });
  const out = path.join(dir, `part-${String(t.partition).padStart(5, "0")}.json`);
  await fs.writeFile(out, JSON.stringify([...acc]));
  return { records: acc.size, outputs: [out], keys: acc.size, bytesIn: bytes, bytesOut: 0 };
}

port.on("message", async (msg: { type: "task"; task: MapTask | ReduceTask } | { type: "crash" }) => {
  if (crashed) return;
  if (msg.type === "crash") {
    // simulate a machine failure: stop heartbeating and stop answering
    crashed = true;
    clearInterval(hb);
    return;
  }
  const t = msg.task;
  try {
    const res = t.kind === "map" ? await runMap(t) : await runReduce(t);
    if (!crashed) port.postMessage({ type: "done", id, taskId: t.taskId, ...res });
  } catch (e) {
    if (!crashed) port.postMessage({ type: "error", id, taskId: t.taskId, error: (e as Error).message });
  }
});
