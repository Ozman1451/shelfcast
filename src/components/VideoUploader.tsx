"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import { uploadFile } from "@/lib/upload-client";
import { createVideo } from "@/app/actions/videos";
import { formatBytes } from "@/lib/utils";
import { Button, Card, Input, Label, Select } from "./ui";

function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { resolve(Number.isFinite(v.duration) ? v.duration : null); URL.revokeObjectURL(v.src); };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}

export function VideoUploader({ products, defaultProductId }: { products: { id: string; name: string }[]; defaultProductId?: string }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [productId, setProductId] = useState(defaultProductId ?? "");
  const [folder, setFolder] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f); setError(null);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
  }

  async function submit() {
    if (!file) return;
    setError(null); setPct(0);
    try {
      const [key, durationSec] = await Promise.all([uploadFile(file, "videos", setPct), readDuration(file)]);
      await createVideo({ key, title: title || file.name, fileName: file.name, contentType: file.type, size: file.size, durationSec, productId: productId || null, folder: folder || null });
      setFile(null); setTitle(""); setFolder(""); setPct(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message); setPct(null);
    }
  }

  return (
    <Card className="mb-8">
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <button type="button" onClick={() => ref.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted transition hover:border-accent/60 hover:text-text">
          <UploadCloud className="size-7" />
          {file ? <span className="text-text">{file.name}<br /><span className="text-xs text-muted">{formatBytes(file.size)}</span></span> : <>Drop a video or click<span className="text-xs">MP4, MOV or WebM · up to 2 GB</span></>}
        </button>
        <input ref={ref} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>Video name</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tote bag: 360° showcase" /></div>
          <div><Label>Product</Label>
            <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Not linked</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
          <div><Label>Folder</Label><Input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. Eid collection" /></div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button onClick={submit} disabled={!file || pct !== null}>{pct !== null ? `Uploading ${pct}%` : "Upload to library"}</Button>
            {pct !== null && <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"><div className="h-full grad-bg transition-all" style={{ width: `${pct}%` }} /></div>}
            {error && <p className="text-sm text-bad">{error}</p>}
          </div>
        </div>
      </div>
    </Card>
  );
}
