import { effectIsEnabled } from "./effect-catalog";
import type { Clip, Project } from "./types";

export const CLIENT_ONLY_VISUALS_WARNING_ES =
  "Efectos, máscaras y transiciones solo se aplican en Exportar Studio. El pack Automate (worker FFmpeg) no los incluye. Feather/invert pueden verse distinto en el preview.";

export function clipUsesClientOnlyVisuals(clip: Clip): boolean {
  if (clip.mask) return true;
  if (clip.transitionOut) return true;
  return clip.effects.some((e) => {
    if (!effectIsEnabled(e)) return false;
    if (e.type === "speed" || e.type === "opacity" || e.type === "gain") {
      return false;
    }
    if (e.type === "filter" && e.id === "none") return false;
    return true;
  });
}

export function timelineUsesClientOnlyVisuals(project: Project): boolean {
  return project.tracks.some((track) =>
    track.clips.some((clip) => clipUsesClientOnlyVisuals(clip)),
  );
}
