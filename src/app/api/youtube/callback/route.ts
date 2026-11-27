import { NextRequest, NextResponse } from "next/server";
import { userIdOrNull } from "@/lib/session";
import { connectFromCode } from "@/lib/youtube";
import { verifySig } from "@/lib/crypto";

export async function GET(req: NextRequest) {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const back = (q: string) => NextResponse.redirect(`${base}/app/settings?${q}`);
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`error=${encodeURIComponent("Google: " + sp.get("error"))}`);
  const [uid, ts, sig] = (sp.get("state") ?? "").split(".");
  const me = await userIdOrNull();
  if (!uid || !verifySig(`${uid}.${ts}`, sig ?? "") || uid !== me || Date.now() - Number(ts) > 15 * 60_000) return back("error=Invalid+or+expired+OAuth+state");
  try {
    const ch = await connectFromCode(uid, sp.get("code") ?? "");
    return back(`connected=${encodeURIComponent(ch.title)}`);
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message)}`);
  }
}
