"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteObject, headObject } from "@/lib/storage";

const createSchema = z.object({
  key: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  fileName: z.string().max(200),
  contentType: z.string().max(60),
  size: z.number().int().positive(),
  durationSec: z.number().nonnegative().nullable(),
  productId: z.string().nullable(),
  folder: z.string().trim().max(60).nullable(),
});

export async function createVideo(input: z.infer<typeof createSchema>) {
  const user = await requireUser();
  const d = createSchema.parse(input);
  if (!d.key.startsWith(`users/${user.id}/videos/`)) throw new Error("Invalid upload key");
  const head = await headObject(d.key);
  if (!head) throw new Error("Upload not found in storage. Please try again.");
  if (d.productId && !(await prisma.product.findFirst({ where: { id: d.productId, userId: user.id } }))) throw new Error("Unknown product");
  const v = await prisma.video.create({
    data: { userId: user.id, storageKey: d.key, title: d.title, fileName: d.fileName, contentType: d.contentType, sizeBytes: BigInt(head.size), durationSec: d.durationSec, productId: d.productId, folder: d.folder || null },
  });
  revalidatePath("/app/videos");
  return v.id;
}

export async function updateVideo(id: string, fd: FormData) {
  const user = await requireUser();
  const title = String(fd.get("title") ?? "").trim();
  const productId = String(fd.get("productId") ?? "") || null;
  const folder = String(fd.get("folder") ?? "").trim() || null;
  if (productId && !(await prisma.product.findFirst({ where: { id: productId, userId: user.id } }))) return;
  await prisma.video.updateMany({ where: { id, userId: user.id }, data: { ...(title && { title }), productId, folder } });
  revalidatePath("/app/videos");
}

export async function deleteVideo(id: string) {
  const user = await requireUser();
  const v = await prisma.video.findFirst({ where: { id, userId: user.id }, include: { posts: { where: { status: { in: ["PENDING", "UPLOADING"] } } } } });
  if (!v) return;
  if (v.posts.length) throw new Error("This video is being published right now. Try again in a minute.");
  await deleteObject(v.storageKey);
  await prisma.video.delete({ where: { id } });
  revalidatePath("/app/videos");
}
