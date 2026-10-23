/** Spanish UI labels for pipeline steps (Talking Head + shared). */
export const PIPELINE_STEP_LABELS: Record<string, string> = {
  probe: "Análisis",
  "silence-cut": "Cortar silencios",
  "noise-reduce": "Reducir ruido",
  transcribe: "Transcripción (ASR)",
  "fit-vertical": "Recorte vertical",
  "auto-zoom": "Zoom automático",
  "burn-captions": "Quemar subtítulos",
  "bed-music": "Música de fondo",
  thumbnail: "Miniatura",
  copywriting: "Copy / hashtags",
  export: "Exportar",
  "highlight-detect": "Detectar highlights",
  "clip-batch": "Exportar clips",
  script: "Guion",
  tts: "TTS",
  visuals: "Visuales",
  assemble: "Ensamblar",
  "timeline-preview": "Preview timeline",
};

/** Actionable hints appended to worker/UI failure messages. */
export const PIPELINE_STEP_HINTS: Record<string, string> = {
  transcribe:
    " Comprueba `pnpm doctor:env` y `pip install -r apps/worker/python/requirements.txt`.",
  "bed-music":
    " Añade audio en storage/music/ o desactiva bed music.",
  "clip-batch":
    " Reanuda tras revisar highlights (selectedHighlights).",
  "highlight-detect":
    " Necesita transcript con palabras (ASR).",
  "silence-cut":
    " Revisa umbral de silencio o que el vídeo tenga pista de audio.",
  "fit-vertical":
    " FFmpeg necesita un frame legible; prueba otro clip o baja resolución.",
  "auto-zoom":
    " Suele necesitar transcript con palabras; reintenta tras ASR OK.",
  "burn-captions":
    " Requiere captions.srt del paso transcribe.",
  thumbnail:
    " FFmpeg no pudo capturar un frame; comprueba el vídeo de trabajo.",
  export:
    " Revisa espacio en disco y que FFmpeg esté en PATH (`pnpm doctor:env`).",
  probe:
    " El archivo puede estar corrupto o no ser un vídeo legible por FFmpeg.",
  "noise-reduce":
    " Necesita pista de audio; omite este paso si el clip es solo vídeo.",
};

export function pipelineStepLabel(key: string): string {
  return PIPELINE_STEP_LABELS[key] ?? key;
}

/**
 * Normalize a step failure into `Paso «key» falló: …` plus an actionable hint.
 * Idempotent if `raw` already starts with the same prefix.
 */
export function formatPipelineStepError(
  stepKey: string | null | undefined,
  raw: string,
): string {
  const key = stepKey?.trim() || "pipeline";
  const body = raw.trim() || "error desconocido";
  const hint = PIPELINE_STEP_HINTS[key] ?? "";
  if (body.startsWith(`Paso «${key}»`)) {
    return body.includes(hint.trim()) || !hint ? body : `${body}${hint}`.trim();
  }
  return `Paso «${key}» falló: ${body}.${hint}`.trim();
}

/**
 * UI-facing failure line: step key + label + message without duplicated prefix.
 */
export function describePipelineStepFailure(
  stepKey: string | null | undefined,
  jobError: string | null | undefined,
  stepLog: string | null | undefined,
): string {
  const key = stepKey?.trim() || null;
  const raw = (stepLog || jobError || "Error desconocido").trim();
  if (!key) return raw;
  const label = pipelineStepLabel(key);
  const stripped = raw
    .replace(new RegExp(`^Paso «${key}» falló:\\s*`, "i"), "")
    .replace(new RegExp(`^Falló «${key}»:\\s*`, "i"), "")
    .trim();
  return `Falló «${key}» (${label}): ${stripped || raw}`;
}
