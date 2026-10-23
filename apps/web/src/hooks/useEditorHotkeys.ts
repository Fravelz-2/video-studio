"use client";

import { useHotkeys } from "@/lib/hotkeys/useHotkeys";
import {
  EDITOR_EDIT_HOTKEYS,
  EDITOR_FILE_HOTKEYS,
  EDITOR_HELP_HOTKEYS,
  EDITOR_HISTORY_HOTKEYS,
  EDITOR_NAVIGATE_HOTKEYS,
  EDITOR_TIMELINE_ZOOM_HOTKEYS,
  EDITOR_TOOL_HOTKEYS,
  EDITOR_TRANSPORT_HOTKEYS,
  EDITOR_UI_HOTKEYS,
} from "@/lib/hotkeys/editor-keymap";
import { toggleAppFullscreen } from "@/lib/toggle-app-fullscreen";
import { useProjectStore } from "@/stores/project-store";

type Options = { enabled?: boolean };

export function useEditorHotkeys(options: Options = {}) {
  const enabled = options.enabled ?? true;
  const project = useProjectStore((s) => s.project);
  const fps = project?.fps ?? 30;
  const active = enabled && Boolean(project);

  useHotkeys(
    EDITOR_TRANSPORT_HOTKEYS,
    (event) => {
      const key = event.key.toLowerCase();
      event.preventDefault();
      const store = useProjectStore.getState();
      if (key === " " || event.code === "Space") {
        store.togglePlay();
        return;
      }
      if (key === "k") {
        store.setPlaying(false);
        store.setPlaybackRate(1);
        return;
      }
      if (key === "l") {
        store.bumpPlaybackRate(1);
        return;
      }
      if (key === "j") {
        store.bumpPlaybackRate(-1);
      }
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_EDIT_HOTKEYS,
    (event) => {
      const key = event.key.toLowerCase();
      event.preventDefault();
      const store = useProjectStore.getState();
      if (key === "s") {
        store.splitAtPlayhead();
        return;
      }
      if (key === "m") {
        store.toggleMarkerAtPlayhead();
        return;
      }
      if (key === "delete" || key === "backspace") {
        store.deleteContextual();
      }
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_HISTORY_HOTKEYS,
    (event) => {
      event.preventDefault();
      const store = useProjectStore.getState();
      if (event.shiftKey) store.redo();
      else store.undo();
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_FILE_HOTKEYS,
    (event) => {
      event.preventDefault();
      const store = useProjectStore.getState();
      const key = event.key.toLowerCase();
      if (key === "s") {
        store.requestSave();
        return;
      }
      if (key === "e") {
        store.openExportModal();
      }
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_TIMELINE_ZOOM_HOTKEYS,
    (event) => {
      event.preventDefault();
      const store = useProjectStore.getState();
      if (event.key === "-" || event.code === "Minus") {
        store.nudgeTimelineZoom(-8);
      } else {
        store.nudgeTimelineZoom(8);
      }
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_NAVIGATE_HOTKEYS,
    (event) => {
      event.preventDefault();
      const store = useProjectStore.getState();
      const key = event.key.toLowerCase();
      if (key === "home") {
        store.seekToStart();
        return;
      }
      if (key === "end") {
        store.seekToEnd();
        return;
      }
      if (key === "arrowleft" || key === "left") {
        store.seekRelative(event.shiftKey ? -1 : -1 / fps);
        return;
      }
      if (key === "arrowright" || key === "right") {
        store.seekRelative(event.shiftKey ? 1 : 1 / fps);
      }
    },
    { enabled: active },
    [active, fps],
  );

  useHotkeys(
    EDITOR_TOOL_HOTKEYS,
    (event) => {
      const key = event.key.toLowerCase();
      event.preventDefault();
      const store = useProjectStore.getState();
      if (key === "v") store.setActiveTool("select");
      if (key === "b") store.setActiveTool("razor");
      if (key === "a") store.setActiveTool("multi");
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_HELP_HOTKEYS,
    (event) => {
      event.preventDefault();
      useProjectStore.getState().toggleShortcutsHelp();
    },
    { enabled: active },
    [active],
  );

  useHotkeys(
    EDITOR_UI_HOTKEYS,
    (event) => {
      const key = event.key.toLowerCase();
      if (key === "f11") {
        event.preventDefault();
        void toggleAppFullscreen();
        return;
      }
      event.preventDefault();
      const store = useProjectStore.getState();
      if (store.shortcutsHelpOpen) {
        store.setShortcutsHelpOpen(false);
        return;
      }
      if (store.exportModalOpen) {
        store.closeExportModal();
        return;
      }
      if (store.projectsModalOpen) {
        store.closeProjectsModal();
        return;
      }
      store.clearSelection();
    },
    { enabled },
    [enabled],
  );
}
