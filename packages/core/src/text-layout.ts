export type TextMeasurer = (text: string) => number;

/**
 * Split on explicit `\n`, then word-wrap each paragraph at spaces so lines
 * fit within `maxWidth` (as reported by `measure`). An overlong single word
 * stays on its own line rather than being character-split.
 */
export function wrapTextToLines(
  text: string,
  maxWidth: number,
  measure: TextMeasurer,
): string[] {
  const paragraphs = String(text ?? "").split("\n");
  const out: string[] = [];
  const limit = Number.isFinite(maxWidth) ? maxWidth : Infinity;

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      out.push("");
      continue;
    }
    if (!(limit > 0) || measure(paragraph) <= limit) {
      out.push(paragraph);
      continue;
    }

    const words = paragraph.split(/ +/);
    let current = "";
    for (const word of words) {
      if (!word) continue;
      const candidate = current ? `${current} ${word}` : word;
      if (!current || measure(candidate) <= limit) {
        current = candidate;
        continue;
      }
      out.push(current);
      current = word;
    }
    if (current) out.push(current);
  }

  return out.length > 0 ? out : [""];
}

export function measureTextBlock(
  lines: string[],
  lineHeightPx: number,
  measure: TextMeasurer,
): { contentW: number; contentH: number } {
  let contentW = 0;
  for (const line of lines) {
    contentW = Math.max(contentW, measure(line));
  }
  const contentH = Math.max(lineHeightPx, lines.length * lineHeightPx);
  return { contentW, contentH };
}
