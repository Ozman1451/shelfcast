// Exports the real numbers the launch video shows → composition/assets/data/sc.js
import { writeFileSync } from "node:fs";
import { prisma } from "../../src/lib/db";
import { readNameNode } from "../../engine/dfs";
import { bestSlot, DOW } from "../../src/lib/insights";

(async () => {
  const nn = (await readNameNode())!;
  const user = await prisma.user.findUniqueOrThrow({ where: { email: "demo@shelfcast.app" } });
  const slot = (await bestSlot(user.id))!;
  const hours = await prisma.hourStat.findMany({ where: { sellerId: user.id, posts: { gt: 0 } } });
  const job = await prisma.engineJob.findFirst({ where: { status: "SUCCEEDED" }, orderBy: { finishedAt: "desc" } });
  const SC = {
    events: nn.blocks.reduce((a, b) => a + b.records, 0),
    replication: nn.replication,
    blocks: nn.blocks.map((b) => ({ id: b.id, replicas: b.replicas })),
    best: { dow: slot.dow, hour: slot.hour, lift: slot.lift, avgViews: slot.avgViews, label: `${DOW[slot.dow]} ${String(slot.hour).padStart(2, "0")}:00` },
    heat: hours.map((h) => [h.dow, h.hour, Math.round(h.views / h.posts)]),
    job: job?.summary ?? null,
  };
  writeFileSync("brag-output/composition/assets/data/sc.js", "window.SC=" + JSON.stringify(SC) + ";\n");
  console.log("sc.js", SC.events, SC.blocks.length, SC.best);
  await prisma.$disconnect();
})();
