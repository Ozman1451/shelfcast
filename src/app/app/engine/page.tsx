import { EngineConsole } from "@/components/EngineConsole";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/session";

export default async function EnginePage() {
  await requireUser();
  return (
    <>
      <PageHeader title="ShelfCast Engine" sub="A simulated distributed cluster: data is split into replicated blocks across 8 disks, and a MapReduce job runs on parallel nodes to compute every seller's insights." />
      <EngineConsole />
    </>
  );
}
