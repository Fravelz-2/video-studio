import type { Keyframe } from "@video-studio/core";
import { createKeyframe } from "@video-studio/core";

export type SpeechWord = { start: number; end: number; text: string };

/**
 * Pick up to `maxPeaks` speech-density peaks (local time candidates).
 */
export function pickSpeechDensityPeaks(
  words: SpeechWord[],
  opts: { windowSec?: number; minWords?: number; maxPeaks?: number } = {},
): number[] {
  const win = opts.windowSec ?? 2.5;
  const minWords = opts.minWords ?? 6;
  const maxPeaks = opts.maxPeaks ?? 4;
  if (!words.length) return [];

  const end = words.at(-1)?.end ?? 0;
  const scored: Array<{ t: number; n: number }> = [];
  for (let t = 0; t < end; t += win) {
    const n = words.filter((w) => w.start >= t && w.start < t + win).length;
    if (n >= minWords) scored.push({ t: t + win / 2, n });
  }
  scored.sort((a, b) => b.n - a.n || a.t - b.t);

  const picked: number[] = [];
  for (const s of scored) {
    if (picked.length >= maxPeaks) break;
    if (picked.some((p) => Math.abs(p - s.t) < win)) continue;
    picked.push(s.t);
  }
  return picked.sort((a, b) => a - b);
}

/** Build scale keyframes (1 → punch → settle) for auto-zoom punches. */
export function buildAutoZoomScaleKeyframes(
  peaks: number[],
  clipDuration: number,
  punchScale = 1.12,
): Keyframe[] {
  const dur = Math.max(0.1, clipDuration);
  const limited = peaks.slice(0, 4).map((pt) =>
    Math.min(dur * 0.9, Math.max(0.2, pt)),
  );
  const scaleKfs: Keyframe[] = [createKeyframe(0, 1, "easeOutQuart")];
  for (const local of limited) {
    scaleKfs.push(
      createKeyframe(Math.max(0, local - 0.35), 1, "easeInOut"),
      createKeyframe(local, punchScale, "easeOutQuart"),
      createKeyframe(Math.min(dur, local + 0.5), 1.04, "easeInOut"),
    );
  }
  scaleKfs.push(createKeyframe(dur, 1, "linear"));
  return scaleKfs;
}

/** Sample piecewise-linear scale from keyframes at time t. */
export function sampleScaleAt(keyframes: Keyframe[], t: number): number {
  if (!keyframes.length) return 1;
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return sorted[0].value;
  if (t >= sorted[sorted.length - 1].t) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
      return a.value + (b.value - a.value) * u;
    }
  }
  return 1;
}

/**
 * Build an ffmpeg zoompan `z`/`x`/`y` expression from scale keyframes.
 * faceX (0–1) biases pan when zoomed.
 * Uses output frame index `on` / fps as time (zoompan has no reliable `t`).
 */
export function buildZoompanExprs(
  keyframes: Keyframe[],
  opts: { faceX?: number; fps?: number; width?: number; height?: number } = {},
): { z: string; x: string; y: string; s: string; fps: number } {
  const faceX = Math.min(1, Math.max(0, opts.faceX ?? 0.5));
  const fps = opts.fps ?? 30;
  const w = opts.width ?? 1080;
  const h = opts.height ?? 1920;
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  const timeVar = `on/${fps}`;
  let zExpr = "1";
  for (let i = sorted.length - 2; i >= 0; i--) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const dt = Math.max(1e-3, b.t - a.t);
    const lerp = `${a.value}+(${b.value}-${a.value})*((${timeVar}-${a.t})/${dt})`;
    zExpr = `if(between(${timeVar}\\,${a.t}\\,${b.t})\\,${lerp}\\,${zExpr})`;
  }
  if (!sorted.length) zExpr = "1";
  else if (sorted.length === 1) zExpr = String(sorted[0].value);

  const x = `(iw-iw/zoom)*${faceX.toFixed(4)}`;
  const y = `(ih-ih/zoom)*0.5`;
  return {
    z: zExpr,
    x,
    y,
    s: `${w}x${h}`,
    fps,
  };
}
