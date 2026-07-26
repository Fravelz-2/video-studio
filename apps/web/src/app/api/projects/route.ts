import { createProject } from "@/lib/projects/create-project";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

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
    const body = (await req.json()) as { name?: string };
    if (body.name?.trim()) name = body.name.trim();
  } catch {
    /* empty body ok */
  }

  const project = await createProject(name);

  return NextResponse.json({ project });
}
