import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    projects: projects.map((p: { id: string; name: string; updatedAt: Date; width: number; height: number }) => ({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      width: p.width,
      height: p.height,
    })),
  });
}
