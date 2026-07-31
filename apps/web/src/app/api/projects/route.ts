import { createProject } from "@/lib/projects/create-project";
import { jsonError } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const createBodySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
});

export async function GET() {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    projects: projects.map(
      (p: {
        id: string;
        name: string;
        updatedAt: Date;
        width: number;
        height: number;
      }) => ({
        id: p.id,
        name: p.name,
        updatedAt: p.updatedAt,
        width: p.width,
        height: p.height,
      }),
    ),
  });
}

export async function POST(req: Request) {
  const limited = enforceMutationRateLimit(req, "projects");
  if (limited) return limited;

  let name = "Proyecto sin título";
  try {
    const json = await req.json();
    const parsed = createBodySchema.safeParse(json);
    if (!parsed.success) {
      return jsonError("invalid body", 400, {
        details: parsed.error.flatten(),
      });
    }
    if (parsed.data.name) name = parsed.data.name;
  } catch {
    /* empty body ok */
  }

  const project = await createProject(name);

  return NextResponse.json({ project });
}
