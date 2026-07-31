import { createId } from "./id";
import type { CanvasElement } from "./studio-extras";
import type { Clip, Marker, Project, Track } from "./types";

export type TemplateVariableKey =
  | "url"
  | "texto"
  | "logo"
  | "color"
  | "video";

export type TemplateVariableType = "string" | "assetId" | "color";

export interface TemplateVariable {
  key: TemplateVariableKey;
  type: TemplateVariableType;
  label: string;
}

export type TemplateBindingTarget =
  | { kind: "canvasTextContent"; elementId: string }
  | { kind: "canvasTextColor"; elementId: string }
  | { kind: "canvasSvgColor"; elementId: string }
  | { kind: "lookBackgroundColor" }
  | { kind: "clipAssetId"; trackId: string; clipId: string };

export interface TemplateBinding {
  variableKey: TemplateVariableKey;
  target: TemplateBindingTarget;
}

export interface TemplateVariableValues {
  url?: string;
  texto?: string;
  logo?: string;
  color?: string;
  video?: string;
}

export const MVP_TEMPLATE_VARIABLES: TemplateVariable[] = [
  { key: "url", type: "string", label: "URL" },
  { key: "texto", type: "string", label: "Texto" },
  { key: "logo", type: "assetId", label: "Logo" },
  { key: "color", type: "color", label: "Color" },
  { key: "video", type: "assetId", label: "Video" },
];

const PLACEHOLDER_RE = /\{\{(url|texto|logo|color|video)\}\}/g;
const COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const VARIABLE_KEYS = new Set<TemplateVariableKey>([
  "url",
  "texto",
  "logo",
  "color",
  "video",
]);

const CLIP_ASSET_KEYS = new Set<TemplateVariableKey>(["logo", "video"]);

export function isTemplateVariableKey(value: string): value is TemplateVariableKey {
  return VARIABLE_KEYS.has(value as TemplateVariableKey);
}

export function substitutePlaceholders(
  content: string,
  values: TemplateVariableValues,
): string {
  return content.replace(PLACEHOLDER_RE, (match, key: string) => {
    if (!isTemplateVariableKey(key)) return match;
    const next = values[key];
    return next === undefined ? match : next;
  });
}

