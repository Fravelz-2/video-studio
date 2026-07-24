import type { Pipeline } from "./types";

/** Talking Head → Short — includes the default five automation tasks. */
export const talkingHeadShort: Pipeline = {
  id: "talking-head-short",
  name: "Talking Head → Short",
  steps: [
    { key: "probe" },
    {
      key: "silence-cut",
      options: { thresholdDb: -35, minSilenceMs: 400, padMs: 120 },
    },
    { key: "noise-reduce", options: { strength: "light" } },
    { key: "transcribe", options: { language: "es" } },
    { key: "auto-zoom" },
    { key: "fit-vertical", options: { aspect: "9:16" } },
    { key: "burn-captions", options: { burn: true } },
    { key: "bed-music", options: { enabled: false } },
    { key: "thumbnail" },
    { key: "copywriting", options: { platform: "youtube_shorts" } },
    { key: "export", options: { profile: "shorts-1080" } },
  ],
};

export const silenceOnly: Pipeline = {
  id: "silence-only",
  name: "Silence only",
  steps: [
    { key: "probe" },
    {
      key: "silence-cut",
      options: { thresholdDb: -35, minSilenceMs: 400, padMs: 120 },
    },
    { key: "export", options: { profile: "youtube-1080" } },
  ],
};

export const captionsOnly: Pipeline = {
  id: "captions-only",
  name: "Captions only",
  steps: [
    { key: "probe" },
    { key: "transcribe", options: { language: "es" } },
    { key: "burn-captions", options: { burn: true } },
    { key: "export", options: { profile: "youtube-1080" } },
  ],
};

export const PRESETS: Pipeline[] = [
  talkingHeadShort,
  silenceOnly,
  captionsOnly,
];

export function getPreset(id: string): Pipeline | undefined {
  return PRESETS.find((p) => p.id === id);
}
