"use client";
import { useCallback, useEffect, useState } from "react";
import { Bar, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { Cpu, HardDrive, Play, Skull, ShieldCheck, AlertTriangle, Database } from "lucide-react";
import type { ClusterState, JobSummary } from "../../engine/coordinator";
import { cn, compact, formatBytes } from "@/lib/utils";
import { Button, Card, Label, Select } from "./ui";

interface Job { id: string; status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED"; nodes: number; failNode: number | null; trigger: string; createdAt: string; state: ClusterState | null; summary: (JobSummary & { written?: Record<string, number> }) | null; error: string | null }
interface Data {
  job: Job | null;
  history: Omit<Job, "state">[];
  bench: { nodes: number; seconds: number; speedup: number; recordsPerSec: number; records: number }[];
  dfs: { replication: number; blockMB: number; disks: number; records: number; bytes: number; blocks: { id: number; replicas: number[]; records: number; source: string }[] } | null;
}

const NODE_COLORS = ["#ff5a5f", "#ffb547", "#34d399", "#60a5fa", "#a78bfa", "#f472b6", "#2dd4bf", "#facc15"];
const STATUS_CLS: Record<string, string> = { starting: "text-muted", idle: "text-muted", map: "text-info", reduce: "text-accent-2", dead: "text-bad" };

export function EngineConsole() {
  const [data, setData] = useState<Data | null>(null);
  const [nodes, setNodes] = useState(4);
  const [failNode, setFailNode] = useState<string>("");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/engine", { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }, []);
  const running = data?.job?.status === "RUNNING" || data?.job?.status === "QUEUED";
  useEffect(() => {
    load();
    const t = setInterval(load, running ? 500 : 4000);
    return () => clearInterval(t);
  }, [load, running]);

  async function start() {
    setErr(null);
    const r = await fetch("/api/engine/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodes, failNode: failNode === "" ? null : Number(failNode) }) });
    if (!r.ok) setErr((await r.json()).error);
    load();
  }
  async function kill(node: number) {
    await fetch(`/api/engine/jobs/${data!.job!.id}/kill`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ node }) });
  }

  if (!data) return <p className="text-sm text-muted">Loading cluster…</p>;
  const job = data.job;
  const st = job?.state;
  const sum = job?.summary;
  const N = st?.nodes.length ?? job?.nodes ?? nodes;
  const mapTasks = st?.tasks.filter((t) => t.kind === "map") ?? [];
  const reduceTasks = st?.tasks.filter((t) => t.kind === "reduce") ?? [];
  const taskByBlock = new Map(mapTasks.map((t) => [t.block!, t]));
  const queuedTooLong = job?.status === "QUEUED" && Date.now() - new Date(job.createdAt).getTime() > 8000;

  return (
    <div className="space-y-6">
      {/* controls + DFS summary */}
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <Card className="flex flex-wrap items-end gap-4">
          <div><Label>Nodes</Label><Select value={nodes} onChange={(e) => setNodes(Number(e.target.value))} className="w-28">{[1, 2, 4, 8].map((n) => <option key={n} value={n}>{n}</option>)}</Select></div>
          <div><Label>Fault injection</Label>
            <Select value={failNode} onChange={(e) => setFailNode(e.target.value)} className="w-52">
              <option value="">None</option>
              {[...Array(nodes).keys()].map((n) => <option key={n} value={n}>Crash node-{n} at 40% of map</option>)}
            </Select>
          </div>
          <Button onClick={start} disabled={running || !data.dfs}><Play className="size-4" /> Run MapReduce job</Button>
          {err && <p className="text-sm text-bad">{err}</p>}
          {queuedTooLong && <p className="text-sm text-warn">Waiting for the worker. Is <code>make worker</code> running?</p>}
          {!data.dfs && <p className="text-sm text-warn">ShelfDFS is empty. Run <code>make engine-seed</code>.</p>}
        </Card>
        {data.dfs && (
          <Card className="grid grid-cols-3 gap-6 text-center">
            <div><Database className="mx-auto size-4 text-accent" /><p className="mt-1 font-mono text-xl">{compact(data.dfs.records)}</p><p className="text-xs text-muted">events</p></div>
            <div><HardDrive className="mx-auto size-4 text-accent" /><p className="mt-1 font-mono text-xl">{data.dfs.blocks.length}</p><p className="text-xs text-muted">blocks · {data.dfs.blockMB} MB</p></div>
            <div><ShieldCheck className="mx-auto size-4 text-accent" /><p className="mt-1 font-mono text-xl">×{data.dfs.replication}</p><p className="text-xs text-muted">{formatBytes(data.dfs.bytes * data.dfs.replication)} on disk</p></div>
          </Card>
        )}
      </div>

      {/* phase + progress */}
      {st && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
            <span className={cn("rounded-full border px-3 py-0.5 font-mono text-xs uppercase", st.phase === "failed" ? "border-bad/40 text-bad" : st.phase === "done" ? "border-ok/40 text-ok" : "border-info/40 text-info")}>{st.phase}</span>
            <span className="font-mono text-muted">{(st.elapsedMs / 1000).toFixed(1)}s</span>
            <span className="text-muted">{st.records.toLocaleString()} / {st.totalRecords.toLocaleString()} records</span>
            <span className="text-muted">shuffled {formatBytes(st.bytesShuffled)}</span>
            {st.rescheduled > 0 && <span className="text-warn">{st.rescheduled} task(s) re-executed</span>}
            {st.remoteReads > 0 && <span className="text-muted">{st.remoteReads} remote reads</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[["Map", mapTasks], ["Reduce", reduceTasks]].map(([label, ts]) => {
              const list = ts as typeof mapTasks;
              const done = list.filter((t) => t.status === "done").length;
              return (
                <div key={label as string}>
                  <div className="mb-1 flex justify-between text-xs text-muted"><span>{label as string}</span><span className="font-mono">{done}/{list.length}</span></div>
                  <div className="flex h-3 gap-[2px]">
                    {list.map((t) => <div key={t.id} title={`${t.id} · ${t.status}${t.node != null ? ` · node-${t.node}` : ""}`} className="flex-1 rounded-sm" style={{ background: t.status === "done" ? NODE_COLORS[t.node! % 8] : t.status === "running" ? "#60a5fa" : "var(--surface-2)", opacity: t.status === "running" ? 0.6 : 1 }} />)}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* nodes */}
      <div className={cn("grid gap-3", N > 4 ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2 md:grid-cols-4")}>
        {(st?.nodes ?? [...Array(nodes).keys()].map((i) => ({ id: i, status: "idle" as const, disks: [...Array(8).keys()].filter((d) => d % nodes === i), task: null, tasksDone: 0, records: 0, rssMb: 0, localTasks: 0 }))).map((n) => (
          <Card key={n.id} className={cn("relative transition", n.status === "dead" && "border-bad/40 bg-bad/5", (n.status === "map" || n.status === "reduce") && "border-info/40")}>
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 font-mono text-sm"><span className="size-2.5 rounded-full" style={{ background: n.status === "dead" ? "var(--bad)" : NODE_COLORS[n.id % 8] }} /> node-{n.id}</p>
              <span className={cn("font-mono text-xs uppercase", STATUS_CLS[n.status])}>{n.status === "dead" ? "✕ dead" : n.status}</span>
            </div>
            <p className="mt-2 font-mono text-xs text-muted">{n.task ?? "–"}</p>
            <p className="mt-2 text-xs text-muted">disks {n.disks.join(", ")} · {n.tasksDone} tasks · {compact(n.records)} rec</p>
            {job?.status === "RUNNING" && n.status !== "dead" && (
              <button onClick={() => kill(n.id)} className="mt-3 flex items-center gap-1 rounded-md border border-bad/30 px-2 py-1 text-xs text-bad hover:bg-bad/10"><Skull className="size-3" /> Kill node</button>
            )}
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* block placement */}
        {data.dfs && (
          <Card>
            <p className="mb-1 text-sm font-medium">Block placement (ShelfDFS)</p>
            <p className="mb-3 text-xs text-muted">Each row is a disk; every block is stored on {data.dfs.replication} disks. Disk d belongs to node d mod {N}. Colour shows which node mapped the block.</p>
            <div className="space-y-1">
              {[...Array(data.dfs.disks).keys()].map((d) => {
                const owner = d % N;
                const dead = st?.deadNodes.includes(owner);
                return (
                  <div key={d} className="flex items-center gap-2">
                    <span className={cn("w-24 shrink-0 font-mono text-[11px]", dead ? "text-bad line-through" : "text-muted")}>disk-{d} → n{owner}</span>
                    <div className="flex flex-1 flex-wrap gap-[2px]">
                      {data.dfs!.blocks.map((b) => {
                        const has = b.replicas.includes(d);
                        const t = taskByBlock.get(b.id);
                        const mapped = has && t?.status === "done" && t.node === owner;
                        return <div key={b.id} title={has ? `blk_${b.id} · ${b.records.toLocaleString()} records · ${b.source}` : undefined} className="h-3 w-3 rounded-[2px]" style={{ background: !has ? "transparent" : mapped ? NODE_COLORS[owner % 8] : dead ? "rgba(248,113,113,.35)" : "#3a3a48" }} />;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* live log */}
        <Card>
          <p className="mb-3 text-sm font-medium">Coordinator log</p>
          <ol className="max-h-72 space-y-1 overflow-y-auto font-mono text-xs">
            {(st?.log ?? []).slice().reverse().map((l, i) => (
              <li key={i} className={cn(l.level === "error" ? "text-bad" : l.level === "warn" ? "text-warn" : l.level === "ok" ? "text-ok" : "text-muted")}>
                <span className="text-muted/60">+{(l.t / 1000).toFixed(1)}s</span> {l.msg}
              </li>
            ))}
            {!st && <li className="text-muted">No job has run yet.</li>}
          </ol>
          {job?.status === "FAILED" && <p className="mt-3 flex items-center gap-2 text-sm text-bad"><AlertTriangle className="size-4" /> {job.error}</p>}
        </Card>
      </div>

      {/* summary */}
      {sum && (
        <Card>
          <p className="mb-3 flex items-center gap-2 text-sm font-medium">
            Last job {sum.verified ? <span className="flex items-center gap-1 text-ok"><ShieldCheck className="size-4" /> verified against ingest checksums</span> : <span className="text-bad">verification failed</span>}
          </p>
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4 lg:grid-cols-8">
            {[
              ["Records", compact(sum.records)], ["Total", `${sum.totalSeconds.toFixed(2)}s`], ["Map", `${sum.mapSeconds.toFixed(2)}s`], ["Reduce", `${sum.reduceSeconds.toFixed(2)}s`],
              ["Throughput", `${compact(sum.recordsPerSec)}/s`], ["Output keys", compact(sum.outputKeys)], ["Shuffled", formatBytes(sum.bytesShuffled)], ["Re-executed", String(sum.rescheduled)],
            ].map(([l, v]) => <div key={l}><p className="text-xs uppercase text-muted">{l}</p><p className="font-mono">{v}</p></div>)}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {sum.checks.map((c) => <span key={c.name} className={cn("rounded-full border px-2 py-0.5 font-mono", c.expected === c.actual ? "border-ok/30 text-ok" : "border-bad/30 text-bad")}>{c.name}: {c.actual.toLocaleString()} {c.expected === c.actual ? "=" : "≠"} {c.expected.toLocaleString()}</span>)}
          </div>
        </Card>
      )}

      {/* benchmark */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <p className="mb-1 text-sm font-medium flex items-center gap-2"><Cpu className="size-4 text-accent" /> Speedup benchmark</p>
          <p className="mb-3 text-xs text-muted">Same job, same data, 1 → 8 nodes (best of runs). Run <code>make bench</code> to refresh.</p>
          {data.bench.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={data.bench.map((b) => ({ ...b, label: `${b.nodes} node${b.nodes > 1 ? "s" : ""}` }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#262632" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "#8b8b9c", fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="s" tick={{ fill: "#8b8b9c", fontSize: 11 }} tickLine={false} axisLine={false} unit="s" />
                <YAxis yAxisId="x" orientation="right" tick={{ fill: "#8b8b9c", fontSize: 11 }} tickLine={false} axisLine={false} unit="×" />
                <Tooltip contentStyle={{ background: "#13131b", border: "1px solid #262632", borderRadius: 8, fontSize: 12 }} />
                <Bar yAxisId="s" dataKey="seconds" name="seconds" radius={[4, 4, 0, 0]}>{data.bench.map((b, i) => <Cell key={i} fill={NODE_COLORS[i]} fillOpacity={0.8} />)}</Bar>
                <Line yAxisId="x" dataKey="speedup" name="speedup" stroke="#eeeef3" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : <p className="py-10 text-center text-sm text-muted">No benchmark yet.</p>}
        </Card>
        <Card className="p-0">
          <p className="px-5 pt-5 text-sm font-medium">Job history</p>
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-xs">
              <thead className="text-left uppercase text-muted"><tr><th className="px-5 py-2 font-medium">When</th><th className="font-medium">Trigger</th><th className="font-medium">Nodes</th><th className="font-medium">Records</th><th className="font-medium">Time</th><th className="px-5 font-medium">Result</th></tr></thead>
              <tbody>
                {data.history.map((h) => (
                  <tr key={h.id} className="border-t border-border">
                    <td className="px-5 py-2 font-mono text-muted">{new Date(h.createdAt).toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td>{h.trigger}</td>
                    <td className="font-mono">{h.nodes}{h.failNode != null && <span className="text-warn"> (kill n{h.failNode})</span>}</td>
                    <td className="font-mono">{h.summary ? compact(h.summary.records) : "–"}</td>
                    <td className="font-mono">{h.summary ? `${h.summary.totalSeconds.toFixed(1)}s` : "–"}</td>
                    <td className={cn("px-5", h.status === "SUCCEEDED" ? "text-ok" : h.status === "FAILED" ? "text-bad" : "text-info")}>{h.status === "SUCCEEDED" && h.summary?.verified ? "✔ verified" : h.status.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}


