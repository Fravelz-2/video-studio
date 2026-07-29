import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { templateDetail } from "@/lib/templates/serialize";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return NextResponse.json({ template: templateDetail(template) });
}

export async function DELETE(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "templates-delete");
  if (limited) return limited;

  const { id } = await params;
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (template.origin === "system") {
    return NextResponse.json(
      { error: "system template" },
      { status: 403 },
    );
  }

  await prisma.template.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
