"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ImageAngle } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteObject } from "@/lib/storage";

const ANGLES = ["FRONT", "BACK", "LEFT", "RIGHT", "TOP", "DETAIL", "LIFESTYLE", "OTHER"] as const;

const productSchema = z.object({
  name: z.string().trim().min(2, "Product name is required").max(120),
  price: z.string().trim().max(40).optional(),
  category: z.string().trim().max(60).optional(),
  description: z.string().trim().max(4000).default(""),
  tags: z.string().default(""),
  shopLink: z.string().trim().url("Shop link must be a full URL (https://…)").optional().or(z.literal("")),
});

const imagesSchema = z.array(z.object({ key: z.string().min(1), angle: z.enum(ANGLES) })).max(20);

export type ProductState = { error?: string; ok?: boolean } | undefined;

function parseTags(s: string) {
  return [...new Set(s.split(/[,\n#]/).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
}

export async function saveProduct(productId: string | null, _: ProductState, fd: FormData): Promise<ProductState> {
  const user = await requireUser();
  const parsed = productSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const imgs = imagesSchema.safeParse(JSON.parse(String(fd.get("newImages") ?? "[]")));
  if (!imgs.success) return { error: "Invalid images" };
  const { tags, shopLink, ...rest } = parsed.data;
  const data = { ...rest, price: rest.price || null, category: rest.category || null, shopLink: shopLink || null, tags: parseTags(tags) };

  let id = productId;
  if (id) {
    const own = await prisma.product.findFirst({ where: { id, userId: user.id }, include: { _count: { select: { images: true } } } });
    if (!own) return { error: "Product not found" };
    await prisma.product.update({ where: { id }, data });
    if (imgs.data.length)
      await prisma.productImage.createMany({ data: imgs.data.map((im, i) => ({ productId: id!, storageKey: im.key, angle: im.angle as ImageAngle, order: own._count.images + i })) });
  } else {
    const p = await prisma.product.create({
      data: { ...data, userId: user.id, images: { create: imgs.data.map((im, i) => ({ storageKey: im.key, angle: im.angle as ImageAngle, order: i })) } },
    });
    id = p.id;
  }
  revalidatePath("/app/products");
  redirect(`/app/products/${id}`);
}

export async function deleteProduct(id: string) {
  const user = await requireUser();
  const p = await prisma.product.findFirst({ where: { id, userId: user.id }, include: { images: true } });
  if (!p) return;
  await Promise.all(p.images.map((im) => deleteObject(im.storageKey)));
  await prisma.product.delete({ where: { id } });
  revalidatePath("/app/products");
  redirect("/app/products");
}

export async function updateImage(imageId: string, angle: string) {
  const user = await requireUser();
  const a = z.enum(ANGLES).parse(angle);
  await prisma.productImage.updateMany({ where: { id: imageId, product: { userId: user.id } }, data: { angle: a } });
  revalidatePath("/app/products");
}

export async function deleteImage(imageId: string) {
  const user = await requireUser();
  const im = await prisma.productImage.findFirst({ where: { id: imageId, product: { userId: user.id } } });
  if (!im) return;
  await deleteObject(im.storageKey);
  await prisma.productImage.delete({ where: { id: imageId } });
  revalidatePath(`/app/products/${im.productId}`);
}
