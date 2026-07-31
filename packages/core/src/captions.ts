export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

export type TimedWord = { start: number; end: number; text: string };

/**
 * Words overlapping `[windowStart, windowEnd)`, remapped to clip-local time.
 * Inclusive overlap (not fully-contained) so edge words are not dropped from packs.
 */
export function sliceWordsToWindow(
  words: TimedWord[],
  windowStart: number,
  windowEnd: number,
): TimedWord[] {
  const duration = Math.max(0, windowEnd - windowStart);
  if (!(duration > 0) || !words.length) return [];

  const out: TimedWord[] = [];
  for (const w of words) {
    if (!(w.end > windowStart && w.start < windowEnd)) continue;
    const start = Math.max(0, w.start - windowStart);
    const end = Math.min(duration, Math.max(start, w.end - windowStart));
    if (!(end > start)) continue;
    out.push({ ...w, start, end });
  }
  return out;
}

/** Group words into ~caption cues. */
export function wordsToCues(
  words: Array<{ start: number; end: number; text: string }>,
  maxWords = 5,
): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let buf: typeof words = [];
  for (const w of words) {
    buf.push(w);
    if (buf.length >= maxWords) {
      cues.push({
        start: buf[0].start,
        end: buf[buf.length - 1].end,
        text: buf.map((x) => x.text).join(" "),
      });
      buf = [];
    }
  }
  if (buf.length) {
    cues.push({
      start: buf[0].start,
      end: buf[buf.length - 1].end,
      text: buf.map((x) => x.text).join(" "),
    });
  }
  return cues;
}
