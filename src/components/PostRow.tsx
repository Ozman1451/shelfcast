import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import type { PostStatus } from "@prisma/client";
import { StatusBadge } from "./ui";

export interface Row { id: string; title: string; status: PostStatus; publishAt: Date; youtubeUrl: string | null; channel: string; product: string | null; progress: number; lastError: string | null; views?: number }

export function PostRow({ r, tz }: { r: Row; tz: string }) {
  return (
    <Link href={`/app/posts/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-sm last:border-0 hover:bg-surface-2">
      <div className="w-24 shrink-0 font-mono text-xs text-muted">{formatInTimeZone(r.publishAt, tz, "dd MMM")}<br />{formatInTimeZone(r.publishAt, tz, "HH:mm")}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{r.title}</p>
        <p className="truncate text-xs text-muted">{r.product ?? "No product"} · {r.channel}{r.lastError && r.status === "FAILED" ? ` · ${r.lastError}` : ""}</p>
      </div>
      {r.status === "UPLOADING" && <span className="font-mono text-xs text-warn">{r.progress}%</span>}
      {r.views != null && r.status === "PUBLISHED" && <span className="font-mono text-xs text-muted">{r.views.toLocaleString()} views</span>}
      <StatusBadge status={r.status} />
      {r.youtubeUrl && <ExternalLink className="size-3.5 text-ok" />}
    </Link>
  );
}
