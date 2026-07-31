export interface CaptionCue {
  start: number;
  end: number;
  text: string;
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
