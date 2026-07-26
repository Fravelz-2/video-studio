/**
 * Local copywriting heuristics from transcript text (no cloud).
 */
export function buildCopyFromTranscript(
  text: string,
  projectName: string,
  platform = "youtube_shorts",
): { title: string; description: string; hashtags: string[] } {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const sentences = cleaned
    .split(/(?<=[.!?¿¡])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  const strong =
    sentences.find((s) => BOOST.test(s) && s.length <= 100) ||
    sentences.find((s) => s.length >= 20 && s.length <= 90) ||
    sentences.find((s) => s.length <= 90) ||
    null;

  let titleSource = strong;
  if (!titleSource) {
    titleSource = cleaned.slice(0, 80);
  }
  if (!titleSource) {
    titleSource = projectName;
  }
  const titleBase = titleSource.replace(/^["']|["']$/g, "");
  let title = titleBase.slice(0, 80).trim();
  if (title.length > 0) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  const stop = new Set([
    "the",
    "a",
    "an",
    "and",
    "or",
    "to",
    "de",
    "la",
    "el",
    "en",
    "que",
    "un",
    "una",
    "los",
    "las",
    "y",
    "o",
    "para",
    "con",
    "por",
    "del",
    "es",
    "se",
    "lo",
    "como",
    "más",
    "pero",
    "this",
    "that",
    "with",
    "from",
    "your",
    "you",
    "are",
    "was",
    "were",
    "have",
    "has",
    "hola",
    "bueno",
    "bien",
    "este",
    "esta",
    "estos",
    "estas",
    "muy",
    "todo",
    "todos",
  ]);
  const freq = new Map<string, number>();
  for (const raw of cleaned.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []) {
    if (stop.has(raw)) continue;
    freq.set(raw, (freq.get(raw) ?? 0) + 1);
  }
  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([w]) => `#${w}`);

  const platformTags =
    platform === "youtube_shorts"
      ? ["#shorts", "#youtubeshorts"]
      : platform === "tiktok"
        ? ["#tiktok", "#fyp"]
        : ["#reels", "#viral"];

  const hashtags = [
    ...new Set([...top, ...platformTags, "#videostudio"]),
  ].slice(0, 8);

  const descBody = cleaned.slice(0, 420) || title;
  const description = `${descBody}${hashtags.length ? `\n\n${hashtags.join(" ")}` : ""}`;

  return {
    title: title || projectName,
    description,
    hashtags,
  };
}

const BOOST =
  /\b(por qué|porque|cómo|secret|tip|hack|nunca|siempre|importante|clave|why|how|never|always|aprende|truco|error)\b/i;

export function scoreHighlightWindows(
  words: Array<{ start: number; end: number; text: string }>,
  opts: { maxHighlights?: number; windowSec?: number } = {},
): Array<{ start: number; end: number; score: number; reason: string }> {
  const max = opts.maxHighlights ?? 5;
  const windowSec = opts.windowSec ?? 40;
  if (!words.length) return [];

  const duration = words[words.length - 1].end;
  const candidates: Array<{
    start: number;
    end: number;
    score: number;
    reason: string;
  }> = [];

  const step = Math.max(8, windowSec / 2);
  for (let t = 0; t < duration; t += step) {
    const end = Math.min(duration, t + windowSec);
    const slice = words.filter((w) => w.start >= t && w.start < end);
    if (slice.length < 8) continue;

    const density = Math.min(1, slice.length / 55);
    const text = slice.map((w) => w.text).join(" ");
    const boost = BOOST.test(text) ? 0.15 : 0;
    // Continuity: reward fewer large gaps between words
    let gapPenalty = 0;
    for (let i = 1; i < slice.length; i++) {
      const gap = slice[i].start - slice[i - 1].end;
      if (gap > 1.2) gapPenalty += 0.02;
    }
    const score = Math.min(1, density + boost - Math.min(0.35, gapPenalty));
    if (score < 0.28) continue;
    candidates.push({
      start: t,
      end,
      score,
      reason: slice
        .slice(0, 10)
        .map((w) => w.text)
        .join(" "),
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  // Non-overlapping greedy pick
  const picked: typeof candidates = [];
  for (const c of candidates) {
    if (picked.length >= max) break;
    if (picked.some((p) => !(c.end <= p.start || c.start >= p.end))) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a.start - b.start);
}
