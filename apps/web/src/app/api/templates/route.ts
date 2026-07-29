import { createTemplateBodySchema } from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { createTemplateFromProject } from "@/lib/templates/create-from-project";
import { ensureSystemTemplates } from "@/lib/templates/ensure-system";
import { templateListItem } from "@/lib/templates/serialize";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

export async function GET() {
  await ensureSystemTemplates();
  const templates = await prisma.template.findMany({
    orderBy: [{ origin: "asc" }, { updatedAt: "desc" }],
  });
  return NextResponse.json({
    templates: templates.map(templateListItem),
  });
}

export async function POST(req: Request) {
  const limited = enforceMutationRateLimit(req, "templates");
  if (limited) return limited;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = createTemplateBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await createTemplateFromProject(parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }

  return NextResponse.json({ template: templateListItem(result.template) });
}
