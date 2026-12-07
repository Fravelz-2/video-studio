export type AsrChunk = {
  text: string;
  timestamp: [number, number | null];
};

export type AsrWord = { start: number; end: number; text: string };

/** Used when Whisper leaves the last segment open-ended. */
const OPEN_SEGMENT_SEC = 2;

/**
 * Split Whisper segments into words, spreading each segment's time across its
 * words by character length (segment timestamps are reliable, word ones are not
 * available in every exported model).
 */
export function chunksToWords(chunks: AsrChunk[]): AsrWord[] {
  const words: AsrWord[] = [];
  for (const chunk of chunks) {
    const tokens = chunk.text.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const start = Math.max(0, chunk.timestamp[0] ?? 0);
    const rawEnd = chunk.timestamp[1];
    const end =
      rawEnd != null && rawEnd > start ? rawEnd : start + OPEN_SEGMENT_SEC;
    const total = tokens.reduce((sum, t) => sum + t.length, 0);
    let cursor = start;
    for (const token of tokens) {
      const span = ((end - start) * token.length) / total;
      words.push({ start: cursor, end: cursor + span, text: token });
      cursor += span;
    }
  }
  return words;
}
