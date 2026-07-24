import type { Pipeline } from "./types";

/** Full north-star Talking Head → Short. */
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

/** Stable Automate pack until P6 polish lands. */
export const talkingHeadShortMvp: Pipeline = {
  id: "talking-head-short-mvp",
  name: "Talking Head → Short (MVP)",
  steps: [
    { key: "probe" },
    {
      key: "silence-cut",
      options: { thresholdDb: -35, minSilenceMs: 400, padMs: 120 },
    },
    { key: "transcribe", options: { language: "es" } },
    { key: "fit-vertical", options: { aspect: "9:16" } },
    { key: "burn-captions", options: { burn: true } },
    { key: "thumbnail" },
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

export const podcastClips: Pipeline = {
  id: "podcast-clips",
  name: "Podcast → Clips",
  steps: [
    { key: "probe" },
    {
      key: "silence-cut",
      options: { thresholdDb: -35, minSilenceMs: 500, padMs: 80 },
    },
    { key: "transcribe", options: { language: "es" } },
    { key: "highlight-detect", options: { maxHighlights: 5 } },
    { key: "fit-vertical", options: { aspect: "9:16" } },
    { key: "burn-captions", options: { burn: true } },
    { key: "thumbnail" },
    { key: "copywriting", options: { platform: "youtube_shorts" } },
    { key: "export", options: { profile: "shorts-1080" } },
  ],
};

export const longHighlights: Pipeline = {
  id: "long-highlights",
  name: "Long → Highlights",
  steps: [
    { key: "probe" },
    { key: "transcribe", options: { language: "es" } },
    { key: "highlight-detect", options: { maxHighlights: 8 } },
    { key: "export", options: { profile: "youtube-1080" } },
  ],
};

export const PRESETS: Pipeline[] = [
  talkingHeadShortMvp,
  talkingHeadShort,
  silenceOnly,
  captionsOnly,
  podcastClips,
  longHighlights,
];

export function getPreset(id: string): Pipeline | undefined {
  return PRESETS.find((p) => p.id === id);
}
