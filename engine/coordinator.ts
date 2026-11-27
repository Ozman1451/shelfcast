/**
 * The coordinator (JobTracker + NameNode client) of the ShelfCast Engine.
 *
 *  1. reads block metadata from the NameNode
 *  2. starts N compute nodes (worker_threads) and watches their heartbeats
 *  3. MAP: schedules one task per block, preferring a node that holds a replica (data locality)
 *  4. SHUFFLE: map output is hash-partitioned into R = N partitions on each node's scratch disk
 *  5. REDUCE: one task per partition fetches its partition from every map output
 *  6. COMMIT: reduce output is collected and verified against the ingest checksums
 *
 * Fault tolerance: a node that misses heartbeats for 2.5 s is declared dead. Its running task,
 * and any finished map task whose output lived on its scratch disk, are re-executed on a
 * live node that holds a replica of the block. With replication ≥ 2 the job still finishes
 * with identical results.
 */
import { Worker } from "node:worker_threads";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ROOT, readNameNode, blockPath, nodeOfDisk, disksOfNode, type BlockMeta } from "./dfs";
import type { Vec } from "./jobs";
import type { MapTask, ReduceTask } from "./node";

export type NodeStatus = "starting" | "idle" | "map" | "reduce" | "dead";
export interface NodeView { id: number; status: NodeStatus; disks: number[]; task: string | null; tasksDone: number; records: number; rssMb: number; localTasks: number }
export interface TaskView { id: string; kind: "map" | "reduce"; status: "pending" | "running" | "done"; node: number | null; attempts: number; block?: number; replicas?: number[]; records: number }
export interface LogLine { t: number; level: "info" | "warn" | "error" | "ok"; msg: string }
export interface ClusterState {
  jobId: string; phase: "starting" | "map" | "reduce" | "commit" | "done" | "failed";
  nodes: NodeView[]; tasks: TaskView[]; log: LogLine[];
  records: number; totalRecords: number; bytesRead: number; bytesShuffled: number;
  remoteReads: number; rescheduled: number; deadNodes: number[]; elapsedMs: number; replication: number;
}
export interface JobSummary {
  records: number; bytes: number; blocks: number; nodes: number; replication: number;
  mapSeconds: number; reduceSeconds: number; totalSeconds: number; recordsPerSec: number;
  outputKeys: number; bytesShuffled: number; remoteReads: number; rescheduled: number; deadNodes: number[];
  verified: boolean; checks: { name: string; expected: number; actual: number }[];
}
export interface RunOptions {
  jobId: string; nodes: number; failNode?: number | null; failAt?: number;
  pollKills?: () => Promise<number[]>; onState?: (s: ClusterState) => void | Promise<void>; quiet?: boolean;
}

const HEARTBEAT_TIMEOUT = 2500;
const NODE_FILE = path.join(__dirname, "node.ts");
// worker_threads don't inherit the tsx loader: bootstrap it, then load the node module
const BOOT = `require("tsx/cjs/api").register(); require(${JSON.stringify(NODE_FILE)});`;

interface Internal { worker: Worker; view: NodeView; lastHb: number; current: Task | null }
interface Task extends TaskView { block?: number; replicas?: number[]; outputs?: string[]; partition?: number }

