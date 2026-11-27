import Link from "next/link";
import { Cpu, Sparkles } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { latestStats } from "@/lib/stats";
import { bestSlot, DOW } from "@/lib/insights";
import { compact } from "@/lib/utils";
import { Card, Empty, PageHeader } from "@/components/ui";
import { StatsChart } from "@/components/StatsChart";
import { Heatmap } from "@/components/Heatmap";
import { BarList } from "@/components/BarList";

export default async function Analytics() {
  const user = await requireUser();
  const [posts, stats, daily, tags, hours, slot, lastJob] = await Promise.all([
    prisma.scheduledPost.findMany({ where: { userId: user.id, status: "PUBLISHED" }, include: { video: { include: { product: true } } }, orderBy: { publishedAt: "desc" } }),
    latestStats(user.id),
    prisma.dailyStat.groupBy({ by: ["day"], where: { sellerId: user.id }, _sum: { views: true, likes: true }, orderBy: { day: "asc" } }),
    prisma.tagStat.findMany({ where: { sellerId: user.id, posts: { gte: 3 } } }),
    prisma.hourStat.findMany({ where: { sellerId: user.id } }),
    bestSlot(user.id),
    prisma.engineJob.findFirst({ where: { status: "SUCCEEDED" }, orderBy: { finishedAt: "desc" } }),
  ]);
  const productViews = await prisma.dailyStat.groupBy({ by: ["productId"], where: { sellerId: user.id }, _sum: { views: true }, orderBy: { _sum: { views: "desc" } }, take: 8 });
  const names = new Map((await prisma.product.findMany({ where: { userId: user.id }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const live = posts.map((p) => ({ p, s: stats.get(p.id) }));
  const tot = live.reduce((a, { s }) => ({ views: a.views + (s?.views ?? 0), likes: a.likes + (s?.likes ?? 0), comments: a.comments + (s?.comments ?? 0) }), { views: 0, likes: 0, comments: 0 });
  const topTags = tags.map((t) => ({ label: `#${t.tag}`, value: Math.round(t.views / t.posts), sub: `${t.posts} videos` })).sort((a, b) => b.value - a.value).slice(0, 8);
  const engineViews = daily.reduce((a, d) => a + (d._sum.views ?? 0), 0);
  const hasEngine = daily.length > 0;

  return (
    <>
      <PageHeader title="Analytics" sub="Live YouTube numbers for your videos, plus insights the ShelfCast Engine computes from your full history." />

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[["Views", tot.views], ["Likes", tot.likes], ["Comments", tot.comments]].map(([l, v]) => (
          <Card key={l as string}><p className="font-mono text-3xl">{compact(v as number)}</p><p className="text-xs uppercase text-muted">{l} · {posts.length} published videos</p></Card>
        ))}
      </div>

      <Card className="mb-6 p-0">
        <p className="px-5 pt-5 text-sm font-medium">Published videos</p>
        {live.length ? (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-5 py-2 font-medium">Video</th><th className="px-3 font-medium">Product</th><th className="px-3 text-right font-medium">Views</th><th className="px-3 text-right font-medium">Likes</th><th className="px-5 text-right font-medium">Comments</th></tr></thead>
              <tbody>
                {live.sort((a, b) => (b.s?.views ?? 0) - (a.s?.views ?? 0)).map(({ p, s }) => (
                  <tr key={p.id} className="border-t border-border hover:bg-surface-2">
                    <td className="max-w-xs truncate px-5 py-2.5"><Link href={`/app/posts/${p.id}`} className="hover:underline">{p.title}</Link><span className="block text-xs text-muted">{p.publishedAt && formatInTimeZone(p.publishedAt, user.timezone, "dd MMM yyyy")}</span></td>
                    <td className="px-3 text-muted">{p.video.product?.name ?? "–"}</td>
                    <td className="px-3 text-right font-mono">{(s?.views ?? 0).toLocaleString()}</td>
                    <td className="px-3 text-right font-mono">{(s?.likes ?? 0).toLocaleString()}</td>
                    <td className="px-5 text-right font-mono">{(s?.comments ?? 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-5 py-8 text-sm text-muted">No published videos yet.</p>}
      </Card>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-medium"><Cpu className="size-4 text-accent" /> Engine insights</h2>
        {lastJob?.finishedAt && <Link href="/app/engine" className="text-xs text-muted hover:text-text">computed by MapReduce job · {formatInTimeZone(lastJob.finishedAt, user.timezone, "dd MMM HH:mm")} →</Link>}
      </div>
      {!hasEngine ? (
        <Empty title="No engine output for your shop yet" sub="The ShelfCast Engine runs nightly over every stats event. Run it now from the Engine page."><Link href="/app/engine" className="text-sm text-accent underline">Open Engine</Link></Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {slot && (
            <Card className="lg:col-span-3 flex items-center gap-4 border-accent/30 bg-accent/5">
              <Sparkles className="size-6 shrink-0 text-accent" />
              <p className="text-sm">Your best publishing slot is <b>{DOW[slot.dow]} at {String(slot.hour).padStart(2, "0")}:00</b>: <b>{slot.avgViews.toLocaleString()}</b> views per video, <b>{slot.lift.toFixed(1)}×</b> your average. The schedule form suggests it automatically.</p>
            </Card>
          )}
          <Card className="lg:col-span-2">
            <p className="mb-1 text-sm font-medium">Views per day</p>
            <p className="mb-3 text-xs text-muted">{compact(engineViews)} views across your full history (DailyStat)</p>
            <StatsChart height={240} data={daily.map((d) => ({ t: d.day.slice(5), views: d._sum.views ?? 0 }))} />
          </Card>
          <Card>
            <p className="mb-3 text-sm font-medium">Top products by views</p>
            <BarList items={productViews.map((p) => ({ label: names.get(p.productId) ?? p.productId, value: p._sum.views ?? 0 }))} />
          </Card>
          <Card className="lg:col-span-2">
            <p className="mb-1 text-sm font-medium">When to publish</p>
            <p className="mb-3 text-xs text-muted">Average views per video by the day and hour it went live ({user.timezone})</p>
            <Heatmap cells={hours.filter((h) => h.posts > 0).map((h) => ({ dow: h.dow, hour: h.hour, posts: h.posts, avg: Math.round(h.views / h.posts) }))} />
          </Card>
          <Card>
            <p className="mb-3 text-sm font-medium">Best tags (views per video)</p>
            <BarList items={topTags} />
          </Card>
        </div>
      )}
    </>
  );
}
