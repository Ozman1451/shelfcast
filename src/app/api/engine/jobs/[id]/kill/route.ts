import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { userIdOrNull } from "@/lib/session";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await userIdOrNull())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { node } = z.object({ node: z.number().int().min(0).max(15) }).parse(await req.json());
  const job = await prisma.engineJob.findUnique({ where: { id } });
  if (!job || job.status !== "RUNNING") return NextResponse.json({ error: "Job is not running" }, { status: 409 });
  await prisma.engineJob.update({ where: { id }, data: { killNodes: { push: node } } });
  return NextResponse.json({ ok: true });
}
