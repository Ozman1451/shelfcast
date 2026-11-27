"use client";
import { useActionState, useRef, useState } from "react";
import { ImagePlus, Sparkles, X } from "lucide-react";
import { savePost, type PostState } from "@/app/actions/posts";
import { uploadFile } from "@/lib/upload-client";
import { Button, Card, Input, Label, Select, Textarea } from "./ui";

const CATEGORIES: [string, string][] = [["22", "People & Blogs"], ["26", "Howto & Style"], ["28", "Science & Technology"], ["24", "Entertainment"], ["2", "Autos & Vehicles"], ["17", "Sports"], ["19", "Travel & Events"], ["15", "Pets & Animals"]];

export interface PostFormInit {
  postId?: string; videoId: string; videoTitle: string; videoUrl: string; channels: { id: string; title: string; isDemo: boolean }[];
  channelId?: string; title: string; description: string; tags: string; privacy: string; categoryId: string; madeForKids: boolean;
  publishAtLocal: string; thumbnailKey?: string | null; thumbnailUrl?: string | null; timezone: string;
  suggestion?: { label: string; local: string; lift: number } | null;
}

export function PostForm({ init }: { init: PostFormInit }) {
  const [state, action, pending] = useActionState<PostState, FormData>(savePost.bind(null, init.postId ?? null), undefined);
  const [when, setWhen] = useState(init.publishAtLocal);
  const [title, setTitle] = useState(init.title);
  const [desc, setDesc] = useState(init.description);
  const [thumb, setThumb] = useState<{ key: string; url: string } | null>(init.thumbnailKey && init.thumbnailUrl ? { key: init.thumbnailKey, url: init.thumbnailUrl } : null);
  const [thumbErr, setThumbErr] = useState<string | null>(null);
  const [thumbBusy, setThumbBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  async function pickThumb(f?: File) {
    if (!f) return;
    setThumbErr(null); setThumbBusy(true);
    try { const key = await uploadFile(f, "thumbnails"); setThumb({ key, url: URL.createObjectURL(f) }); }
    catch (e) { setThumbErr((e as Error).message); }
    finally { setThumbBusy(false); }
  }

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <input type="hidden" name="videoId" value={init.videoId} />
      <input type="hidden" name="thumbnailKey" value={thumb?.key ?? ""} />
      <Card className="space-y-4">
        <div>
          <div className="flex justify-between"><Label>YouTube title</Label><span className={`text-xs ${title.length > 100 ? "text-bad" : "text-muted"}`}>{title.length}/100</span></div>
          <Input name="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div>
          <div className="flex justify-between"><Label>Description</Label><span className="text-xs text-muted">{desc.length}/5000</span></div>
          <Textarea name="description" rows={10} value={desc} onChange={(e) => setDesc(e.target.value)} className="font-mono text-xs leading-relaxed" />
        </div>
        <div><Label>Tags (comma separated)</Label><Input name="tags" defaultValue={init.tags} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><Label>Visibility</Label>
            <Select name="privacy" defaultValue={init.privacy}><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></Select>
          </div>
          <div><Label>Category</Label><Select name="categoryId" defaultValue={init.categoryId}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
          <label className="flex items-end gap-2 pb-2 text-sm text-muted"><input type="checkbox" name="madeForKids" defaultChecked={init.madeForKids} className="size-4 accent-[var(--accent)]" /> Made for kids</label>
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="overflow-hidden p-0">
          <video src={init.videoUrl} controls preload="metadata" className="aspect-video w-full bg-black" />
          <p className="px-4 py-3 text-sm text-muted">{init.videoTitle}</p>
        </Card>
        <Card className="space-y-4">
          <div><Label>Channel</Label>
            {init.channels.length ? (
              <Select name="channelId" defaultValue={init.channelId ?? init.channels[0].id}>{init.channels.map((c) => <option key={c.id} value={c.id}>{c.title}{c.isDemo ? " (demo)" : ""}</option>)}</Select>
            ) : <p className="text-sm text-bad">No channel connected. <a className="underline" href="/app/settings">Connect YouTube</a></p>}
          </div>
          <div>
            <Label>Publish at ({init.timezone})</Label>
            <Input type="datetime-local" name="publishAtLocal" value={when} onChange={(e) => setWhen(e.target.value)} />
            {init.suggestion && (
              <button type="button" onClick={() => setWhen(init.suggestion!.local)} className="mt-2 flex w-full items-center gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-left text-xs">
                <Sparkles className="size-4 shrink-0 text-accent" />
                <span>Best time for your audience: <b>{init.suggestion.label}</b> ({init.suggestion.lift.toFixed(1)}× your average views). Tap to use.</span>
              </button>
            )}
          </div>
          <div>
            <Label>Custom thumbnail (optional)</Label>
            {thumb ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb.url} alt="" className="aspect-video w-full rounded-lg object-cover" />
                <button type="button" onClick={() => setThumb(null)} className="absolute right-2 top-2 rounded-full bg-black/70 p-1"><X className="size-3" /></button>
              </div>
            ) : (
              <button type="button" onClick={() => ref.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border py-4 text-sm text-muted hover:text-text">
                <ImagePlus className="size-4" /> {thumbBusy ? "Uploading…" : "JPG/PNG · 1280×720 · max 2 MB"}
              </button>
            )}
            <input ref={ref} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => pickThumb(e.target.files?.[0])} />
            {thumbErr && <p className="mt-1 text-xs text-bad">{thumbErr}</p>}
          </div>
          {state?.error && <p className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
          <div className="grid gap-2">
            <Button name="mode" value="schedule" disabled={pending || thumbBusy || !init.channels.length}>{init.postId ? "Save & reschedule" : "Schedule"}</Button>
            <div className="grid grid-cols-2 gap-2">
              <Button name="mode" value="now" variant="secondary" disabled={pending || thumbBusy || !init.channels.length}>Publish now</Button>
              <Button name="mode" value="draft" variant="secondary" disabled={pending || thumbBusy || !init.channels.length}>Save draft</Button>
            </div>
          </div>
        </Card>
      </div>
    </form>
  );
}
