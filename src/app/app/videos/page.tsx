import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { presignGet } from "@/lib/storage";
import { PageHeader } from "@/components/ui";
import { VideoUploader } from "@/components/VideoUploader";
import { VideoLibrary } from "@/components/VideoLibrary";

export default async function VideosPage({ searchParams }: { searchParams: Promise<{ product?: string; folder?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [products, videos] = await Promise.all([
    prisma.product.findMany({ where: { userId: user.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.video.findMany({
      where: { userId: user.id }, orderBy: { createdAt: "desc" },
      include: { product: { select: { id: true, name: true } }, posts: { select: { status: true, youtubeUrl: true }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
  ]);
  const withUrls = await Promise.all(videos.map(async (v) => ({
    id: v.id, title: v.title, fileName: v.fileName, size: Number(v.sizeBytes), durationSec: v.durationSec, folder: v.folder,
    product: v.product, lastStatus: v.posts[0]?.status ?? null, youtubeUrl: v.posts[0]?.youtubeUrl ?? null,
    url: await presignGet(v.storageKey), createdAt: v.createdAt.toISOString(),
  })));
  return (
    <>
      <PageHeader title="Videos" sub="Made your product video in CapCut, Canva or any AI tool? Upload it here, preview it, then schedule it." />
      <VideoUploader products={products} defaultProductId={sp.product} />
      <VideoLibrary videos={withUrls} products={products} initialFolder={sp.folder} />
    </>
  );
}
