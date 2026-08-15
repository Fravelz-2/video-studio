"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { StudioShell } from "@/components/editor/StudioShell";
import { ClientExportDialog } from "@/components/editor/ClientExportDialog";
import { useSoftDb } from "@/hooks/useSoftDb";
import { apiFetch } from "@/lib/api-fetch";
import { autosaveDebounceMs } from "@/lib/job-poll";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";
import {
  editorPathWithModule,
  resolveEditorModuleParam,
} from "@/lib/editor-module";
import {
  emptyEditorProject,
  useProjectStore,
  type EditorAsset,
} from "@/stores/project-store";
import {
  createId,
  type Project,
  type TemplateBinding,
  type TemplateVariableValues,
} from "@video-studio/core";

type Props = { projectId?: string };

type ProjectApiPayload = {
  project: Project & {
    sourceTemplateId?: string | null;
    variableValues?: TemplateVariableValues;
  };
  assets?: Array<EditorAsset & { probeJson?: string }>;
  templateBindings?: TemplateBinding[];
};

type ProjectLoadResult =
  | { ok: true; data: ProjectApiPayload }
  | { ok: false; status: number; message: string };

async function fetchProject(
  id: string,
  signal: AbortSignal,
): Promise<ProjectLoadResult> {
  const res = await apiFetch(`/api/projects/${id}`, { signal });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message:
        res.status === 401 || res.status === 403
          ? "Inicia sesión para abrir este proyecto."
          : res.status === 404
            ? "Proyecto no encontrado."
            : "No se pudo cargar el proyecto.",
    };
  }
  return { ok: true, data: (await res.json()) as ProjectApiPayload };
}

function buildPayload() {
  const p = useProjectStore.getState().project;
  if (!p) return null;
  return JSON.stringify({
    name: p.name,
    width: p.width,
    height: p.height,
    fps: p.fps,
    timeline: p,
  });
}

export function EditorClient(props: Props) {
  return <EditorMain {...props} />;
}

