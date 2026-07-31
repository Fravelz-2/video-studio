"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { TemplatePickerDialog } from "@/components/editor/TemplatePickerDialog";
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

type TemplateListItem = {
  id: string;
  name: string;
  origin: string;
  updatedAt: string;
};

type CopyPreview = {
  title: string;
  hashtags: string[];
};

type Tab = "proyectos" | "plantillas";

export function ProjectsModal() {
  const router = useRouter();
  const open = useProjectStore((s) => s.projectsModalOpen);
  const detailId = useProjectStore((s) => s.projectsModalDetailId);
  const closeProjectsModal = useProjectStore((s) => s.closeProjectsModal);
  const setProjectsModalDetailId = useProjectStore(
    (s) => s.setProjectsModalDetailId,
  );
  const currentProjectId = useProjectStore((s) => s.project?.id ?? null);

  const [tab, setTab] = useState<Tab>("proyectos");
  const [list, setList] = useState<ProjectListItem[]>([]);
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [listReady, setListReady] = useState(false);
  const [templatesReady, setTemplatesReady] = useState(false);
  const [detailReadyFor, setDetailReadyFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTemplateId, setPickerTemplateId] = useState<string | null>(null);
  const [copyByJob, setCopyByJob] = useState<Record<string, CopyPreview>>({});
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setTab("proyectos");
  }

  useEffect(() => {
    if (!open || tab !== "proyectos") return;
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
  }, [open, tab]);

  useEffect(() => {
    if (!open || tab !== "plantillas") return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch("/api/templates");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { templates: TemplateListItem[] };
        if (cancelled) return;
        setTemplates(data.templates);
        setTemplatesReady(true);
        setError(null);
      } catch {
        if (cancelled) return;
        setError("No se pudieron cargar las plantillas.");
        setTemplatesReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open || !detailId || tab !== "proyectos") return;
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
        setCopyByJob({});
        setDetailReadyFor(detailId);
        setError(null);

        const completed = data.jobs.filter((j) => j.status === "completed");
        if (completed.length) {
          const entries = await Promise.all(
            completed.map(async (j) => {
              try {
                const copyRes = await fetch(exportApiUrl(j.id, "copy.json"));
                if (!copyRes.ok) return null;
                const copy = (await copyRes.json()) as {
                  title?: unknown;
                  hashtags?: unknown;
                };
                const title =
                  typeof copy.title === "string" ? copy.title.trim() : "";
                const hashtags = Array.isArray(copy.hashtags)
                  ? copy.hashtags.filter(
                      (h): h is string =>
                        typeof h === "string" && h.trim().length > 0,
                    )
                  : [];
                if (!title && !hashtags.length) return null;
                return [j.id, { title, hashtags }] as const;
              } catch {
                return null;
              }
            }),
          );
          if (cancelled) return;
          const next: Record<string, CopyPreview> = {};
          for (const entry of entries) {
            if (entry) next[entry[0]] = entry[1];
          }
          setCopyByJob(next);
        }
      } catch {
        if (cancelled) return;
        setError("No se pudo cargar el proyecto.");
        setDetail(null);
        setCopyByJob({});
        setDetailReadyFor(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, detailId, tab]);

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

  async function deleteTemplate(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      const res = await apiFetch(`/api/templates/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      setConfirmId(null);
    } catch {
      setError("No se pudo eliminar la plantilla.");
    } finally {
      setDeletingId(null);
    }
  }

  const showDetail = Boolean(detailId) && tab === "proyectos";
  const detailReady =
    showDetail &&
    detail &&
    detailReadyFor === detailId &&
    detail.id === detailId;

  return (
    <>
      <StudioDialog
        open={open}
        title={
          detailReady
            ? detail.name
            : tab === "plantillas"
              ? "Plantillas"
              : "Proyectos"
        }
        onClose={closeProjectsModal}
        wide
      >
        {error ? (
          <p className="mb-3 text-base text-danger">{error}</p>
        ) : null}

        {!showDetail ? (
          <div
            className="mb-3 flex rounded-md border border-border p-0.5"
            role="tablist"
            aria-label="Tipo de listado"
          >
            {(
              [
                ["proyectos", "Proyectos"],
                ["plantillas", "Plantillas"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => {
                  setTab(id);
                  setConfirmId(null);
                  setProjectsModalDetailId(null);
                }}
                className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${
                  tab === id
                    ? "bg-accent text-white"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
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
                          className="rounded bg-danger px-2 py-1 text-base font-medium text-white disabled:opacity-50"
                        >
                          {deletingId === detail.id ? "…" : "Sí"}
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
                        onClick={() => setConfirmId(detail.id)}
                        className="rounded-md border border-border px-3 py-1.5 text-xs text-danger"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
                <section>
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
                    Assets ({detail.assets.length})
                  </p>
                  {detail.assets.length === 0 ? (
                    <p className="text-base text-muted">Sin assets.</p>
                  ) : (
                    <ul className="max-h-32 space-y-1 overflow-y-auto text-xs">
                      {detail.assets.map((a) => (
                        <li key={a.id} className="truncate text-muted">
                          {a.originalName}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section>
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
                    Jobs recientes
                  </p>
                  {detail.jobs.length === 0 ? (
                    <p className="text-base text-muted">Sin jobs.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {detail.jobs.map((j) => (
                        <li
                          key={j.id}
                          className="rounded border border-border px-2 py-1.5"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-mono text-muted">{j.id}</span>
                            <span>{j.status}</span>
                          </div>
                          {j.status === "completed" ? (
                            <div className="mt-1 space-y-1.5">
                              <div className="flex flex-wrap gap-2">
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
                              {copyByJob[j.id] ? (
                                <div className="rounded bg-panel-elevated px-2 py-1.5 text-[11px] leading-snug text-muted">
                                  {copyByJob[j.id].title ? (
                                    <p className="font-medium text-foreground">
                                      {copyByJob[j.id].title}
                                    </p>
                                  ) : null}
                                  {copyByJob[j.id].hashtags.length ? (
                                    <p className="mt-0.5 break-words">
                                      {copyByJob[j.id].hashtags.join(" ")}
                                    </p>
                                  ) : null}
                                </div>
                              ) : null}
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
        ) : tab === "plantillas" ? (
          <div className="space-y-3">
            <p className="text-base text-muted">
              Usa una plantilla o elimina las tuyas.
            </p>
            {!templatesReady ? (
              <p className="text-base text-muted">Cargando…</p>
            ) : templates.length === 0 ? (
              <p className="text-base text-muted">Aún no hay plantillas.</p>
            ) : (
              <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
                {templates.map((t) => (
                  <li key={t.id}>
                    <div className="flex items-stretch gap-1.5 rounded-md border border-border hover:border-accent hover:bg-panel-elevated">
                      <div className="flex min-w-0 flex-1 flex-col items-start px-3 py-2.5 text-left">
                        <span className="text-xs font-medium">{t.name}</span>
                        <span className="mt-0.5 text-base text-muted">
                          {t.origin === "system" ? "Sistema" : "Mía"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPickerTemplateId(t.id);
                          setPickerOpen(true);
                          closeProjectsModal();
                        }}
                        className="shrink-0 self-center rounded-md bg-accent px-2 py-1 text-base font-medium text-white hover:bg-accent-hover"
                      >
                        Usar
                      </button>
                      {t.origin === "user" ? (
                        confirmId === t.id ? (
                          <div className="flex shrink-0 flex-col justify-center gap-1 py-1.5 pr-2">
                            <button
                              type="button"
                              disabled={deletingId === t.id}
                              onClick={() => void deleteTemplate(t.id)}
                              className="rounded bg-danger px-2 py-1 text-base font-medium text-white disabled:opacity-50"
                            >
                              {deletingId === t.id ? "…" : "Sí"}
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
                            title={`Eliminar ${t.name}`}
                            aria-label={`Eliminar ${t.name}`}
                            onClick={() => setConfirmId(t.id)}
                            className="shrink-0 self-center px-3 py-2 text-muted hover:text-danger"
                          >
                            <IconTrash2 className="h-4 w-4" />
                          </button>
                        )
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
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
      <TemplatePickerDialog
        open={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setPickerTemplateId(null);
        }}
        initialTemplateId={pickerTemplateId}
      />
    </>
  );
}
