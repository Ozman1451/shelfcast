import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "./db";

/** Current user or redirect to /login. Use in server components & actions. */
export async function requireUser() {
  const s = await auth();
  const id = s?.user?.id;
  if (!id) redirect("/login");
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) redirect("/login");
  return user;
}

/** For route handlers: returns user id or null. */
export async function userIdOrNull() {
  const s = await auth();
  return s?.user?.id ?? null;
}