function EditorMain({ projectId }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [draftId] = useState(() => createId());
  const [loadError, setLoadError] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const effectiveId = projectId ?? draftId;
  const isDraft = !projectId;

  const project = useProjectStore((s) => s.project);
  const load = useProjectStore((s) => s.load);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const setCatalogOpen = useProjectStore((s) => s.setCatalogOpen);
  const setSaveStatus = useProjectStore((s) => s.setSaveStatus);
  const saveRequestNonce = useProjectStore((s) => s.saveRequestNonce);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSerialized = useRef<string>("");
  const saveNowRef = useRef<() => Promise<void>>(async () => {});
  const savingRef = useRef(false);
  const pendingForceRef = useRef(false);
  const softDb = useSoftDb();

  useEffect(() => {
    const editorModule = resolveEditorModuleParam(searchParams.get("module"));
    if (editorModule) {
      setActiveModule(editorModule);
      setCatalogOpen(true);
      return;
    }
    // Draft home (`/`) opens Automate-first (IA / Procesar).
    if (isDraft) {
      setActiveModule("ia");
      setCatalogOpen(true);
    }
  }, [searchParams, setActiveModule, setCatalogOpen, isDraft]);

  useEffect(() => {
    const ac = new AbortController();
    lastSerialized.current = "";
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }

    if (isDraft) {
      load(emptyEditorProject(effectiveId), []);
      setSaveStatus("idle");
      return () => {
        ac.abort();
      };
    }

    void fetchProject(effectiveId, ac.signal)
      .then((result) => {
        if (ac.signal.aborted) return;
        if (!result.ok) {
          setLoadError({ status: result.status, message: result.message });
          return;
        }
        setLoadError(null);
        const data = result.data;
        const assets: EditorAsset[] = (data.assets ?? []).map((a) => ({
          id: a.id,
          kind: a.kind,
          originalName: a.originalName,
          mimeType: a.mimeType,
          bytes: a.bytes,
          probe:
            a.probe ??
            (typeof a.probeJson === "string"
              ? JSON.parse(a.probeJson)
              : {
                  durationSec: null,
                  width: null,
                  height: null,
                  fps: null,
                  videoCodec: null,
                  audioCodec: null,
                }),
        }));
        const p = { ...data.project, id: effectiveId };
        load(p, assets, {
          sourceTemplateId: data.project.sourceTemplateId ?? null,
          variableValues: data.project.variableValues ?? {},
          templateBindings: data.templateBindings ?? [],
        });
        lastSerialized.current = JSON.stringify({
          name: p.name,
          width: p.width,
          height: p.height,
          fps: p.fps,
          timeline: p,
        });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (!ac.signal.aborted) {
          setLoadError({
            status: 0,
            message: "No se pudo cargar el proyecto.",
          });
        }
      });
    return () => {
      ac.abort();
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, [effectiveId, isDraft, load, setSaveStatus]);

  async function saveProjectNow(force = false) {
    if (savingRef.current) {
      pendingForceRef.current = pendingForceRef.current || force;
      return;
    }
    const storeProject = useProjectStore.getState().project;
    if (!storeProject) return;

    if (isDraft) {
      savingRef.current = true;
      setSaveStatus("saving");
      try {
        const newId = await ensureProjectPersisted();
        if (!newId) throw new Error("persist failed");
        lastSerialized.current = buildPayload() ?? "";
        setSaveStatus("saved");
        // Keep Automate last-mile deep link across draft → persisted navigation.
        router.replace(
          editorPathWithModule(newId, searchParams.get("module")),
        );
      } catch {
        setSaveStatus("error");
      } finally {
        savingRef.current = false;
        if (pendingForceRef.current) {
          pendingForceRef.current = false;
          void saveProjectNow(true);
        }
      }
      return;
    }

    // Never PATCH route id with a different in-memory project (nav race).
    if (storeProject.id !== effectiveId) return;
    const payload = buildPayload();
    if (!payload) return;
    if (!force && payload === lastSerialized.current) {
      if (useProjectStore.getState().saveStatus === "dirty") {
        setSaveStatus("saved");
      }
      return;
    }
    savingRef.current = true;
    setSaveStatus("saving");
    try {
      const res = await apiFetch(`/api/projects/${effectiveId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!res.ok) throw new Error("save failed");
      // Drop result if user navigated away mid-save.
      if (useProjectStore.getState().project?.id !== effectiveId) return;
      lastSerialized.current = payload;
      const current = buildPayload();
      setSaveStatus(current === payload ? "saved" : "dirty");
    } catch {
      if (useProjectStore.getState().project?.id === effectiveId) {
        setSaveStatus("error");
      }
    } finally {
      savingRef.current = false;
      if (pendingForceRef.current) {
        pendingForceRef.current = false;
        void saveProjectNow(true);
      }
    }
  }

  useEffect(() => {
    saveNowRef.current = () => saveProjectNow(true);
  });

  useEffect(() => {
    if (!project) return;
    if (project.id !== effectiveId) return;
    const payload = buildPayload();
    if (!payload || payload === lastSerialized.current) return;
    if (useProjectStore.getState().saveStatus !== "dirty") {
      setSaveStatus("dirty");
    }
    // Drafts only mark dirty; persist on explicit save / first upload.
    if (isDraft) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveProjectNow(false);
    }, autosaveDebounceMs(softDb));
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce on project
  }, [project, effectiveId, isDraft, setSaveStatus, softDb]);

  useEffect(() => {
    if (saveRequestNonce === 0) return;
    void saveNowRef.current();
  }, [saveRequestNonce]);

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      const status = useProjectStore.getState().saveStatus;
      if (status === "dirty" || status === "error" || status === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  if (loadError) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm font-medium text-foreground">{loadError.message}</p>
        <button
          type="button"
          className="text-sm text-accent hover:underline"
          onClick={() => router.push("/")}
        >
          Volver a proyectos
        </button>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted">
        Cargando editor…
      </div>
    );
  }

  return (
    <>
      <StudioShell
        projectId={project.id}
        homeMode={isDraft}
        onExport={() => useProjectStore.getState().openExportModal()}
      />
      <ClientExportDialog />
      {saveStatus === "error" ? (
        <div className="pointer-events-none fixed bottom-12 left-1/2 z-40 -translate-x-1/2 rounded-md bg-danger px-3 py-1.5 text-xs text-white">
          Error al guardar — Ctrl+S para reintentar
        </div>
      ) : null}
    </>
  );
}
