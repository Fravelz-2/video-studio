import Link from "next/link";
import { prisma } from "@video-studio/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function ProjectHubPage({ params }: Props) {
  const { id } = await params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      jobs: {
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { steps: true },
      },
      assets: { include: { asset: true } },
    },
  });
  if (!project) notFound();

  const latest = project.jobs[0];

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/projects" className="text-sm text-muted hover:text-accent">
            ← Proyectos
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">{project.name}</h1>
          <p className="font-mono text-xs text-muted">{project.id}</p>
        </div>
        <Link
          href={`/edit/${project.id}`}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
        >
          Abrir editor
        </Link>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm uppercase tracking-wide text-muted">Assets</h2>
        <ul className="space-y-2">
          {project.assets.map((a) => (
            <li key={a.assetId} className="rounded border border-border bg-panel px-3 py-2 text-sm">
              {a.asset.originalName} · {(a.asset.bytes / 1e6).toFixed(2)} MB
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm uppercase tracking-wide text-muted">Jobs</h2>
        {project.jobs.map((j) => (
          <div key={j.id} className="rounded border border-border bg-panel px-3 py-2 text-sm">
            <p>
              {j.status} · {Math.round(j.progress)}% · {j.id}
            </p>
            {j.status === "completed" ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="text-accent" href={`/api/exports/${j.id}/output.mp4`}>
                  MP4
                </a>
                <a className="text-accent" href={`/api/exports/${j.id}/captions.srt`}>
                  SRT
                </a>
                <a className="text-accent" href={`/api/exports/${j.id}/cover.jpg`}>
                  Thumb
                </a>
              </div>
            ) : null}
          </div>
        ))}
        {!latest ? <p className="text-muted">Sin jobs aún.</p> : null}
      </section>
    </main>
  );
}
