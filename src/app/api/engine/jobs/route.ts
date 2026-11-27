import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { userIdOrNull } from "@/lib/session";

const body = z.object({ nodes: z.number().int().min(1).max(8), failNode: z.number().int().min(0).max(7).nullable() });

export async function POST(req: NextRequest) {
  if (!(await userIdOrNull())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const p = body.safeParse(await req.json());
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (p.data.failNode != null && p.data.failNode >= p.data.nodes) return NextResponse.json({ error: "Fail node must be one of the running nodes" }, { status: 400 });
  if (await prisma.engineJob.findFirst({ where: { status: { in: ["QUEUED", "RUNNING"] } } })) return NextResponse.json({ error: "A job is already running" }, { status: 409 });
  const job = await prisma.engineJob.create({ data: { nodes: p.data.nodes, failNode: p.data.failNode, trigger: "dashboard" } });
  return NextResponse.json({ id: job.id });
}
