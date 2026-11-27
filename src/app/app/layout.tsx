import { requireUser } from "@/lib/session";
import { Sidebar } from "@/components/Sidebar";
import { isMockYouTube } from "@/lib/utils";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="md:flex">
      <Sidebar user={{ name: user.name, shopName: user.shopName }} demo={isMockYouTube()} />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
