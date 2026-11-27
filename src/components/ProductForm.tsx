"use client";
import { useActionState, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { saveProduct, type ProductState } from "@/app/actions/products";
import { uploadFile } from "@/lib/upload-client";
import { Button, Card, Input, Label, Select, Textarea } from "./ui";

export const ANGLE_LABEL: Record<string, string> = { FRONT: "Front", BACK: "Back", LEFT: "Left side", RIGHT: "Right side", TOP: "Top", DETAIL: "Close-up", LIFESTYLE: "In use", OTHER: "Other" };
const ANGLES = Object.keys(ANGLE_LABEL);

type Pending = { id: string; preview: string; key?: string; angle: string; pct: number; error?: string };

export interface ProductInitial { id: string; name: string; price: string | null; category: string | null; description: string; tags: string[]; shopLink: string | null }

export function ProductForm({ product }: { product?: ProductInitial }) {
  const [state, action, saving] = useActionState<ProductState, FormData>(saveProduct.bind(null, product?.id ?? null), undefined);
  const [imgs, setImgs] = useState<Pending[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = imgs.some((i) => !i.key && !i.error);

  function addFiles(files: FileList | null) {
    if (!files) return;
    [...files].forEach((file, n) => {
      const id = crypto.randomUUID();
      const angle = ANGLES[Math.min(imgs.length + n, 6)] ?? "OTHER";
      setImgs((s) => [...s, { id, preview: URL.createObjectURL(file), angle, pct: 0 }]);
      uploadFile(file, "images", (pct) => setImgs((s) => s.map((i) => (i.id === id ? { ...i, pct } : i))))
        .then((key) => setImgs((s) => s.map((i) => (i.id === id ? { ...i, key, pct: 100 } : i))))
        .catch((e) => setImgs((s) => s.map((i) => (i.id === id ? { ...i, error: e.message } : i))));
    });
  }

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card className="space-y-4">
        <div><Label htmlFor="name">Product name</Label><Input id="name" name="name" defaultValue={product?.name} required placeholder="e.g. Hand-stitched leather tote" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><Label htmlFor="price">Price</Label><Input id="price" name="price" defaultValue={product?.price ?? ""} placeholder="Rs 4,500" /></div>
          <div><Label htmlFor="category">Category</Label><Input id="category" name="category" defaultValue={product?.category ?? ""} placeholder="Bags" /></div>
        </div>
        <div><Label htmlFor="description">Description</Label><Textarea id="description" name="description" rows={6} defaultValue={product?.description} placeholder="Material, sizes, colours, delivery…" /></div>
        <div><Label htmlFor="tags">Tags (comma separated)</Label><Input id="tags" name="tags" defaultValue={product?.tags.join(", ")} placeholder="leather bag, handmade, gift" /></div>
        <div><Label htmlFor="shopLink">Product link</Label><Input id="shopLink" name="shopLink" defaultValue={product?.shopLink ?? ""} placeholder="https://myshop.com/products/tote" /></div>
      </Card>

      <div className="space-y-4">
        <Card>
          <Label>{product ? "Add more angles" : "Product photos (all angles)"}</Label>
          <button type="button" onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
            className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-sm text-muted transition hover:border-accent/60 hover:text-text">
            <ImagePlus className="size-6" />
            Drop images or click to choose
            <span className="text-xs">JPG, PNG or WebP · front, back, sides, close-ups</span>
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          {imgs.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {imgs.map((im) => (
                <div key={im.id} className="relative overflow-hidden rounded-lg border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.preview} alt="" className="aspect-square w-full object-cover" />
                  {!im.key && !im.error && <div className="absolute inset-0 grid place-items-center bg-black/60 text-xs"><Loader2 className="size-4 animate-spin" />{im.pct}%</div>}
                  {im.error && <div className="absolute inset-0 grid place-items-center bg-bad/70 p-2 text-center text-xs">{im.error}</div>}
                  <button type="button" onClick={() => setImgs((s) => s.filter((x) => x.id !== im.id))} className="absolute right-1 top-1 rounded-full bg-black/70 p-1"><X className="size-3" /></button>
                  <Select value={im.angle} onChange={(e) => setImgs((s) => s.map((x) => (x.id === im.id ? { ...x, angle: e.target.value } : x)))} className="h-8 rounded-none border-0 border-t text-xs">
                    {ANGLES.map((a) => <option key={a} value={a}>{ANGLE_LABEL[a]}</option>)}
                  </Select>
                </div>
              ))}
            </div>
          )}
        </Card>
        <input type="hidden" name="newImages" value={JSON.stringify(imgs.filter((i) => i.key).map((i) => ({ key: i.key, angle: i.angle })))} />
        {state?.error && <p className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
        <Button className="w-full" disabled={saving || uploading}>{uploading ? "Uploading photos…" : saving ? "Saving…" : product ? "Save changes" : "Create product"}</Button>
      </div>
    </form>
  );
}
