import { describe, expect, it, beforeAll } from "vitest";
import { seed } from "../engine/seed";
import { runJob } from "../engine/coordinator";
import { format, BlockWriter } from "../engine/dfs";

describe("ShelfCast Engine (integration)", () => {
  beforeAll(async () => {
    await seed({ events: 400_000, replication: 2, blockMB: 2, log: () => undefined });
  });

  it("produces identical, verified results on 1, 4 and 8 nodes", async () => {
    const one = await runJob({ jobId: "t1", nodes: 1, quiet: true });
    expect(one.summary.verified).toBe(true);
    for (const n of [4, 8]) {
      const r = await runJob({ jobId: `t${n}`, nodes: n, quiet: true });
      expect(r.summary.verified).toBe(true); // regression: every reduce partition must be committed
      expect(r.results).toEqual(one.results);
    }
  });

  it("survives a node crash with replication ×2 and gives the same output", async () => {
    const clean = await runJob({ jobId: "c", nodes: 4, quiet: true });
    const crashed = await runJob({ jobId: "f", nodes: 4, failNode: 2, failAt: 0.3, quiet: true });
    expect(crashed.summary.deadNodes).toEqual([2]);
    expect(crashed.summary.rescheduled).toBeGreaterThan(0);
    expect(crashed.summary.verified).toBe(true);
    expect(crashed.results).toEqual(clean.results);
  });

  it("fails loudly when a block has no live replica (replication ×1)", async () => {
    const nn = await format(1, 64 * 1024);
    const w = new BlockWriter(nn, "synthetic");
    for (let i = 0; i < 20_000; i++) await w.write(`S,${1764000000 + i},s1,p1,v1,t,1,2,1,0,0`, 1, 0, 0, 0);
    await w.close();
    await expect(runJob({ jobId: "r1", nodes: 4, failNode: 1, failAt: 0.05, quiet: true })).rejects.toThrow(/lost|dead/);
  });
});
