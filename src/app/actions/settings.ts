"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { revoke } from "@/lib/youtube";

const schema = z.object({
  name: z.string().trim().min(2),
  shopName: z.string().trim().max(80),
  shopUrl: z.string().trim().url().or(z.literal("")),
  whatsapp: z.string().trim().max(30),
  defaultCta: z.string().trim().max(200),
  timezone: z.string().trim().min(1),
});

export async function saveSettings(_: unknown, fd: FormData) {
  const user = await requireUser();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: `${String(p.error.issues[0].path[0])}: ${p.error.issues[0].message}` };
  try { new Intl.DateTimeFormat("en", { timeZone: p.data.timezone }); } catch { return { error: "Unknown timezone" }; }
  await prisma.user.update({ where: { id: user.id }, data: { ...p.data, shopUrl: p.data.shopUrl || null, whatsapp: p.data.whatsapp || null } });
  revalidatePath("/app");
  return { ok: true };
}

export async function disconnectChannel(id: string) {
  const user = await requireUser();
  const ch = await prisma.youTubeChannel.findFirst({ where: { id, userId: user.id } });
  if (!ch) return;
  await revoke(ch);
  await prisma.youTubeChannel.delete({ where: { id } }); // cascades its scheduled posts
  revalidatePath("/app/settings");
}
