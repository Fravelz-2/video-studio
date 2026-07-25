/** Shared project canvas format presets (preview + Ajustes). */

export type ProjectFormatOption = {
  aspect: string;
  label: string;
  hint: string;
  w: number;
  h: number;
};

export const PROJECT_ASPECT_OPTIONS: ProjectFormatOption[] = [
  {
    aspect: "9:16",
    label: "9:16 Vertical",
    hint: "Reels, Stories, TikTok · 1080×1920",
    w: 1080,
    h: 1920,
  },
  {
    aspect: "16:9",
    label: "16:9 Horizontal",
    hint: "YouTube, landscape · 1920×1080",
    w: 1920,
    h: 1080,
  },
  {
    aspect: "1:1",
    label: "1:1 Cuadrado",
    hint: "Feed cuadrado · 1080×1080",
    w: 1080,
    h: 1080,
  },
  {
    aspect: "4:3",
    label: "4:3 Clásico",
    hint: "Formato clásico · 1440×1080",
    w: 1440,
    h: 1080,
  },
  {
    aspect: "21:9",
    label: "21:9 Ultrawide",
    hint: "Cinemático · 2560×1080",
    w: 2560,
    h: 1080,
  },
];

export const PROJECT_SIZE_PRESETS: Array<{
  w: number;
  h: number;
  label: string;
  aspect: string;
}> = [
  { w: 1080, h: 1920, label: "1080×1920", aspect: "9:16" },
  { w: 1920, h: 1080, label: "1080p", aspect: "16:9" },
  { w: 1280, h: 720, label: "720p", aspect: "16:9" },
  { w: 1080, h: 1080, label: "1:1", aspect: "1:1" },
  { w: 3840, h: 2160, label: "4K", aspect: "16:9" },
];

export function formatFromMediaSize(
  width: number,
  height: number,
): { w: number; h: number; aspect: string } {
  if (height > width * 1.05) {
    return { w: 1080, h: 1920, aspect: "9:16" };
  }
  if (Math.abs(width - height) / Math.max(width, height) < 0.08) {
    return { w: 1080, h: 1080, aspect: "1:1" };
  }
  return { w: 1920, h: 1080, aspect: "16:9" };
}
