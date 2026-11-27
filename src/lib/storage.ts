/**
 * Object storage. Production: Cloudflare R2 (S3-compatible API, free tier).
 * Offline dev: STORAGE_DRIVER=local writes to ./uploads through the same
 * presigned-URL contract, so the browser code is identical for both.
 */
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { sign } from "./crypto";

export const driver = (process.env.STORAGE_DRIVER ?? "r2") as "r2" | "local";
const bucket = process.env.R2_BUCKET ?? "shelfcast";
export const LOCAL_ROOT = path.resolve(process.cwd(), "uploads");

let _s3: S3Client | null = null;
function s3() {
  if (!_s3) {
    _s3 = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _s3;
}

export function newKey(userId: string, kind: "images" | "videos" | "thumbnails", fileName: string) {
  const ext = path.extname(fileName).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 8);
  return `users/${userId}/${kind}/${randomUUID()}${ext}`;
}

function localUrl(key: string, method: "PUT" | "GET", ttl: number) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = sign(`${method}:${key}:${exp}`);
  return `/api/storage/${key}?m=${method}&exp=${exp}&sig=${sig}`;
}

export async function presignPut(key: string, contentType: string, ttl = 3600) {
  if (driver === "local") return localUrl(key, "PUT", ttl);
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), { expiresIn: ttl });
}

export async function presignGet(key: string, ttl = 3600) {
  if (driver === "local") return localUrl(key, "GET", ttl);
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: ttl });
}

export function localPath(key: string) {
  const p = path.resolve(LOCAL_ROOT, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("bad key");
  return p;
}

export async function getObjectStream(key: string): Promise<{ stream: Readable; size: number; contentType?: string }> {
  if (driver === "local") {
    const p = localPath(key);
    const st = await fs.stat(p);
    return { stream: createReadStream(p), size: st.size };
  }
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return { stream: r.Body as Readable, size: Number(r.ContentLength ?? 0), contentType: r.ContentType };
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  try {
    if (driver === "local") return { size: (await fs.stat(localPath(key))).size };
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: Number(r.ContentLength ?? 0) };
  } catch {
    return null;
  }
}

export async function deleteObject(key: string) {
  try {
    if (driver === "local") await fs.rm(localPath(key), { force: true });
    else await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (e) {
    console.warn("deleteObject failed", key, e);
  }
}

export async function putBuffer(key: string, body: Buffer, contentType: string) {
  if (driver === "local") {
    const p = localPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, body);
    return;
  }
  await s3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}
