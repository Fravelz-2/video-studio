const PREFIX = "/openvid";

export type WallpaperCategoryId = "pattern" | "gradient" | "desktop" | "minimal";

export interface WallpaperItem {
  index: number;
  filename: string;
  fullUrl: string;
  previewUrl: string;
}

export interface WallpaperCategory {
  id: WallpaperCategoryId;
  label: string;
  items: WallpaperItem[];
}

const CATEGORY_CONFIGS: Array<{
  id: WallpaperCategoryId;
  label: string;
  count: number;
}> = [
  { id: "desktop", label: "Desktop", count: 75 },
  { id: "gradient", label: "Gradient", count: 91 },
  { id: "pattern", label: "Pattern", count: 49 },
  { id: "minimal", label: "Minimal", count: 65 },
];

let globalIndex = 0;
export const WALLPAPER_CATEGORIES: WallpaperCategory[] = CATEGORY_CONFIGS.map(
  (config) => {
    const items: WallpaperItem[] = [];
    for (let i = 1; i <= config.count; i++) {
      const slug = `${config.id}-${i.toString().padStart(2, "0")}`;
      items.push({
        index: globalIndex++,
        filename: slug,
        fullUrl: `${PREFIX}/images/backgrounds/${config.id}/${slug}.jpg`,
        previewUrl: `${PREFIX}/images/backgrounds/${config.id}/${slug}.avif`,
      });
    }
    return { id: config.id, label: config.label, items };
  },
);

export const WALLPAPER_MAP = new Map<number, WallpaperItem>(
  WALLPAPER_CATEGORIES.flatMap((c) =>
    c.items.map((i) => [i.index, i] as const),
  ),
);

export function getWallpaperByIndex(index: number) {
  return WALLPAPER_MAP.get(index);
}
