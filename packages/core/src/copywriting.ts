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
    "of",
    "in",
    "on",
    "for",
    "is",
    "it",
    "be",
    "as",
    "at",
    "by",
    "not",
    "can",
    "just",
    "really",
    "like",
    "about",
    "into",
    "from",
    "with",
    "that",
    "this",
    "these",
    "those",
    "your",
    "you",
    "are",
    "was",
    "were",
    "have",
    "has",
    "had",
    "will",
    "would",
    "could",
    "should",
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
    "al",
    "es",
    "se",
    "lo",
    "como",
    "más",
    "pero",
    "porque",
    "cuando",
    "donde",
    "también",
    "ahora",
    "entonces",
    "hola",
    "bueno",
    "bien",
    "este",
    "esta",
    "estos",
    "estas",
    "eso",
    "esa",
    "muy",
    "todo",
    "todos",
    "todas",
    "hay",
    "ser",
    "estar",
    "hace",
    "hacer",
    "vamos",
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
  /\b(por qué|porque|cómo|qué pasa|secret|tip|hack|nunca|siempre|importante|clave|why|how|never|always|aprende|truco|error|pregunta|mira|atención|ojo|watch|stop|don't|guide|tutorial|mistake)\b/i;

const QUESTION =
  /(\?|¿|por qué|cómo|what if|why |how )/i;

/**
 * Score transcript windows for long-form → clips.
 * Precision over recall: density + speech continuity + keyword/question boost,
 * then snap to spoken bounds and greedily pick non-overlapping peaks.
 */
export function scoreHighlightWindows(
  words: Array<{ start: number; end: number; text: string }>,
  opts: { maxHighlights?: number; windowSec?: number } = {},
): Array<{ start: number; end: number; score: number; reason: string }> {
  const max = opts.maxHighlights ?? 5;
  const windowSec = opts.windowSec ?? 35;
  if (!words.length) return [];

  const duration = words[words.length - 1].end;
  if (!(duration > 1)) return [];

  const candidates: Array<{
    start: number;
    end: number;
    score: number;
    reason: string;
  }> = [];

  const step = Math.max(5, windowSec / 3);
  for (let t = 0; t < duration; t += step) {
    const end = Math.min(duration, t + windowSec);
    const slice = words.filter((w) => w.start >= t && w.start < end);
    if (slice.length < 10) continue;

    const spokenStart = slice[0].start;
    const spokenEnd = slice[slice.length - 1].end;
    const spokenDur = Math.max(0.1, spokenEnd - spokenStart);
    const density = Math.min(1, slice.length / (spokenDur * 2.2));

    const text = slice.map((w) => w.text).join(" ");
    const boost = (BOOST.test(text) ? 0.12 : 0) + (QUESTION.test(text) ? 0.1 : 0);

    let gapPenalty = 0;
    let gaps = 0;
    for (let i = 1; i < slice.length; i++) {
      const gap = slice[i].start - slice[i - 1].end;
      if (gap > 0.9) {
        gapPenalty += Math.min(0.08, gap * 0.03);
        gaps += 1;
      }
    }
    const continuity = Math.max(0, 1 - gaps / Math.max(1, slice.length / 8));

    // Prefer punchy 18–42s spoken spans over sparse long windows
    const span = spokenEnd - spokenStart;
    const spanScore =
      span >= 18 && span <= 42 ? 0.08 : span < 12 ? -0.08 : span > 55 ? -0.1 : 0;

    const score = Math.min(
      1,
      density * 0.55 + continuity * 0.25 + boost + spanScore - Math.min(0.35, gapPenalty),
    );
    if (score < 0.32) continue;

    const pad = 0.15;
    candidates.push({
      start: Math.max(0, spokenStart - pad),
      end: Math.min(duration, spokenEnd + pad),
      score,
      reason: slice
        .slice(0, 12)
        .map((w) => w.text)
        .join(" "),
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: typeof candidates = [];
  for (const c of candidates) {
    if (picked.length >= max) break;
    if (picked.some((p) => !(c.end <= p.start || c.start >= p.end))) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a.start - b.start);
}

