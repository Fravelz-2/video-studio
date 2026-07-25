import { safeJsonParse } from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const job = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const payload = safeJsonParse(job.payloadJson);
  if (!payload.ok) {
    return NextResponse.json(
      { error: "corrupt job payload" },
      { status: 400 },
    );
  }

  let result = null;
  if (job.resultJson) {
    const parsed = safeJsonParse(job.resultJson);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: "corrupt job result" },
        { status: 400 },
      );
    }
    result = parsed.value;
  }

  return NextResponse.json({
    job: {
      ...job,
      payload: payload.value,
      result,
    },
  });
}
