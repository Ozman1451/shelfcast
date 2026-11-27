import Link from "next/link";
import type { PostStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Card, Empty, LinkButton, PageHeader } from "@/components/ui";
import { PostRow } from "@/components/PostRow";
import { AutoRefresh } from "@/components/AutoRefresh";

const TABS: { key: string; label: string; statuses?: PostStatus[] }[] = [
  { key: "all", label: "All" },
  { key: "scheduled", label: "Scheduled", statuses: ["SCHEDULED"] },
  { key: "pending", label: "Pending", statuses: ["PENDING", "UPLOADING"] },
  { key: "published", label: "Published", statuses: ["PUBLISHED"] },
  { key: "failed", label: "Failed", statuses: ["FAILED"] },
  { key: "draft", label: "Drafts", statuses: ["DRAFT"] },
];

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "all" } = await searchParams;
  const user = await requireUser();
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const where: Prisma.ScheduledPostWhereInput = { userId: user.id, ...(current.statuses && { status: { in: current.statuses } }) };
  const [posts, counts] = await Promise.all([
    prisma.scheduledPost.findMany({
      where, orderBy: { publishAt: current.key === "published" ? "desc" : "asc" }, take: 200,
      include: { channel: { select: { title: true } }, video: { select: { product: { select: { name: true } } } }, stats: { orderBy: { fetchedAt: "desc" }, take: 1 } },
    }),
    prisma.scheduledPost.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
  ]);
  const count = (s?: PostStatus[]) => counts.filter((c) => !s || s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const live = posts.some((p) => p.status === "PENDING" || p.status === "UPLOADING" || (p.status === "SCHEDULED" && p.publishAt.getTime() < Date.now() + 120_000));
  return (
    <>
      <AutoRefresh when={live} />
      <PageHeader title="Schedule" sub={`All times in ${user.timezone}. The publisher checks for due videos every few seconds.`}>
        <LinkButton href="/app/videos">Schedule a video</LinkButton>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={`/app/posts?tab=${t.key}`} className={cn("rounded-full border px-3 py-1 text-sm", t.key === current.key ? "border-accent/60 bg-accent/10" : "border-border text-muted hover:text-text")}>
            {t.label} <span className="ml-1 font-mono text-xs text-muted">{count(t.statuses)}</span>
          </Link>
        ))}
      </div>
      {posts.length === 0 ? (
        <Empty title={`No ${current.key === "all" ? "" : current.label.toLowerCase() + " "}posts`} sub="Pick a video from your library and choose when it should go live." />
      ) : (
        <Card className="p-0">
          {posts.map((p) => (
            <PostRow key={p.id} tz={user.timezone} r={{ id: p.id, title: p.title, status: p.status, publishAt: p.publishAt, youtubeUrl: p.youtubeUrl, channel: p.channel.title, product: p.video.product?.name ?? null, progress: p.progress, lastError: p.lastError, views: p.stats[0]?.views }} />
          ))}
        </Card>
      )}
    </>
  );
}
