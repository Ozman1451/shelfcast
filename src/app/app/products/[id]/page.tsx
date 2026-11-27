import { notFound } from "next/navigation";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { presignGet } from "@/lib/storage";
import { deleteImage, deleteProduct, updateImage } from "@/app/actions/products";
import { ProductForm, ANGLE_LABEL } from "@/components/ProductForm";
import { Button, Card, LinkButton, PageHeader } from "@/components/ui";
import { AngleSelect } from "@/components/AngleSelect";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await prisma.product.findFirst({ where: { id, userId: user.id }, include: { images: { orderBy: { order: "asc" } }, videos: true } });
  if (!p) notFound();
  const urls = await Promise.all(p.images.map((im) => presignGet(im.storageKey)));
  return (
    <>
      <PageHeader title={p.name} sub={`${p.images.length} photos · ${p.videos.length} videos`}>
        <LinkButton variant="secondary" href={`/app/videos?product=${p.id}`}>Upload video</LinkButton>
        <form action={deleteProduct.bind(null, p.id)}><Button variant="danger"><Trash2 className="size-4" /> Delete</Button></form>
      </PageHeader>

      {p.images.length > 0 && (
        <Card className="mb-6">
          <p className="mb-3 text-sm font-medium">Angles</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {p.images.map((im, i) => (
              <div key={im.id} className="overflow-hidden rounded-lg border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls[i]} alt={ANGLE_LABEL[im.angle]} className="aspect-square w-full object-cover" />
                <div className="flex items-center">
                  <AngleSelect value={im.angle} action={updateImage.bind(null, im.id)} />
                  <form action={deleteImage.bind(null, im.id)}><button className="px-2 text-muted hover:text-bad" aria-label="Delete image"><Trash2 className="size-3.5" /></button></form>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {p.videos.length > 0 && (
        <Card className="mb-6">
          <p className="mb-2 text-sm font-medium">Videos for this product</p>
          <ul className="space-y-1 text-sm">
            {p.videos.map((v) => <li key={v.id}><Link className="text-muted hover:text-text" href={`/app/posts/new?video=${v.id}`}>▶ {v.title}: schedule →</Link></li>)}
          </ul>
        </Card>
      )}

      <ProductForm product={p} />
    </>
  );
}
