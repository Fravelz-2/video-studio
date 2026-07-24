import Link from "next/link";
import { prisma } from "@video-studio/db";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Proyectos</h1>
        <Link href="/" className="text-sm text-accent">
          Automate
        </Link>
      </div>
      <ul className="space-y-2">
        {projects.length === 0 ? (
          <li className="text-muted">Aún no hay proyectos (sube uno en /).</li>
        ) : (
          projects.map((p) => (
            <li
              key={p.id}
              className="rounded-lg border border-border bg-panel px-4 py-3"
            >
              <Link
                href={`/projects/${p.id}`}
                className="font-medium hover:text-accent"
              >
                {p.name}
              </Link>
              <p className="font-mono text-xs text-muted">{p.id}</p>
            </li>
          ))
        )}
      </ul>
    </main>
  );
}
