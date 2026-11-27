import Link from "next/link";
import { CalendarClock, CheckCircle2, Circle, Clock, Eye, XCircle, Youtube } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { latestStats } from "@/lib/stats";
import { compact } from "@/lib/utils";
import { Card, Empty, LinkButton, PageHeader } from "@/components/ui";
import { PostRow } from "@/components/PostRow";
import { AutoRefresh } from "@/components/AutoRefresh";

export default async function Dashboard() {
  const user = await requireUser();
  const [counts, upcoming, recent, failed, channels, nProducts, nVideos, stats] = await Promise.all([
    prisma.scheduledPost.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
    prisma.scheduledPost.findMany({ where: { userId: user.id, status: { in: ["SCHEDULED", "PENDING", "UPLOADING"] } }, orderBy: { publishAt: "asc" }, take: 6, include: { channel: true, video: { include: { product: true } } } }),
    prisma.scheduledPost.findMany({ where: { userId: user.id, status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 6, include: { channel: true, video: { include: { product: true } } } }),
    prisma.scheduledPost.findMany({ where: { userId: user.id, status: "FAILED" }, orderBy: { updatedAt: "desc" }, take: 4, include: { channel: true, video: { include: { product: true } } } }),
    prisma.youTubeChannel.count({ where: { userId: user.id } }),
    prisma.product.count({ where: { userId: user.id } }),
    prisma.video.count({ where: { userId: user.id } }),
    latestStats(user.id),
  ]);
  const c = (...s: string[]) => counts.filter((x) => s.includes(x.status)).reduce((a, x) => a + x._count, 0);
  const totalViews = [...stats.values()].reduce((a, s) => a + s.views, 0);
  const kpis = [
    { label: "Scheduled", value: c("SCHEDULED"), icon: CalendarClock, cls: "text-info", tab: "scheduled" },
    { label: "Pending", value: c("PENDING", "UPLOADING"), icon: Clock, cls: "text-warn", tab: "pending" },
    { label: "Published", value: c("PUBLISHED"), icon: CheckCircle2, cls: "text-ok", tab: "published" },
    { label: "Failed", value: c("FAILED"), icon: XCircle, cls: "text-bad", tab: "failed" },
    { label: "Total views", value: compact(totalViews), icon: Eye, cls: "text-accent-2", tab: null },
  ];
  const steps = [
    { done: channels > 0, label: "Connect your YouTube channel", href: "/app/settings" },
    { done: nProducts > 0, label: "Add a product with photos from every angle", href: "/app/products/new" },
    { done: nVideos > 0, label: "Upload the product video you made", href: "/app/videos" },
    { done: counts.length > 0, label: "Pick a date & time to publish", href: "/app/videos" },
  ];
  const row = (p: (typeof upcoming)[number]) => ({ id: p.id, title: p.title, status: p.status, publishAt: p.publishAt, youtubeUrl: p.youtubeUrl, channel: p.channel.title, product: p.video.product?.name ?? null, progress: p.progress, lastError: p.lastError, views: stats.get(p.id)?.views });
  const live = upcoming.some((p) => p.status !== "SCHEDULED" || p.publishAt.getTime() < Date.now() + 120_000);

  return (
    <>
      <AutoRefresh when={live} />
      <PageHeader title={`Hi ${user.name.split(" ")[0]} 👋`} sub={user.shopName ? `Here's what's going live for ${user.shopName}.` : "Here's what's going live on your channel."}>
        <LinkButton href="/app/videos">Schedule a video</LinkButton>
      </PageHeader>

      {steps.some((s) => !s.done) && (
        <Card className="mb-6">
          <p className="mb-3 font-medium">Get your shop on autopilot</p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {steps.map((s, i) => (
              <li key={i}>
                <Link href={s.href} className="flex items-center gap-2 text-sm hover:text-text">
                  {s.done ? <CheckCircle2 className="size-4 text-ok" /> : <Circle className="size-4 text-muted" />}
                  <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-5">
        {kpis.map((k) => {
          const inner = (
            <Card className="h-full transition hover:border-muted">
              <k.icon className={`size-4 ${k.cls}`} />
              <p className="mt-3 font-mono text-3xl">{k.value}</p>
              <p className="text-xs uppercase tracking-wide text-muted">{k.label}</p>
            </Card>
          );
          return k.tab ? <Link key={k.label} href={`/app/posts?tab=${k.tab}`}>{inner}</Link> : <Link key={k.label} href="/app/analytics">{inner}</Link>;
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-sm font-medium text-muted">Up next</h2>
          {upcoming.length ? <Card className="p-0">{upcoming.map((p) => <PostRow key={p.id} r={row(p)} tz={user.timezone} />)}</Card> : <Empty title="Nothing scheduled" sub="Your next product video is one click away." />}
        </section>
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted"><Youtube className="size-4" /> Recently published</h2>
          {recent.length ? <Card className="p-0">{recent.map((p) => <PostRow key={p.id} r={row(p)} tz={user.timezone} />)}</Card> : <Empty title="No videos published yet" />}
        </section>
      </div>
      {failed.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-medium text-bad">Needs attention</h2>
          <Card className="p-0">{failed.map((p) => <PostRow key={p.id} r={row(p)} tz={user.timezone} />)}</Card>
        </section>
      )}
    </>
  );
}