export async function runJob(opts: RunOptions): Promise<{ results: Map<string, Vec>; summary: JobSummary; state: ClusterState }> {
  const nn = await readNameNode();
  if (!nn || !nn.blocks.length) throw new Error("ShelfDFS is empty. Run `make engine-seed` first.");
  const N = Math.max(1, Math.min(16, opts.nodes));
  const t0 = Date.now();
  const scratchRoot = path.join(ROOT, "scratch");
  await fs.rm(path.join(scratchRoot), { recursive: true, force: true });

  const state: ClusterState = {
    jobId: opts.jobId, phase: "starting", nodes: [], tasks: [], log: [], records: 0,
    totalRecords: nn.blocks.reduce((s, b) => s + b.records, 0), bytesRead: 0, bytesShuffled: 0,
    remoteReads: 0, rescheduled: 0, deadNodes: [], elapsedMs: 0, replication: nn.replication,
  };
  const say = (msg: string, level: LogLine["level"] = "info") => {
    state.log.push({ t: Date.now() - t0, level, msg });
    if (state.log.length > 60) state.log.shift();
    if (!opts.quiet) console.log(`[engine +${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);
  };

  const blocks = new Map<number, BlockMeta>(nn.blocks.map((b) => [b.id, b]));
  const mapTasks: Task[] = nn.blocks.map((b) => ({ id: `m${String(b.id).padStart(4, "0")}`, kind: "map", status: "pending", node: null, attempts: 0, block: b.id, replicas: b.replicas, records: 0 }));
  const reduceTasks: Task[] = [...Array(N).keys()].map((p) => ({ id: `r${String(p).padStart(2, "0")}`, kind: "reduce", status: "pending", node: null, attempts: 0, partition: p, records: 0 }));
  state.tasks = [...mapTasks, ...reduceTasks];
  const results = new Map<string, Vec>();
  let tMapDone = 0;
  let failInjected = false;

  const nodes: Internal[] = [];
  let finish!: (err?: Error) => void;
  const done = new Promise<void>((res, rej) => (finish = (e) => (e ? rej(e) : res())));

  // ── spawn the cluster ──────────────────────────────────────────────
  for (let i = 0; i < N; i++) {
    const scratch = path.join(scratchRoot, `node-${i}`);
    const worker = new Worker(BOOT, { eval: true, workerData: { id: i, scratch } });
    const view: NodeView = { id: i, status: "starting", disks: disksOfNode(i, N), task: null, tasksDone: 0, records: 0, rssMb: 0, localTasks: 0 };
    const n: Internal = { worker, view, lastHb: Date.now() + 4000, current: null };
    nodes.push(n);
    worker.on("message", (m) => onMessage(n, m));
    worker.on("error", (e) => { say(`node-${i} crashed: ${e.message}`, "error"); declareDead(n); });
  }
  state.nodes = nodes.map((n) => n.view);
  say(`cluster up: ${N} node(s), ${nn.blocks.length} blocks, replication ×${nn.replication}`);

  const alive = () => nodes.filter((n) => n.view.status !== "dead");
  /** a crashed machine can't serve its disks, even before the heartbeat timeout declares it dead */
  const unreachable = new Set<number>();
  const serving = (node: number) => nodes[node].view.status !== "dead" && !unreachable.has(node);
  const holders = (t: Task) => (t.replicas ?? []).map((d) => nodeOfDisk(d, N));

  function onMessage(n: Internal, m: { type: string; [k: string]: unknown }) {
    if (n.view.status === "dead") return;
    n.lastHb = Date.now(); // any message from a node proves it is alive
    if (m.type === "hb") {
      n.view.rssMb = Math.round((m.rss as number) / 1048576);
      if (n.view.status === "starting") { n.view.status = "idle"; schedule(); }
    } else if (m.type === "progress") {
      if (n.current) n.current.records = m.records as number;
    } else if (m.type === "done") {
      const t = n.current!;
      n.current = null;
      t.status = "done";
      t.records = m.records as number;
      t.outputs = m.outputs as string[];
      n.view.tasksDone++;
      n.view.status = "idle";
      n.view.task = null;
      if (t.kind === "map") {
        n.view.records += m.records as number;
        state.records += m.records as number;
        state.bytesRead += m.bytesIn as number;
        state.bytesShuffled += m.bytesOut as number;
      } else {
        commitReduce(t).catch((e) => finish(e));
      }
      maybeInjectFailure();
      schedule();
    } else if (m.type === "error") {
      say(`task ${n.current?.id} failed on node-${n.view.id}: ${m.error}`, "error");
      const t = n.current!;
      n.current = null;
      n.view.status = "idle";
      t.status = "pending";
      t.node = null;
      if (++t.attempts >= 4) return finish(new Error(`task ${t.id} failed 4 times: ${m.error}`));
      schedule();
    }
  }

  const committed = new Set<string>();
  async function commitReduce(t: Task) {
    const entries: [string, Vec][] = JSON.parse(await fs.readFile(t.outputs![0], "utf8"));
    if (committed.has(t.id)) return; // a re-executed reduce: its partition is already in
    for (const [k, v] of entries) results.set(k, v);
    committed.add(t.id);
    // finish only when every partition is *committed*, not merely reported done:
    // commits read files asynchronously and can complete out of order
    if (committed.size === reduceTasks.length) {
      state.phase = "commit";
      finish();
    }
  }

  function maybeInjectFailure() {
    if (failInjected || opts.failNode == null) return;
    const doneMaps = mapTasks.filter((t) => t.status === "done").length;
    if (doneMaps / mapTasks.length >= (opts.failAt ?? 0.4)) {
      failInjected = true;
      crash(opts.failNode, "fault injection (--fail-node)");
    }
  }

  function crash(id: number, why: string) {
    const n = nodes[id];
    if (!n || n.view.status === "dead") return;
    say(`💥 node-${id} stops responding (${why})`, "warn");
    unreachable.add(id);
    n.worker.postMessage({ type: "crash" });
  }

  function declareDead(n: Internal) {
    if (n.view.status === "dead") return;
    n.view.status = "dead";
    n.view.task = null;
    state.deadNodes.push(n.view.id);
    n.worker.terminate().catch(() => undefined);
    say(`node-${n.view.id} declared DEAD (no heartbeat for ${HEARTBEAT_TIMEOUT / 1000}s)`, "error");
    // its running task goes back to the queue
    if (n.current) {
      n.current.status = "pending"; n.current.node = null; n.current = null; state.rescheduled++;
    }
    // map output on its scratch disk is gone: re-run those map tasks unless every reduce is done
    if (committed.size < reduceTasks.length) {
      for (const t of mapTasks) {
        if (t.status === "done" && t.node === n.view.id) {
          t.status = "pending"; t.node = null; state.rescheduled++;
          state.records -= t.records;
          t.records = 0;
        }
      }
      // reduces not yet committed that ran on it are re-run too
      for (const r of reduceTasks) if (r.status === "running" && r.node === n.view.id) { r.status = "pending"; r.node = null; }
    }
    const lost = mapTasks.find((t) => t.status === "pending" && !holders(t).some((h) => nodes[h].view.status !== "dead"));
    if (lost) return finish(new Error(`block ${lost.block} lost: every replica was on a dead node (replication ×${nn!.replication})`));
    if (!alive().length) return finish(new Error("all nodes are dead"));
    say(`re-scheduling ${mapTasks.filter((t) => t.status === "pending").length} map task(s) from replicas`, "warn");
    if (state.phase === "reduce" && mapTasks.some((t) => t.status !== "done")) state.phase = "map";
    schedule();
  }

  function assign(n: Internal, t: Task) {
    t.status = "running"; t.node = n.view.id; t.attempts++;
    n.current = t;
    n.view.status = t.kind;
    n.view.task = t.id;
    let msg: MapTask | ReduceTask;
    if (t.kind === "map") {
      const b = blocks.get(t.block!)!;
      const localDisk = b.replicas.find((d) => nodeOfDisk(d, N) === n.view.id);
      const disk = localDisk ?? b.replicas.find((d) => serving(nodeOfDisk(d, N)))!;
      if (localDisk == null) state.remoteReads++; else n.view.localTasks++;
      msg = { kind: "map", taskId: t.id, blockFile: blockPath(disk, b.file), partitions: N, jobId: opts.jobId };
    } else {
      const inputs = mapTasks.map((m) => m.outputs![t.partition!]);
      msg = { kind: "reduce", taskId: t.id, partition: t.partition!, inputs, jobId: opts.jobId };
    }
    n.worker.postMessage({ type: "task", task: msg });
  }

  function schedule() {
    const mapsLeft = mapTasks.some((t) => t.status !== "done");
    if (state.phase === "starting" && alive().some((n) => n.view.status === "idle")) { state.phase = "map"; say("MAP phase: one task per block, data-local first"); }
    if (!mapsLeft && state.phase === "map") {
      state.phase = "reduce";
      tMapDone = Date.now();
      say(`MAP done: ${state.records.toLocaleString()} records. SHUFFLE + REDUCE into ${N} partitions`, "ok");
    }
    for (const n of alive()) {
      if (n.view.status !== "idle") continue;
      let t: Task | undefined;
      if (mapsLeft) {
        const pending = mapTasks.filter((x) => x.status === "pending");
        t = pending.find((x) => holders(x).includes(n.view.id)) // data-local
          ?? pending.find((x) => holders(x).some(serving) && holders(x).every((h) => !serving(h) || nodes[h].view.status !== "idle")); // remote read, only when no idle holder
      } else {
        t = reduceTasks.find((x) => x.status === "pending");
      }
      if (t) assign(n, t);
    }
  }

  // heartbeat monitor + kill requests + state publishing
  let publishing = false;
  const monitor = setInterval(async () => {
    const now = Date.now();
    for (const n of nodes) if (n.view.status !== "dead" && now - n.lastHb > HEARTBEAT_TIMEOUT) declareDead(n);
    state.elapsedMs = now - t0;
    if (publishing) return;
    publishing = true;
    try {
      if (opts.pollKills) for (const k of await opts.pollKills()) crash(k, "killed from the dashboard");
      await opts.onState?.(state);
    } finally {
      publishing = false;
    }
  }, 300);

  try {
    await done;
  } catch (e) {
    state.phase = "failed";
    say((e as Error).message, "error");
    throw e;
  } finally {
    clearInterval(monitor);
    await Promise.all(nodes.map((n) => n.worker.terminate().catch(() => undefined)));
  }

  // ── verify against the checksums written at ingest time ───────────
  const exp = nn.blocks.reduce((a, b) => a.map((x, i) => x + b.totals[i]) as Vec, [0, 0, 0, 0] as Vec);
  const act: Vec = [0, 0, 0, 0];
  let hourPosts = 0;
  for (const [k, v] of results) {
    if (k[0] === "D") { act[0] += v[0]; act[1] += v[1]; act[2] += v[2]; }
    else if (k[0] === "H") hourPosts += v[3];
  }
  const checks = [
    { name: "views", expected: exp[0], actual: act[0] },
    { name: "likes", expected: exp[1], actual: act[1] },
    { name: "comments", expected: exp[2], actual: act[2] },
    { name: "publish events", expected: exp[3], actual: hourPosts },
  ];
  const verified = checks.every((c) => c.expected === c.actual) && state.records === state.totalRecords;
  const end = Date.now();
  state.phase = "done";
  state.elapsedMs = end - t0;
  say(verified ? `✔ verified: output matches ingest checksums (${results.size.toLocaleString()} keys)` : "✘ verification FAILED", verified ? "ok" : "error");
  await opts.onState?.(state);

  const summary: JobSummary = {
    records: state.records, bytes: nn.blocks.reduce((s, b) => s + b.bytes, 0), blocks: nn.blocks.length, nodes: N, replication: nn.replication,
    mapSeconds: ((tMapDone || end) - t0) / 1000, reduceSeconds: (end - (tMapDone || end)) / 1000, totalSeconds: (end - t0) / 1000,
    recordsPerSec: Math.round(state.records / ((end - t0) / 1000)), outputKeys: results.size, bytesShuffled: state.bytesShuffled,
    remoteReads: state.remoteReads, rescheduled: state.rescheduled, deadNodes: state.deadNodes, verified, checks,
  };
  await fs.rm(scratchRoot, { recursive: true, force: true });
  return { results, summary, state };
}
