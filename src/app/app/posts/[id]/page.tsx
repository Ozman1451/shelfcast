import { notFound } from "next/navigation";
import { ExternalLink, Pencil, RotateCcw, Trash2, Ban } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { presignGet } from "@/lib/storage";
import { cancelPost, deletePost, retryPost } from "@/app/actions/posts";
import { Button, Card, LinkButton, PageHeader, StatusBadge } from "@/components/ui";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StatsChart } from "@/components/StatsChart";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const post = await prisma.scheduledPost.findFirst({
    where: { id, userId: user.id },
    include: { video: { include: { product: true } }, channel: true, logs: { orderBy: { createdAt: "desc" }, take: 30 }, stats: { orderBy: { fetchedAt: "asc" } } },
  });
  if (!post) notFound();
  const tz = user.timezone;
  const editable = ["DRAFT", "SCHEDULED", "FAILED"].includes(post.status);
  const live = ["PENDING", "UPLOADING"].includes(post.status) || (post.status === "SCHEDULED" && post.publishAt.getTime() < Date.now() + 120_000);
  const last = post.stats.at(-1);
  const isDemoVideo = post.youtubeVideoId?.startsWith("demo");
  return (
    <>
      <AutoRefresh when={live} ms={2000} />
      <PageHeader title={post.title} sub={`${post.channel.title} · ${post.privacy}`}>
        {editable && <LinkButton variant="secondary" href={`/app/posts/${post.id}/edit`}><Pencil className="size-4" /> Edit</LinkButton>}
        {(post.status === "FAILED" || post.status === "DRAFT") && <form action={retryPost.bind(null, post.id)}><Button variant="secondary"><RotateCcw className="size-4" /> {post.status === "FAILED" ? "Retry now" : "Publish now"}</Button></form>}
        {post.status === "SCHEDULED" && <form action={cancelPost.bind(null, post.id)}><Button variant="secondary"><Ban className="size-4" /> Cancel</Button></form>}
        {post.status !== "UPLOADING" && <form action={deletePost.bind(null, post.id)}><Button variant="danger"><Trash2 className="size-4" /> Delete</Button></form>}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={post.status} />
              <span className="text-sm text-muted">
                {post.status === "PUBLISHED" && post.publishedAt ? `Published ${formatInTimeZone(post.publishedAt, tz, "dd MMM yyyy, HH:mm")}` : `Publishes ${formatInTimeZone(post.publishAt, tz, "EEE dd MMM yyyy, HH:mm")} (${tz})`}
              </span>
              {post.attempts > 0 && post.status !== "PUBLISHED" && <span className="text-xs text-muted">attempt {post.attempts}/3</span>}
            </div>
            {post.status === "UPLOADING" && <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full grad-bg transition-all" style={{ width: `${post.progress}%` }} /></div>}
            {post.lastError && post.status !== "PUBLISHED" && <p className="mt-3 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{post.lastError}</p>}
            {post.youtubeUrl && (
              <div className="mt-4">
                <a href={post.youtubeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 font-mono text-sm text-ok hover:underline">{post.youtubeUrl} <ExternalLink className="size-3.5" /></a>
                {!isDemoVideo && <iframe className="mt-4 aspect-video w-full rounded-xl" src={`https://www.youtube.com/embed/${post.youtubeVideoId}`} allowFullScreen title="YouTube video" />}
                {isDemoVideo && <p className="mt-2 text-xs text-warn">Demo mode: this link is simulated.</p>}
              </div>
            )}
          </Card>
          {post.status === "PUBLISHED" && (
            <Card>
              <div className="mb-3 flex flex-wrap gap-6">
                {[["Views", last?.views], ["Likes", last?.likes], ["Comments", last?.comments]].map(([l, v]) => (
                  <div key={l as string}><p className="text-xs uppercase text-muted">{l}</p><p className="font-mono text-2xl">{(v as number | undefined)?.toLocaleString() ?? "–"}</p></div>
                ))}
              </div>
              <StatsChart data={post.stats.map((s) => ({ t: formatInTimeZone(s.fetchedAt, tz, "dd MMM HH:mm"), views: s.views, likes: s.likes }))} />
            </Card>
          )}
          <Card>
            <p className="mb-2 text-sm font-medium">Description</p>
            <pre className="whitespace-pre-wrap font-sans text-sm text-muted">{post.description}</pre>
            {post.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{post.tags.map((t) => <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">#{t}</span>)}</div>}
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="overflow-hidden p-0">
            <video src={await presignGet(post.video.storageKey)} controls preload="metadata" className="aspect-video w-full bg-black" />
            <p className="px-4 py-3 text-sm text-muted">{post.video.title}{post.video.product ? ` · ${post.video.product.name}` : ""}</p>
          </Card>
          {post.thumbnailKey && (
            <Card className="p-3"><p className="mb-2 text-xs uppercase text-muted">Thumbnail</p>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={await presignGet(post.thumbnailKey)} alt="" className="w-full rounded-lg" /></Card>
          )}
          <Card>
            <p className="mb-3 text-sm font-medium">Activity</p>
            <ol className="space-y-2 text-xs">
              {post.logs.map((l) => (
                <li key={l.id} className="flex gap-2">
                  <span className={`mt-1 size-1.5 shrink-0 rounded-full ${l.level === "error" ? "bg-bad" : l.level === "success" ? "bg-ok" : "bg-muted"}`} />
                  <span><span className="font-mono text-muted">{formatInTimeZone(l.createdAt, tz, "dd MMM HH:mm:ss")}</span> {l.message}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
