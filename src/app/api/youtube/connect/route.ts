import { NextResponse } from "next/server";
import { userIdOrNull } from "@/lib/session";
import { authUrl, connectDemo, isMock } from "@/lib/youtube";
import { sign } from "@/lib/crypto";

export async function GET() {
  const uid = await userIdOrNull();
  const base = process.env.APP_URL ?? "http://localhost:3000";
  if (!uid) return NextResponse.redirect(`${base}/login`);
  if (isMock()) {
    await connectDemo(uid);
    return NextResponse.redirect(`${base}/app/settings?connected=demo`);
  }
  if (!process.env.GOOGLE_CLIENT_ID) return NextResponse.redirect(`${base}/app/settings?error=${encodeURIComponent("GOOGLE_CLIENT_ID is not set in .env")}`);
  // CSRF-safe state: user id + timestamp, HMAC-signed
  const payload = `${uid}.${Date.now()}`;
  return NextResponse.redirect(authUrl(`${payload}.${sign(payload)}`));
}