export function scanTemplatePlaceholders(project: Project): TemplateBinding[] {
  const bindings: TemplateBinding[] = [];
  const seen = new Set<string>();
  const elements = project.studio?.canvasElements ?? [];

  for (const el of elements) {
    if (el.type !== "text") continue;
    const keys = new Set<TemplateVariableKey>();
    for (const match of el.content.matchAll(PLACEHOLDER_RE)) {
      const key = match[1];
      if (isTemplateVariableKey(key)) keys.add(key);
    }
    for (const key of keys) {
      const dedupe = `${key}:canvasTextContent:${el.id}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      bindings.push({
        variableKey: key,
        target: { kind: "canvasTextContent", elementId: el.id },
      });
    }
  }

  return bindings;
}

function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function findCanvasElement(
  project: Project,
  elementId: string,
): CanvasElement | undefined {
  return project.studio?.canvasElements.find((el) => el.id === elementId);
}

export function applyTemplateVariables(
  project: Project,
  bindings: TemplateBinding[],
  values: TemplateVariableValues,
): { project: Project; warnings: string[] } {
  const next = cloneProject(project);
  const warnings: string[] = [];
  const textContentApplied = new Set<string>();

  for (const binding of bindings) {
    const value = values[binding.variableKey];
    if (value === undefined) continue;

    const { target } = binding;

    if (target.kind === "canvasTextContent") {
      if (textContentApplied.has(target.elementId)) continue;
      const el = findCanvasElement(next, target.elementId);
      if (!el || el.type !== "text") {
        warnings.push(`Elemento ${target.elementId} no encontrado`);
        continue;
      }
      el.content = substitutePlaceholders(el.content, values);
      textContentApplied.add(target.elementId);
      continue;
    }

    if (target.kind === "canvasTextColor") {
      const el = findCanvasElement(next, target.elementId);
      if (!el || el.type !== "text") {
        warnings.push(`Elemento ${target.elementId} no encontrado`);
        continue;
      }
      el.color = value;
      continue;
    }

    if (target.kind === "canvasSvgColor") {
      const el = findCanvasElement(next, target.elementId);
      if (!el || el.type !== "svg") {
        warnings.push(`Elemento ${target.elementId} no encontrado`);
        continue;
      }
      el.color = value;
      continue;
    }

    if (target.kind === "lookBackgroundColor") {
      if (!next.studio) {
        warnings.push("Studio look no encontrado");
        continue;
      }
      next.studio.look.backgroundColor = value;
      continue;
    }

    if (target.kind === "clipAssetId") {
      const track = next.tracks.find((t) => t.id === target.trackId);
      const clip = track?.clips.find((c) => c.id === target.clipId);
      if (!track || !clip) {
        warnings.push(
          `Clip ${target.clipId} no encontrado en pista ${target.trackId}`,
        );
        continue;
      }
      if (!CLIP_ASSET_KEYS.has(binding.variableKey)) {
        warnings.push(
          `Binding clipAssetId requiere variable logo o video`,
        );
        continue;
      }
      clip.assetId = value;
      if (!next.assetIds.includes(value)) {
        next.assetIds = [...next.assetIds, value];
      }
    }
  }

  return { project: next, warnings };
}

export function validateTemplateVariableValues(
  values: TemplateVariableValues,
):
  | { ok: true; values: TemplateVariableValues }
  | { ok: false; error: string } {
  if (values.color !== undefined && !COLOR_RE.test(values.color)) {
    return { ok: false, error: "color inválido" };
  }
  return { ok: true, values };
}

function mapId(idMap: Map<string, string>, oldId: string): string {
  const existing = idMap.get(oldId);
  if (existing) return existing;
  const next = createId();
  idMap.set(oldId, next);
  return next;
}

function remapClip(clip: Clip, idMap: Map<string, string>): Clip {
  return { ...clip, id: mapId(idMap, clip.id) };
}

function remapTrack(track: Track, idMap: Map<string, string>): Track {
  return {
    ...track,
    id: mapId(idMap, track.id),
    clips: track.clips.map((c) => remapClip(c, idMap)),
  };
}

function remapMarker(marker: Marker, idMap: Map<string, string>): Marker {
  return { ...marker, id: mapId(idMap, marker.id) };
}

function remapCanvasElement(
  el: CanvasElement,
  idMap: Map<string, string>,
): CanvasElement {
  return { ...el, id: mapId(idMap, el.id) };
}

export function cloneProjectSnapshot(
  snapshot: Project,
  newId: string,
  newName: string,
): { project: Project; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const now = new Date().toISOString();
  const base = cloneProject(snapshot);

  const project: Project = {
    ...base,
    id: newId,
    name: newName,
    tracks: base.tracks.map((t) => remapTrack(t, idMap)),
    markers: base.markers.map((m) => remapMarker(m, idMap)),
    studio: base.studio
      ? {
          ...base.studio,
          canvasElements: base.studio.canvasElements.map((el) =>
            remapCanvasElement(el, idMap),
          ),
          selectedElementId: base.studio.selectedElementId
            ? (idMap.get(base.studio.selectedElementId) ?? null)
            : null,
          selectedZoomId: base.studio.selectedZoomId
            ? (idMap.get(base.studio.selectedZoomId) ?? null)
            : null,
        }
      : undefined,
    createdAt: now,
    updatedAt: now,
  };

  idMap.set(snapshot.id, newId);
  return { project, idMap };
}

export function remapTemplateBindings(
  bindings: TemplateBinding[],
  idMap: Map<string, string>,
): TemplateBinding[] {
  return bindings.map((binding) => {
    const { target } = binding;
    if (
      target.kind === "canvasTextContent" ||
      target.kind === "canvasTextColor" ||
      target.kind === "canvasSvgColor"
    ) {
      return {
        ...binding,
        target: {
          ...target,
          elementId: idMap.get(target.elementId) ?? target.elementId,
        },
      };
    }
    if (target.kind === "clipAssetId") {
      return {
        ...binding,
        target: {
          ...target,
          trackId: idMap.get(target.trackId) ?? target.trackId,
          clipId: idMap.get(target.clipId) ?? target.clipId,
        },
      };
    }
    return binding;
  });
}

export function mergeTemplateBindings(
  scanned: TemplateBinding[],
  manual: TemplateBinding[],
): TemplateBinding[] {
  const out: TemplateBinding[] = [];
  const seen = new Set<string>();
  for (const b of [...scanned, ...manual]) {
    const key = `${b.variableKey}:${JSON.stringify(b.target)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(b);
  }
  return out;
}

/** Keep only catalog entries referenced by at least one binding. */
export function variablesForBindings(
  bindings: TemplateBinding[],
  catalog: TemplateVariable[] = MVP_TEMPLATE_VARIABLES,
): TemplateVariable[] {
  const used = new Set(bindings.map((b) => b.variableKey));
  return catalog.filter((v) => used.has(v.key));
}
