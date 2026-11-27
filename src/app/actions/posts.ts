"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteObject } from "@/lib/storage";

const schema = z.object({
  videoId: z.string().min(1),
  channelId: z.string().min(1, "Connect a YouTube channel first (Settings)"),
  title: z.string().trim().min(1, "Title is required").max(100, "YouTube titles are max 100 characters").refine((s) => !/[<>]/.test(s), "Title can't contain < or >"),
  description: z.string().max(5000, "YouTube descriptions are max 5000 characters"),
  tags: z.string().default(""),
  privacy: z.enum(["public", "unlisted", "private"]),
  categoryId: z.string().default("22"),
  madeForKids: z.string().optional(),
  publishAtLocal: z.string().optional(),
  mode: z.enum(["schedule", "now", "draft"]).default("schedule"),
  thumbnailKey: z.string().optional(),
});

export type PostState = { error?: string } | undefined;

function parseTags(s: string) {
  const tags = [...new Set(s.split(/[,\n]/).map((t) => t.trim().replace(/^#/, "")).filter(Boolean))];
  // YouTube: total tag characters ≤ 500
  const out: string[] = [];
  let len = 0;
  for (const t of tags) { if (len + t.length + 1 > 500) break; out.push(t); len += t.length + 1; }
  return out;
}

export async function savePost(postId: string | null, _: PostState, fd: FormData): Promise<PostState> {
  const user = await requireUser();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  const [video, channel] = await Promise.all([
    prisma.video.findFirst({ where: { id: d.videoId, userId: user.id } }),
    prisma.youTubeChannel.findFirst({ where: { id: d.channelId, userId: user.id } }),
  ]);
  if (!video) return { error: "Video not found" };
  if (!channel) return { error: "Channel not found" };
  if (d.thumbnailKey && !d.thumbnailKey.startsWith(`users/${user.id}/thumbnails/`)) return { error: "Invalid thumbnail" };

  let publishAt = new Date();
  if (d.mode !== "now") {
    if (!d.publishAtLocal) return { error: "Pick a date and time" };
    publishAt = fromZonedTime(d.publishAtLocal, user.timezone);
    if (Number.isNaN(publishAt.getTime())) return { error: "Invalid date" };
    if (d.mode === "schedule" && publishAt.getTime() < Date.now() - 60_000) return { error: "That time is in the past. Pick a future time or choose “Publish now”." };
  }
  const data = {
    videoId: video.id, channelId: channel.id, title: d.title, description: d.description, tags: parseTags(d.tags),
    privacy: d.privacy, categoryId: d.categoryId, madeForKids: d.madeForKids === "on", thumbnailKey: d.thumbnailKey || null,
    publishAt, status: d.mode === "draft" ? ("DRAFT" as const) : ("SCHEDULED" as const),
    attempts: 0, nextAttemptAt: null, lastError: null, progress: 0,
  };

  let id = postId;
  if (id) {
    const existing = await prisma.scheduledPost.findFirst({ where: { id, userId: user.id } });
    if (!existing) return { error: "Post not found" };
    if (!["DRAFT", "SCHEDULED", "FAILED"].includes(existing.status)) return { error: "This post is already publishing or published and can't be edited." };
    if (existing.thumbnailKey && existing.thumbnailKey !== data.thumbnailKey) await deleteObject(existing.thumbnailKey);
    await prisma.scheduledPost.update({ where: { id }, data: { ...data, logs: { create: { message: d.mode === "draft" ? "Saved as draft" : `Rescheduled for ${publishAt.toISOString()}` } } } });
  } else {
    const created = await prisma.scheduledPost.create({ data: { ...data, userId: user.id, logs: { create: { message: d.mode === "draft" ? "Created as draft" : d.mode === "now" ? "Queued to publish now" : `Scheduled for ${publishAt.toISOString()}` } } } });
    id = created.id;
  }
  revalidatePath("/app");
  revalidatePath("/app/posts");
  redirect(`/app/posts/${id}`);
}

export async function deletePost(id: string) {
  const user = await requireUser();
  const post = await prisma.scheduledPost.findFirst({ where: { id, userId: user.id } });
  if (!post) return;
  if (post.status === "UPLOADING") throw new Error("Upload in progress. Wait for it to finish.");
  if (post.thumbnailKey) await deleteObject(post.thumbnailKey);
  await prisma.scheduledPost.delete({ where: { id } });
  revalidatePath("/app/posts");
  redirect("/app/posts");
}

export async function cancelPost(id: string) {
  const user = await requireUser();
  await prisma.scheduledPost.updateMany({ where: { id, userId: user.id, status: { in: ["SCHEDULED", "FAILED"] } }, data: { status: "DRAFT" } });
  await prisma.postLog.create({ data: { postId: id, message: "Cancelled, moved back to drafts" } }).catch(() => undefined);
  revalidatePath(`/app/posts/${id}`);
}

export async function retryPost(id: string) {
  const user = await requireUser();
  const r = await prisma.scheduledPost.updateMany({
    where: { id, userId: user.id, status: { in: ["FAILED", "DRAFT"] } },
    data: { status: "SCHEDULED", publishAt: new Date(), attempts: 0, nextAttemptAt: null, lastError: null, progress: 0 },
  });
  if (r.count) await prisma.postLog.create({ data: { postId: id, message: "Manual retry: queued to publish now" } });
  revalidatePath(`/app/posts/${id}`);
}
