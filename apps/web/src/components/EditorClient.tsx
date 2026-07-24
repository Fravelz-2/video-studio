"use client";

import { useEffect, useRef } from "react";
import { StudioShell } from "@/components/editor/StudioShell";
import {
  emptyEditorProject,
  useProjectStore,
  type EditorAsset,
} from "@/stores/project-store";

type Props = { projectId: string };

export function EditorClient({ projectId }: Props) {
  const project = useProjectStore((s) => s.project);
  const load = useProjectStore((s) => s.load);
  const colorEq = useProjectStore((s) => s.colorEq);
  const setColorEq = useProjectStore((s) => s.setColorEq);
  const setSaveStatus = useProjectStore((s) => s.setSaveStatus);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const saveRequestNonce = useProjectStore((s) => s.saveRequestNonce);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSerialized = useRef<string>("");
  const saveNowRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/projects/${projectId}`);
      if (!res.ok) {
        load(emptyEditorProject(projectId), []);
        return;
      }
      const data = await res.json();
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
      load(data.project, assets);
      lastSerialized.current = JSON.stringify({
        timeline: {
          ...data.project,
          markers: [
            ...(data.project.markers ?? []).filter(
              (m: { label: string }) => m.label !== "__color",
            ),
            {
              id: "color-grade",
              time: 0,
              label: "__color",
              color: JSON.stringify(
                (() => {
                  try {
                    const colorMarker = (data.project.markers ?? []).find(
                      (m: { label: string }) => m.label === "__color",
                    );
                    return colorMarker?.color
                      ? JSON.parse(colorMarker.color)
                      : { brightness: 0, contrast: 1, saturation: 1 };
                  } catch {
                    return { brightness: 0, contrast: 1, saturation: 1 };
                  }
                })(),
              ),
              kind: "manual" as const,
            },
          ],
        },
      });

      const colorMarker = (data.project.markers ?? []).find(
        (m: { label: string }) => m.label === "__color",
      );
      if (colorMarker?.color) {
        try {
          setColorEq(JSON.parse(colorMarker.color));
        } catch {
          /* ignore */
        }
      }
    })();
  }, [projectId, load, setColorEq]);

  function buildPayload() {
    const p = useProjectStore.getState().project;
    const eq = useProjectStore.getState().colorEq;
    if (!p) return null;
    return JSON.stringify({
      timeline: {
        ...p,
        markers: [
          ...p.markers.filter((m) => m.label !== "__color"),
          {
            id: "color-grade",
            time: 0,
            label: "__color",
            color: JSON.stringify(eq),
            kind: "manual" as const,
          },
        ],
      },
    });
  }

  async function saveProjectNow(force = false) {
    const payload = buildPayload();
    if (!payload) return;
    if (!force && payload === lastSerialized.current) return;
    setSaveStatus("saving");
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!res.ok) throw new Error("save failed");
      lastSerialized.current = payload;
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }

  useEffect(() => {
    saveNowRef.current = () => saveProjectNow(true);
  });

  useEffect(() => {
    if (!project) return;
    const payload = buildPayload();
    if (!payload || payload === lastSerialized.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveProjectNow(false);
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce on project/colorEq
  }, [project, colorEq, projectId, setSaveStatus]);

  useEffect(() => {
    if (saveRequestNonce === 0) return;
    void saveNowRef.current();
  }, [saveRequestNonce]);

  async function exportAgain() {
    setActiveModule("ajustes");
  }

  if (!project) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted">
        Cargando editor…
      </div>
    );
  }

  return <StudioShell projectId={projectId} onExport={() => void exportAgain()} />;
}
