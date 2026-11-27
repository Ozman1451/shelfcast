/**
 * YouTube Data API v3 + Google OAuth 2.0.
 * MOCK_YOUTUBE=1 swaps in a fake channel / fake upload so the whole flow can be
 * demoed without a Google Cloud project. Everything else (storage streaming,
 * status machine, retries, stats) runs exactly the same.
 */
import { google, type youtube_v3 } from "googleapis";
import type { Readable } from "node:stream";
import { randomBytes } from "node:crypto";
import type { YouTubeChannel } from "@prisma/client";
import { prisma } from "./db";
import { encrypt, decrypt } from "./crypto";

export const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

export const isMock = () => process.env.MOCK_YOUTUBE === "1";

export function oauthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI ?? `${process.env.APP_URL}/api/youtube/callback`,
  );
}

export function authUrl(state: string) {
  return oauthClient().generateAuthUrl({
    access_type: "offline", // → refresh token, so uploads work while the user is away
    prompt: "consent", // always re-issue the refresh token
    include_granted_scopes: true,
    scope: SCOPES,
    state,
  });
}

/** Exchange the OAuth code, look up the channel, store tokens encrypted. */
export async function connectFromCode(userId: string, code: string) {
  const client = oauthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  const yt = google.youtube({ version: "v3", auth: client });
  const res = await yt.channels.list({ part: ["snippet"], mine: true });
  const ch = res.data.items?.[0];
  if (!ch?.id) throw new Error("This Google account has no YouTube channel. Create one at youtube.com first.");
  const existing = await prisma.youTubeChannel.findUnique({ where: { userId_channelId: { userId, channelId: ch.id } } });
  const data = {
    title: ch.snippet?.title ?? "YouTube channel",
    thumbnailUrl: ch.snippet?.thumbnails?.default?.url ?? null,
    accessTokenEnc: tokens.access_token ? encrypt(tokens.access_token) : null,
    // Google only returns a refresh token on first consent; keep the old one otherwise.
    refreshTokenEnc: tokens.refresh_token ? encrypt(tokens.refresh_token) : existing?.refreshTokenEnc ?? null,
    tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    scopes: tokens.scope ?? SCOPES.join(" "),
  };
  return prisma.youTubeChannel.upsert({
    where: { userId_channelId: { userId, channelId: ch.id } },
    create: { userId, channelId: ch.id, ...data },
    update: data,
  });
}

export async function connectDemo(userId: string) {
  return prisma.youTubeChannel.upsert({
    where: { userId_channelId: { userId, channelId: "UC_demo_channel" } },
    create: { userId, channelId: "UC_demo_channel", title: "My Shop (demo channel)", isDemo: true },
    update: {},
  });
}

/** OAuth client for a stored channel; refreshed tokens are persisted (encrypted). */
export function clientFor(channel: YouTubeChannel) {
  const client = oauthClient();
  client.setCredentials({
    access_token: channel.accessTokenEnc ? decrypt(channel.accessTokenEnc) : undefined,
    refresh_token: channel.refreshTokenEnc ? decrypt(channel.refreshTokenEnc) : undefined,
    expiry_date: channel.tokenExpiry?.getTime(),
  });
  client.on("tokens", async (t) => {
    await prisma.youTubeChannel.update({
      where: { id: channel.id },
      data: {
        accessTokenEnc: t.access_token ? encrypt(t.access_token) : undefined,
        refreshTokenEnc: t.refresh_token ? encrypt(t.refresh_token) : undefined,
        tokenExpiry: t.expiry_date ? new Date(t.expiry_date) : undefined,
      },
    });
  });
  return client;
}

export async function revoke(channel: YouTubeChannel) {
  if (channel.isDemo || isMock()) return;
  const token = channel.refreshTokenEnc ? decrypt(channel.refreshTokenEnc) : channel.accessTokenEnc ? decrypt(channel.accessTokenEnc) : null;
  if (token) await oauthClient().revokeToken(token).catch(() => undefined);
}

export interface UploadInput {
  channel: YouTubeChannel;
  stream: Readable;
  size: number;
  title: string;
  description: string;
  tags: string[];
  privacy: "public" | "unlisted" | "private";
  categoryId?: string;
  madeForKids?: boolean;
  onProgress?: (pct: number) => void;
}

export async function uploadVideo(input: UploadInput): Promise<{ videoId: string; url: string; privacy: string }> {
  if (input.channel.isDemo || isMock()) return mockUpload(input);
  const yt = google.youtube({ version: "v3", auth: clientFor(input.channel) });
  const res = await yt.videos.insert(
    {
      part: ["snippet", "status"],
      notifySubscribers: true,
      requestBody: {
        snippet: {
          title: input.title.slice(0, 100),
          description: input.description.slice(0, 5000),
          tags: input.tags,
          categoryId: input.categoryId ?? "22",
        },
        status: { privacyStatus: input.privacy, selfDeclaredMadeForKids: input.madeForKids ?? false },
      },
      media: { body: input.stream },
    },
    {
      // googleapis uses a resumable upload for media bodies
      onUploadProgress: (e: { bytesRead: number }) => input.size && input.onProgress?.(Math.min(99, Math.round((e.bytesRead / input.size) * 100))),
    },
  );
  const id = res.data.id!;
  return { videoId: id, url: `https://www.youtube.com/watch?v=${id}`, privacy: res.data.status?.privacyStatus ?? input.privacy };
}

export async function setThumbnail(channel: YouTubeChannel, videoId: string, stream: Readable, mimeType: string) {
  if (channel.isDemo || isMock()) return;
  const yt = google.youtube({ version: "v3", auth: clientFor(channel) });
  await yt.thumbnails.set({ videoId, media: { mimeType, body: stream } });
}

export async function fetchStats(channel: YouTubeChannel, videoIds: string[]) {
  const out = new Map<string, { views: number; likes: number; comments: number }>();
  if (!videoIds.length) return out;
  if (channel.isDemo || isMock()) return out; // demo stats are simulated by the worker
  const yt = google.youtube({ version: "v3", auth: clientFor(channel) });
  for (let i = 0; i < videoIds.length; i += 50) {
    const res = await yt.videos.list({ part: ["statistics"], id: videoIds.slice(i, i + 50) });
    for (const v of res.data.items ?? ([] as youtube_v3.Schema$Video[])) {
      out.set(v.id!, {
        views: Number(v.statistics?.viewCount ?? 0),
        likes: Number(v.statistics?.likeCount ?? 0),
        comments: Number(v.statistics?.commentCount ?? 0),
      });
    }
  }
  return out;
}

async function mockUpload(input: UploadInput) {
  // Really read the bytes from storage (proves the R2 → YouTube streaming path), then fake the API.
  let read = 0;
  for await (const chunk of input.stream) {
    read += (chunk as Buffer).length;
    input.onProgress?.(input.size ? Math.min(99, Math.round((read / input.size) * 100)) : 50);
    await new Promise((r) => setTimeout(r, Number(process.env.MOCK_UPLOAD_DELAY_MS ?? 15)));
  }
  if (/\bfail\b/i.test(input.title)) throw new Error("Demo mode: simulated YouTube error (title contains 'fail')");
  const id = "demo" + randomBytes(4).toString("hex");
  return { videoId: id, url: `https://www.youtube.com/watch?v=${id}`, privacy: input.privacy };
}
