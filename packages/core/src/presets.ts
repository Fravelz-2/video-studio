import type { Pipeline } from "./types";

/** Full Talking Head → Short (productized default). */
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
    { key: "fit-vertical", options: { aspect: "9:16" } },
    { key: "auto-zoom" },
    {
      key: "burn-captions",
      options: { burn: true, profile: "shorts-1080" },
    },
    { key: "bed-music", options: { enabled: false } },
    { key: "thumbnail" },
    { key: "copywriting", options: { platform: "youtube_shorts" } },
    { key: "export", options: { profile: "shorts-1080", burn: false } },
  ],
};

/** Legacy MVP pack (kept for A/B compare; hidden from primary default). */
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
    {
      key: "burn-captions",
      options: { burn: true, profile: "shorts-1080" },
    },
    { key: "thumbnail" },
    { key: "export", options: { profile: "shorts-1080", burn: false } },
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
    { key: "export", options: { profile: "youtube-1080", burn: false } },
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
    {
      key: "highlight-detect",
      options: { maxHighlights: 5, awaitReview: true },
    },
    { key: "clip-batch", options: { profile: "shorts-1080" } },
  ],
};

export const longHighlights: Pipeline = {
  id: "long-highlights",
  name: "Long → Highlights",
  steps: [
    { key: "probe" },
    { key: "transcribe", options: { language: "es" } },
    {
      key: "highlight-detect",
      options: { maxHighlights: 8, awaitReview: true },
    },
    { key: "clip-batch", options: { profile: "shorts-1080" } },
  ],
};

/** Prompt → draft video (feature B). Frozen — hidden from product UI until quality bar. */
export const promptToVideo: Pipeline = {
  id: "prompt-to-video",
  name: "From prompt → Video",
  steps: [
    { key: "script", options: { language: "es" } },
    { key: "tts" },
    { key: "visuals" },
    { key: "assemble" },
    { key: "burn-captions", options: { burn: true } },
    { key: "thumbnail" },
    { key: "copywriting", options: { platform: "youtube_shorts" } },
    { key: "export", options: { profile: "shorts-1080", burn: false } },
  ],
};

export const PRESETS: Pipeline[] = [
  talkingHeadShort,
  talkingHeadShortMvp,
  silenceOnly,
  captionsOnly,
  podcastClips,
  longHighlights,
  promptToVideo,
];

export function getPreset(id: string): Pipeline | undefined {
  return PRESETS.find((p) => p.id === id);
}
