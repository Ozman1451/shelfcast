import { prisma } from "./db";

/** Latest snapshot per published post for a user. */
export async function latestStats(userId: string) {
  const rows = await prisma.$queryRaw<{ postId: string; views: number; likes: number; comments: number }[]>`
    SELECT DISTINCT ON (s."postId") s."postId", s.views, s.likes, s.comments
    FROM "VideoStats" s JOIN "ScheduledPost" p ON p.id = s."postId"
    WHERE p."userId" = ${userId}
    ORDER BY s."postId", s."fetchedAt" DESC`;
  return new Map(rows.map((r) => [r.postId, r]));
}
