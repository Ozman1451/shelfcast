"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarPlus, ExternalLink, Pencil, Play, Trash2, X } from "lucide-react";
import type { PostStatus } from "@prisma/client";
import { deleteVideo, updateVideo } from "@/app/actions/videos";
import { formatBytes, cn } from "@/lib/utils";
import { Button, Card, Empty, Input, Label, LinkButton, Select, StatusBadge } from "./ui";

export interface LibVideo { id: string; title: string; fileName: string; size: number; durationSec: number | null; folder: string | null; product: { id: string; name: string } | null; lastStatus: PostStatus | null; youtubeUrl: string | null; url: string; createdAt: string }

const dur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

export function VideoLibrary({ videos, products, initialFolder }: { videos: LibVideo[]; products: { id: string; name: string }[]; initialFolder?: string }) {
  const [folder, setFolder] = useState<string>(initialFolder ?? "all");
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<LibVideo | null>(null);
  const [editing, setEditing] = useState<LibVideo | null>(null);
  const [pending, start] = useTransition();
  const folders = useMemo(() => [...new Set(videos.map((v) => v.folder).filter(Boolean))] as string[], [videos]);
  const shown = videos.filter((v) => (folder === "all" || (folder === "none" ? !v.folder : v.folder === folder)) && (!q || `${v.title} ${v.product?.name ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  if (!videos.length) return <Empty title="Your video library is empty" sub="Upload the first product video above. You can preview it here before scheduling." />;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["all", ...folders, "none"].map((f) => (
          <button key={f} onClick={() => setFolder(f)} className={cn("rounded-full border px-3 py-1 text-xs", folder === f ? "border-accent/60 bg-accent/10 text-text" : "border-border text-muted hover:text-text")}>
            {f === "all" ? `All (${videos.length})` : f === "none" ? "No folder" : f}
          </button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search videos…" className="ml-auto h-8 w-56" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((v) => (
          <Card key={v.id} className="overflow-hidden p-0">
            <button onClick={() => setPreview(v)} className="group relative block aspect-video w-full bg-black">
              <video src={`${v.url}#t=0.5`} preload="metadata" muted className="size-full object-cover opacity-80" />
              <span className="absolute inset-0 grid place-items-center"><span className="grid size-11 place-items-center rounded-full bg-black/60 transition group-hover:scale-110"><Play className="size-5 fill-white" /></span></span>
              {v.durationSec != null && <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 font-mono text-xs">{dur(v.durationSec)}</span>}
            </button>
            <div className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium leading-snug">{v.title}</p>
                {v.lastStatus && <StatusBadge status={v.lastStatus} />}
              </div>
              <p className="text-xs text-muted">{v.product ? v.product.name : "No product"} · {formatBytes(v.size)}{v.folder ? ` · ${v.folder}` : ""}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <LinkButton href={`/app/posts/new?video=${v.id}`} className="h-8 px-3 text-xs"><CalendarPlus className="size-3.5" /> Schedule</LinkButton>
                <Button variant="secondary" className="h-8 px-3 text-xs" onClick={() => setEditing(v)}><Pencil className="size-3.5" /></Button>
                <Button variant="secondary" className="h-8 px-3 text-xs" disabled={pending} onClick={() => confirm(`Delete "${v.title}"? Scheduled posts for it are removed too.`) && start(() => deleteVideo(v.id).catch((e) => alert(e.message)))}><Trash2 className="size-3.5" /></Button>
                {v.youtubeUrl && <a href={v.youtubeUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-ok hover:underline">YouTube <ExternalLink className="size-3" /></a>}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setPreview(null)}>
          <div className="w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><p className="font-medium">{preview.title}</p><button onClick={() => setPreview(null)}><X /></button></div>
            <video src={preview.url} controls autoPlay className="max-h-[75vh] w-full rounded-xl bg-black" />
            <div className="mt-3 flex justify-end"><Link href={`/app/posts/new?video=${preview.id}`} className="text-sm text-accent hover:underline">Looks good: schedule it →</Link></div>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setEditing(null)}>
          <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <form action={(fd) => start(async () => { await updateVideo(editing.id, fd); setEditing(null); })} className="space-y-3">
              <p className="font-medium">Edit video</p>
              <div><Label>Name</Label><Input name="title" defaultValue={editing.title} /></div>
              <div><Label>Product</Label>
                <Select name="productId" defaultValue={editing.product?.id ?? ""}>
                  <option value="">Not linked</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
              <div><Label>Folder</Label><Input name="folder" defaultValue={editing.folder ?? ""} /></div>
              <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button disabled={pending}>Save</Button></div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
