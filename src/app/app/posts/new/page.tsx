import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { buildDescription, buildTitle } from "@/lib/templates";
import { channelsAndSuggestion, presignGet, toLocalInput } from "@/lib/post-form-data";
import { PostForm } from "@/components/PostForm";
import { PageHeader } from "@/components/ui";

export default async function NewPost({ searchParams }: { searchParams: Promise<{ video?: string }> }) {
  const { video: videoId } = await searchParams;
  const user = await requireUser();
  if (!videoId) redirect("/app/videos");
  const video = await prisma.video.findFirst({ where: { id: videoId, userId: user.id }, include: { product: true } });
  if (!video) notFound();
  const { channels, suggestion } = await channelsAndSuggestion(user);
  const p = video.product;
  return (
    <>
      <PageHeader title="Schedule to YouTube" sub={p ? `Pre-filled from “${p.name}”. Edit anything before scheduling.` : "Fill in the YouTube details and pick a time."} />
      <PostForm init={{
        videoId: video.id, videoTitle: video.title, videoUrl: await presignGet(video.storageKey), channels,
        title: buildTitle(p, video.title), description: buildDescription(p, user),
        tags: (p?.tags ?? []).concat(user.shopName ? [user.shopName.toLowerCase()] : []).join(", "),
        privacy: "public", categoryId: "26", madeForKids: false, timezone: user.timezone, suggestion,
        publishAtLocal: toLocalInput(new Date(Date.now() + 60 * 60_000), user.timezone),
      }} />
    </>
  );
}
