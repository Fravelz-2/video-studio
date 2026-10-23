import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/** Strip NULs and most control chars; keep newlines/tabs for multi-line captions. */
export function sanitizeDrawtextContent(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, 2000);
}

/**
 * Escape a filesystem path for use inside an FFmpeg filtergraph option value.
 * Colons and backslashes are special in filtergraphs.
 */
export function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
}

/** `subtitles=` vf fragment with a safely escaped path (no shell quoting). */
export function subtitlesFilter(subtitleFile: string): string {
  return `subtitles=${escapeFilterPath(subtitleFile)}`;
}

/**
 * Write sanitized text to `dir/drawtext-N.txt` and return the absolute path
 * suitable for `drawtext=textfile=...`.
 */
export async function writeDrawtextFile(
  dir: string,
  text: string,
  basename = "drawtext.txt",
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, basename);
  await writeFile(filePath, sanitizeDrawtextContent(text), "utf8");
  return filePath;
}

/** Build a drawtext vf fragment using textfile= (never interpolate raw user text). */
export function drawtextFilterFromFile(
  textFilePath: string,
  opts?: { fontcolor?: string; fontsize?: number },
): string {
  const fontcolor = opts?.fontcolor ?? "white";
  const fontsize = opts?.fontsize ?? 42;
  const escaped = escapeFilterPath(textFilePath);
  return `drawtext=textfile=${escaped}:fontcolor=${fontcolor}:fontsize=${fontsize}:x=(w-text_w)/2:y=(h-text_h)/2`;
}
