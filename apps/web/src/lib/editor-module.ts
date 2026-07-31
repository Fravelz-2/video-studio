import type { EditorModuleId } from "@/stores/project-store";

/** Modules deep-linked from Automate → editor last-mile (`?module=`). */
export const LAST_MILE_MODULES = new Set<EditorModuleId>([
  "medios",
  "ia",
  "texto",
  "audio",
  "ajustes",
]);

const MODULE_ALIASES: Record<string, EditorModuleId> = {
  subs: "texto",
  captions: "texto",
  subtitles: "texto",
  ai: "ia",
  automate: "ia",
};

/**
 * Resolve `?module=` (and friendly aliases) to a last-mile EditorModuleId.
 * Unknown / empty values return null so the editor keeps its current module.
 */
export function resolveEditorModuleParam(
  raw: string | null | undefined,
): EditorModuleId | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  const mapped = MODULE_ALIASES[key] ?? (key as EditorModuleId);
  return LAST_MILE_MODULES.has(mapped) ? mapped : null;
}

/** Build `/edit/:id` with an optional last-mile module query. */
export function editorPathWithModule(
  projectId: string,
  module?: string | null,
): string {
  const resolved = resolveEditorModuleParam(module);
  if (!resolved) return `/edit/${projectId}`;
  return `/edit/${projectId}?module=${encodeURIComponent(resolved)}`;
}
