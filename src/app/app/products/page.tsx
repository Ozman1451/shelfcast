import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { presignGet } from "@/lib/storage";
import { Card, Empty, LinkButton, PageHeader } from "@/components/ui";

export default async function ProductsPage() {
  const user = await requireUser();
  const products = await prisma.product.findMany({
    where: { userId: user.id }, orderBy: { createdAt: "desc" },
    include: { images: { orderBy: { order: "asc" }, take: 1 }, _count: { select: { images: true, videos: true } } },
  });
  const covers = await Promise.all(products.map((p) => (p.images[0] ? presignGet(p.images[0].storageKey) : null)));
  return (
    <>
      <PageHeader title="Products" sub="Your catalog. Every video you schedule can be linked to a product.">
        <LinkButton href="/app/products/new"><Plus className="size-4" /> New product</LinkButton>
      </PageHeader>
      {products.length === 0 ? (
        <Empty title="No products yet" sub="Add a product with photos from every angle, then attach the video you made for it.">
          <LinkButton href="/app/products/new">Add your first product</LinkButton>
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p, i) => (
            <Link key={p.id} href={`/app/products/${p.id}`}>
              <Card className="group overflow-hidden p-0 transition hover:border-muted">
                <div className="aspect-[4/3] bg-surface-2">
                  {covers[i] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={covers[i]!} alt="" className="size-full object-cover transition group-hover:scale-[1.02]" />}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{p.name}</p>
                    {p.price && <span className="shrink-0 font-mono text-sm text-accent-2">{p.price}</span>}
                  </div>
                  <p className="mt-1 text-xs text-muted">{p._count.images} photos · {p._count.videos} videos{p.category ? ` · ${p.category}` : ""}</p>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
