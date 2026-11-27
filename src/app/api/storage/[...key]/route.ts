/** Local storage driver endpoint (STORAGE_DRIVER=local). Mirrors R2 presigned PUT/GET, incl. HTTP Range for video seeking. */
import { NextRequest } from "next/server";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { driver, localPath } from "@/lib/storage";
import { verifySig } from "@/lib/crypto";

const MIME: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };

function check(req: NextRequest, key: string, method: string) {
  if (driver !== "local") return false;
  const u = req.nextUrl.searchParams;
  const exp = Number(u.get("exp"));
  return u.get("m") === method && exp > Date.now() / 1000 && verifySig(`${method}:${key}:${exp}`, u.get("sig") ?? "");
}

type Ctx = { params: Promise<{ key: string[] }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  const key = (await params).key.join("/");
  if (!check(req, key, "PUT")) return new Response("Forbidden", { status: 403 });
  const p = localPath(key);
  await fs.mkdir(path.dirname(p), { recursive: true });
  const buf = Buffer.from(await req.arrayBuffer());
  await fs.writeFile(p, buf);
  return new Response(null, { status: 200 });
}

export async function GET(req: NextRequest, { params }: Ctx) {
  const key = (await params).key.join("/");
  if (!check(req, key, "GET")) return new Response("Forbidden", { status: 403 });
  const p = localPath(key);
  let size: number;
  try { size = (await fs.stat(p)).size; } catch { return new Response("Not found", { status: 404 }); }
  const type = MIME[path.extname(p).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.get("range");
  const m = range?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const body = Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream;
    return new Response(body, { status: 206, headers: { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1) } });
  }
  const body = Readable.toWeb(createReadStream(p)) as ReadableStream;
  return new Response(body, { headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" } });
}
