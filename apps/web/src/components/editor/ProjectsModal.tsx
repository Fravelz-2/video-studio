"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import { StudioDialog } from "@/components/editor/StudioDialog";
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
  const open = useProjectStore((s) => s.projectsModalOpen);
  const detailId = useProjectStore((s) => s.projectsModalDetailId);
  const closeProjectsModal = useProjectStore((s) => s.closeProjectsModal);
  const setProjectsModalDetailId = useProjectStore(
    (s) => s.setProjectsModalDetailId,
  );

  const [list, setList] = useState<ProjectListItem[]>([]);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { projects: ProjectListItem[] };
      setList(data.projects);
    } catch {
      setError("No se pudo cargar la lista de proyectos.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${id}`);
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
      setDetail({
        id: data.project.id,
        name: data.project.name,
        width: data.project.width,
        height: data.project.height,
        fps: data.project.fps,
        assets: data.assets,
        jobs: data.jobs,
      });
    } catch {
      setError("No se pudo cargar el proyecto.");
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setDetail(null);
      return;
    }
    void loadList();
  }, [open, loadList]);

  useEffect(() => {
    if (!open || !detailId) {
      if (!detailId) setDetail(null);
      return;
    }
    void loadDetail(detailId);
  }, [open, detailId, loadDetail]);

  return (
    <StudioDialog
      open={open}
      title={detail ? detail.name : "Proyectos"}
      onClose={closeProjectsModal}
      wide
    >
      {error ? (
        <p className="mb-3 text-base text-danger">{error}</p>
      ) : null}

      {detailId && detail ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setProjectsModalDetailId(null)}
            className="text-base text-muted hover:text-accent"
          >
            ← Volver a la lista
          </button>
          {loadingDetail ? (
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
                <Link
                  href={`/edit/${detail.id}`}
                  onClick={closeProjectsModal}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Abrir editor
                </Link>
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
                              href={`/api/exports/${j.id}/output.mp4`}
                            >
                              MP4
                            </a>
                            <a
                              className="text-accent hover:underline"
                              href={`/api/exports/${j.id}/captions.srt`}
                            >
                              SRT
                            </a>
                            <a
                              className="text-accent hover:underline"
                              href={`/api/exports/${j.id}/cover.jpg`}
                            >
                              Thumb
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
          {loadingList ? (
            <p className="text-base text-muted">Cargando…</p>
          ) : list.length === 0 ? (
            <p className="text-base text-muted">Aún no hay proyectos.</p>
          ) : (
            <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setProjectsModalDetailId(p.id)}
                    className="flex w-full flex-col items-start rounded-md border border-border px-3 py-2.5 text-left hover:border-accent hover:bg-panel-elevated"
                  >
                    <span className="text-xs font-medium">{p.name}</span>
                    <span className="mt-0.5 font-mono text-base text-muted">
                      {p.width}×{p.height} · {p.id}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </StudioDialog>
  );
}
