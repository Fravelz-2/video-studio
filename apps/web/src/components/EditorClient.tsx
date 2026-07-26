"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { StudioShell } from "@/components/editor/StudioShell";
import { ClientExportDialog } from "@/components/editor/ClientExportDialog";
import { apiFetch } from "@/lib/api-fetch";
import {
  emptyEditorProject,
  useProjectStore,
  type EditorAsset,
  type EditorModuleId,
} from "@/stores/project-store";

type Props = { projectId: string };

const LAST_MILE_MODULES = new Set<EditorModuleId>([
  "medios",
  "ia",
  "texto",
  "audio",
  "ajustes",
]);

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

export function EditorClient({ projectId }: Props) {
  const searchParams = useSearchParams();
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

  useEffect(() => {
    const raw = searchParams.get("module");
    if (!raw || !LAST_MILE_MODULES.has(raw as EditorModuleId)) return;
    setActiveModule(raw as EditorModuleId);
    setCatalogOpen(true);
  }, [searchParams, setActiveModule, setCatalogOpen]);

  useEffect(() => {
    const ac = new AbortController();
    lastSerialized.current = "";
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    void (async () => {
      try {
        const res = await apiFetch(`/api/projects/${projectId}`, {
          signal: ac.signal,
        });
        if (!res.ok) {
          if (!ac.signal.aborted) load(emptyEditorProject(projectId), []);
          return;
        }
        const data = await res.json();
        if (ac.signal.aborted) return;
        const assets: EditorAsset[] = (data.assets ?? []).map(
          (a: EditorAsset & { probeJson?: string }) => ({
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
          }),
        );
        // Ensure timeline id matches route (PATCH / load identity).
        const p = { ...data.project, id: projectId };
        load(p, assets);
        lastSerialized.current = JSON.stringify({
          name: p.name,
          width: p.width,
          height: p.height,
          fps: p.fps,
          timeline: p,
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (!ac.signal.aborted) load(emptyEditorProject(projectId), []);
      }
    })();
    return () => {
      ac.abort();
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, [projectId, load]);

  async function saveProjectNow(force = false) {
    if (savingRef.current) {
      pendingForceRef.current = pendingForceRef.current || force;
      return;
    }
    const storeProject = useProjectStore.getState().project;
    // Never PATCH route id with a different in-memory project (nav race).
    if (!storeProject || storeProject.id !== projectId) return;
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
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!res.ok) throw new Error("save failed");
      // Drop result if user navigated away mid-save.
      if (useProjectStore.getState().project?.id !== projectId) return;
      lastSerialized.current = payload;
      const current = buildPayload();
      setSaveStatus(current === payload ? "saved" : "dirty");
    } catch {
      if (useProjectStore.getState().project?.id === projectId) {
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
    if (project.id !== projectId) return;
    const payload = buildPayload();
    if (!payload || payload === lastSerialized.current) return;
    if (useProjectStore.getState().saveStatus !== "dirty") {
      setSaveStatus("dirty");
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveProjectNow(false);
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce on project
  }, [project, projectId, setSaveStatus]);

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
        projectId={projectId}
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
