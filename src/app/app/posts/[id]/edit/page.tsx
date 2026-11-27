import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { channelsAndSuggestion, presignGet, toLocalInput } from "@/lib/post-form-data";
import { PostForm } from "@/components/PostForm";
import { PageHeader } from "@/components/ui";

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const post = await prisma.scheduledPost.findFirst({ where: { id, userId: user.id }, include: { video: true } });
  if (!post) notFound();
  if (!["DRAFT", "SCHEDULED", "FAILED"].includes(post.status)) redirect(`/app/posts/${id}`);
  const { channels, suggestion } = await channelsAndSuggestion(user);
  return (
    <>
      <PageHeader title="Edit scheduled post" sub={post.video.title} />
      <PostForm init={{
        postId: post.id, videoId: post.videoId, videoTitle: post.video.title, videoUrl: await presignGet(post.video.storageKey), channels, channelId: post.channelId,
        title: post.title, description: post.description, tags: post.tags.join(", "), privacy: post.privacy, categoryId: post.categoryId, madeForKids: post.madeForKids,
        publishAtLocal: toLocalInput(post.publishAt < new Date() ? new Date(Date.now() + 3600_000) : post.publishAt, user.timezone),
        thumbnailKey: post.thumbnailKey, thumbnailUrl: post.thumbnailKey ? await presignGet(post.thumbnailKey) : null, timezone: user.timezone, suggestion,
      }} />
    </>
  );
}
