"use server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { prisma } from "@/lib/db";

export type FormState = { error?: string } | undefined;

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name is too short"),
  shopName: z.string().trim().max(80).optional(),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, shopName, email, password } = parsed.data;
  if (await prisma.user.findUnique({ where: { email } })) return { error: "An account with this email already exists" };
  await prisma.user.create({ data: { name, email, shopName: shopName || null, passwordHash: await bcrypt.hash(password, 10) } });
  await signIn("credentials", { email, password, redirectTo: "/app" });
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await signIn("credentials", { email: String(fd.get("email") ?? "").toLowerCase(), password: fd.get("password"), redirectTo: "/app" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Wrong email or password" };
    throw e; // NEXT_REDIRECT
  }
}

export async function logout() {
  await signOut({ redirectTo: "/" });
}
