"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { IconTrash2 } from "@/components/icons";
import { apiFetch } from "@/lib/api-fetch";
import { exportApiUrl } from "@/lib/media-url";
import { useProjectStore } from "@/stores/project-store";

type ProjectListItem = {
  id: string;
  name: string;
  updatedAt: string;
  width: number;
  height: number;
};

type ProjectDetail = {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  assets: Array<{ id: string; originalName: string; bytes: number }>;
  jobs: Array<{
    id: string;
    status: string;
    progress: number;
  }>;
};

export function ProjectsModal() {
  const router = useRouter();
  const open = useProjectStore((s) => s.projectsModalOpen);
  const detailId = useProjectStore((s) => s.projectsModalDetailId);
  const closeProjectsModal = useProjectStore((s) => s.closeProjectsModal);
  const setProjectsModalDetailId = useProjectStore(
    (s) => s.setProjectsModalDetailId,
  );
  const currentProjectId = useProjectStore((s) => s.project?.id ?? null);

  const [list, setList] = useState<ProjectListItem[]>([]);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [listReady, setListReady] = useState(false);
  const [detailReadyFor, setDetailReadyFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch("/api/projects");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { projects: ProjectListItem[] };
        if (cancelled) return;
        setList(data.projects);
        setListReady(true);
        setError(null);
      } catch {
        if (cancelled) return;
        setError("No se pudo cargar la lista de proyectos.");
        setListReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !detailId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch(`/api/projects/${detailId}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          project: {
            id: string;
            name: string;
            width: number;
            height: number;
            fps: number;
          };
          assets: Array<{ id: string; originalName: string; bytes: number }>;
          jobs: Array<{ id: string; status: string; progress: number }>;
        };
        if (cancelled) return;
        setDetail({
          id: data.project.id,
          name: data.project.name,
          width: data.project.width,
          height: data.project.height,
          fps: data.project.fps,
          assets: data.assets,
          jobs: data.jobs,
        });
        setDetailReadyFor(detailId);
        setError(null);
      } catch {
        if (cancelled) return;
        setError("No se pudo cargar el proyecto.");
        setDetail(null);
        setDetailReadyFor(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, detailId]);

  async function deleteProject(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      const res = await apiFetch(`/api/projects/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const remaining = list.filter((p) => p.id !== id);
      setList(remaining);
      setConfirmId(null);
      if (detailId === id) {
        setDetail(null);
        setDetailReadyFor(null);
        setProjectsModalDetailId(null);
      }
      if (currentProjectId === id) {
        closeProjectsModal();
        if (remaining[0]) {
          router.push(`/edit/${remaining[0].id}`);
        } else {
          router.push("/");
          router.refresh();
        }
      }
    } catch {
      setError("No se pudo eliminar el proyecto.");
    } finally {
      setDeletingId(null);
    }
  }

  const showDetail = Boolean(detailId);
  const detailReady =
    showDetail && detail && detailReadyFor === detailId && detail.id === detailId;

  return (
    <StudioDialog
      open={open}
      title={detailReady ? detail.name : "Proyectos"}
      onClose={closeProjectsModal}
      wide
    >
      {error ? (
        <p className="mb-3 text-base text-danger">{error}</p>
      ) : null}

      {showDetail ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setDetail(null);
              setDetailReadyFor(null);
              setConfirmId(null);
              setProjectsModalDetailId(null);
            }}
            className="text-base text-muted hover:text-accent"
          >
            ← Volver a la lista
          </button>
          {!detailReady ? (
            <p className="text-base text-muted">Cargando…</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-base text-muted">{detail.id}</p>
                  <p className="mt-1 text-base text-muted">
                    {detail.width}×{detail.height} · {detail.fps} fps
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/edit/${detail.id}`}
                    onClick={closeProjectsModal}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Abrir editor
                  </Link>
                  {confirmId === detail.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === detail.id}
                        onClick={() => void deleteProject(detail.id)}
                        className="rounded-md bg-danger px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {deletingId === detail.id ? "Eliminando…" : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(detail.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-danger/50 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/10"
                    >
                      <IconTrash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>
              </div>

              <section className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
                  Assets
                </h3>
                {detail.assets.length === 0 ? (
                  <p className="text-base text-muted">Sin assets.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {detail.assets.map((a) => (
                      <li
                        key={a.id}
                        className="rounded-md border border-border bg-panel-elevated px-3 py-2 text-xs"
                      >
                        {a.originalName} · {(a.bytes / 1e6).toFixed(2)} MB
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
                  Jobs
                </h3>
                {detail.jobs.length === 0 ? (
                  <p className="text-base text-muted">Sin jobs aún.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.jobs.map((j) => (
                      <li
                        key={j.id}
                        className="rounded-md border border-border bg-panel-elevated px-3 py-2 text-xs"
                      >
                        <p>
                          {j.status} · {Math.round(j.progress)}% ·{" "}
                          <span className="font-mono text-muted">{j.id}</span>
                        </p>
                        {j.status === "completed" ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <a
                              className="text-accent hover:underline"
                              href={exportApiUrl(j.id, "output.mp4")}
                            >
                              MP4
                            </a>
                            <a
                              className="text-accent hover:underline"
                              href={exportApiUrl(j.id, "captions.srt")}
                            >
                              SRT
                            </a>
                            <a
                              className="text-accent hover:underline"
                              href={exportApiUrl(j.id, "cover.jpg")}
                            >
                              Thumb
                            </a>
                            <a
                              className="text-accent hover:underline"
                              href={exportApiUrl(j.id, "copy.json")}
                            >
                              Copy
                            </a>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-base text-muted">
              Elige un proyecto o crea uno nuevo.
            </p>
            <CreateProjectButton
              label="Nuevo"
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            />
          </div>
          {!listReady ? (
            <p className="text-base text-muted">Cargando…</p>
          ) : list.length === 0 ? (
            <p className="text-base text-muted">Aún no hay proyectos.</p>
          ) : (
            <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
              {list.map((p) => (
                <li key={p.id}>
                  <div className="flex items-stretch gap-1.5 rounded-md border border-border hover:border-accent hover:bg-panel-elevated">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmId(null);
                        setProjectsModalDetailId(p.id);
                      }}
                      className="flex min-w-0 flex-1 flex-col items-start px-3 py-2.5 text-left"
                    >
                      <span className="text-xs font-medium">{p.name}</span>
                      <span className="mt-0.5 font-mono text-base text-muted">
                        {p.width}×{p.height} · {p.id}
                      </span>
                    </button>
                    {confirmId === p.id ? (
                      <div className="flex shrink-0 flex-col justify-center gap-1 py-1.5 pr-2">
                        <button
                          type="button"
                          disabled={deletingId === p.id}
                          onClick={() => void deleteProject(p.id)}
                          className="rounded bg-danger px-2 py-1 text-base font-medium text-white disabled:opacity-50"
                        >
                          {deletingId === p.id ? "…" : "Sí"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="rounded border border-border px-2 py-1 text-base text-muted"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title={`Eliminar ${p.name}`}
                        aria-label={`Eliminar ${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmId(p.id);
                        }}
                        className="shrink-0 self-center px-3 py-2 text-muted hover:text-danger"
                      >
                        <IconTrash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </StudioDialog>
  );
}
