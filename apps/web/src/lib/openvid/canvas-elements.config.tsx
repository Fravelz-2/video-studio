import type { ReactNode } from "react";

const PREFIX = "/openvid";

export interface ImageItem {
  id: string;
  name: string;
  imagePath: string;
  previewPath?: string;
}

export interface SvgItem {
  id: string;
  name: string;
}

export interface ImageCategory {
  id: string;
  title: string;
  items: ImageItem[];
}

export interface SvgCategory {
  id: string;
  title: string;
  items: SvgItem[];
}

function generateImageItems(
  folder: string,
  prefix: string,
  count: number,
): ImageItem[] {
  return Array.from({ length: count }, (_, i) => {
    const num = (i + 1).toString().padStart(2, "0");
    const id = `${prefix}-${num}`;
    return {
      id,
      name: `${prefix} ${num}`,
      imagePath: `${PREFIX}/elements/images/${folder}/${id}.webp`,
      previewPath: `${PREFIX}/elements/images/${folder}/${id}-preview.webp`,
    };
  });
}

export function getImagePreviewPath(item: ImageItem): string {
  return item.previewPath ?? item.imagePath;
}

export const PINNED_IMAGE_ITEMS: ImageItem[] = [
  "overlay-01",
  "overlay-11",
  "overlay-06",
  "sticker-01",
  "sticker-04",
  "sticker-39",
  "sticker-60",
  "asset-05",
].map((id) => {
  const folder = id.startsWith("sticker")
    ? "stickers"
    : id.startsWith("asset")
      ? "assets"
      : "overlays";
  return {
    id,
    name: id,
    imagePath: `${PREFIX}/elements/images/${folder}/${id}.webp`,
    previewPath: `${PREFIX}/elements/images/${folder}/${id}-preview.webp`,
  };
});

export const SVG_CATEGORIES: SvgCategory[] = [
  {
    id: "shapes",
    title: "Básicas",
    items: [
      { id: "rectangle", name: "Rectángulo" },
      { id: "circle", name: "Círculo" },
      { id: "triangle", name: "Triángulo" },
      { id: "hexagon", name: "Hexágono" },
      { id: "star", name: "Estrella" },
      { id: "heart", name: "Corazón" },
    ],
  },
  {
    id: "arrows",
    title: "Flechas",
    items: [
      { id: "arrow-right", name: "Derecha" },
      { id: "arrow-left", name: "Izquierda" },
      { id: "arrow-double", name: "Doble" },
    ],
  },
];

export const IMAGE_CATEGORIES: ImageCategory[] = [
  { id: "overlays", title: "Superposiciones", items: generateImageItems("overlays", "overlay", 15) },
  { id: "assets", title: "Recursos", items: generateImageItems("assets", "asset", 7) },
  { id: "stickers", title: "Stickers", items: generateImageItems("stickers", "sticker", 74) },
];

/** Simple SVG path/shape renderers for canvas overlay. */
export function renderSvgShape(
  svgId: string,
  color = "#ffffff",
): ReactNode {
  const common = { fill: color, width: "100%", height: "100%" };
  switch (svgId) {
    case "circle":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <circle cx="50" cy="50" r="45" />
        </svg>
      );
    case "triangle":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <polygon points="50,8 92,92 8,92" />
        </svg>
      );
    case "star":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <polygon points="50,5 61,38 96,38 68,59 79,92 50,72 21,92 32,59 4,38 39,38" />
        </svg>
      );
    case "heart":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <path d="M50 88 C20 65 8 45 8 30 C8 15 20 8 32 8 C40 8 46 12 50 20 C54 12 60 8 68 8 C80 8 92 15 92 30 C92 45 80 65 50 88 Z" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <polygon points="10,40 60,40 60,20 95,50 60,80 60,60 10,60" />
        </svg>
      );
    case "arrow-left":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <polygon points="90,40 40,40 40,20 5,50 40,80 40,60 90,60" />
        </svg>
      );
    case "hexagon":
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <polygon points="50,5 90,28 90,72 50,95 10,72 10,28" />
        </svg>
      );
    case "rectangle":
    default:
      return (
        <svg viewBox="0 0 100 100" {...common}>
          <rect x="8" y="18" width="84" height="64" rx="4" />
        </svg>
      );
  }
}
