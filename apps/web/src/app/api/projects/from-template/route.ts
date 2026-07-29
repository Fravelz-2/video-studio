import { fromTemplateBodySchema } from "@video-studio/core";
import { NextResponse } from "next/server";
import { instantiateTemplate } from "@/lib/templates/instantiate";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const limited = enforceMutationRateLimit(req, "projects-from-template");
  if (limited) return limited;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = fromTemplateBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await instantiateTemplate(parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }

  return NextResponse.json({
    project: result.project,
    warnings: result.warnings,
  });
}
