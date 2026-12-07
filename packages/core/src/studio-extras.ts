/** Types ported from OpenVid for canvas, zoom, look, and mockups. */

export type CanvasElementType = "svg" | "image" | "text";

export interface CanvasElementBase {
  id: string;
  type: CanvasElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  visible?: boolean;
  locked?: boolean;
  groupId?: string;
  /** Timeline start (seconds). Defaults to 0 when omitted. */
  start?: number;
  /** Visible duration (seconds). Defaults to full composition when omitted. */
  duration?: number;
  /** Per-property keyframe tracks (local time 0…duration). */
  animation?: import("./keyframes").KeyframeTrack[];
}

export interface SvgCanvasElement extends CanvasElementBase {
  type: "svg";
  category: string;
  svgId: string;
  color?: string;
}

export interface ImageCanvasElement extends CanvasElementBase {
  type: "image";
  category: string;
  imagePath: string;
}

export type TextBackgroundFit = "hug" | "fill";

export interface TextPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface TextCornerRadii {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

export interface TextBackgroundSolid {
  kind: "solid";
  color: string;
  /** 0–1 */
  opacity: number;
}

export interface TextBackgroundGradient {
  kind: "gradient";
  colorA: string;
  colorB: string;
  /** 0–1; applies to the whole gradient */
  opacity: number;
  /** 0 = left→right, 90 = top→bottom */
  angleDeg: number;
}

export type TextBackground = TextBackgroundSolid | TextBackgroundGradient;

export interface TextCanvasElement extends CanvasElementBase {
  type: "text";
  content: string;
  /** Design font size in px at COMPOSITION_REF_HEIGHT (1080). Scaled at render time. */
  fontSize: number;
  fontFamily: string;
  fontWeight: "normal" | "medium" | "bold";
  color: string;
  /** Omit = no background (transparent). */
  background?: TextBackground;
  /** Design px @ COMPOSITION_REF_HEIGHT. */
  padding?: TextPadding;
  /** Design px @ COMPOSITION_REF_HEIGHT. */
  borderRadius?: TextCornerRadii;
  /** Default `"hug"` when background is set. */
  backgroundFit?: TextBackgroundFit;
}

export type CanvasElement =
  | SvgCanvasElement
  | ImageCanvasElement
  | TextCanvasElement;

export interface ZoomFragment {
  id: string;
  startTime: number;
  endTime: number;
  zoomLevel: number;
  speed: number;
  focusX: number;
  focusY: number;
  movementEnabled?: boolean;
  movementEndX?: number;
  movementEndY?: number;
  enable3D?: boolean;
  perspective3DIntensity?: number;
  perspective3DAngleX?: number;
  perspective3DAngleY?: number;
}

export type BackgroundKind = "none" | "wallpaper" | "color" | "image";

export interface EditorLook {
  backgroundKind: BackgroundKind;
  wallpaperIndex: number | null;
  backgroundColor: string;
  backgroundImageUrl: string | null;
  blur: number;
  padding: number;
  cornerRadius: number;
  shadow: number;
  aspectRatio: string;
  muteOriginalAudio: boolean;
  masterVolume: number;
  colorGrade: {
    brightness: number;
    contrast: number;
    saturation: number;
  };
}

export interface MockupPose {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  /** Uniform scale (1 = default). */
  scale: number;
}

export interface MockupState {
  mockup2dId: string;
  mockup3dDevice: string | null;
  /** GLB/GLTF URL when using a user-uploaded device (`mockup3dDevice === "custom"`). */
  customModelUrl: string | null;
  customModelLabel: string | null;
  pose: MockupPose;
}

export interface CameraOverlay {
  enabled: boolean;
  corner: "tl" | "tr" | "bl" | "br";
  size: number;
  mirror: boolean;
}

export interface StudioExtras {
  canvasElements: CanvasElement[];
  /** @deprecated Prefer studio.animation / clip tracks; kept for migration. */
  zoomFragments: ZoomFragment[];
  look: EditorLook;
  mockup: MockupState;
  camera: CameraOverlay;
  selectedElementId: string | null;
  selectedZoomId: string | null;
  /**
   * Manual composition length (seconds), used only while the timeline has no
   * clips. With clips, the composition ends where the content ends. Defaults to
   * {@link DEFAULT_TIMELINE_DURATION_SEC} when omitted.
   */
  timelineDurationSec?: number;
  /** Composition-level look animation tracks. */
  animation?: import("./keyframes").KeyframeTrack[];
  /** Imported media folders (flat, one level). */
  mediaLibrary?: {
    folders: Array<{ id: string; name: string }>;
    /** assetId → folderId | null (root). Missing keys = root. */
    assetFolderIds: Record<string, string | null>;
  };
}

export const DEFAULT_EDITOR_LOOK: EditorLook = {
  backgroundKind: "color",
  wallpaperIndex: null,
  backgroundColor: "#000000",
  backgroundImageUrl: null,
  blur: 0,
  padding: 0,
  cornerRadius: 0,
  shadow: 0,
  aspectRatio: "16:9",
  muteOriginalAudio: false,
  masterVolume: 1,
  colorGrade: { brightness: 0, contrast: 1, saturation: 1 },
};

/** Length (seconds) of a composition without timeline clips (text, stickers, nothing). */
export const DEFAULT_TIMELINE_DURATION_SEC = 5;

/** Smallest editable composition length (seconds). */
export const MIN_TIMELINE_DURATION_SEC = 1;

export const DEFAULT_MOCKUP_POSE: MockupPose = {
  x: 0,
  y: 0,
  z: 0,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  scale: 1,
};

export const DEFAULT_MOCKUP_STATE: MockupState = {
  mockup2dId: "none",
  mockup3dDevice: null,
  customModelUrl: null,
  customModelLabel: null,
  pose: { ...DEFAULT_MOCKUP_POSE },
};

export const DEFAULT_CAMERA: CameraOverlay = {
  enabled: false,
  corner: "br",
  size: 24,
  mirror: true,
};

export const DEFAULT_STUDIO_EXTRAS: StudioExtras = {
  canvasElements: [],
  zoomFragments: [],
  look: DEFAULT_EDITOR_LOOK,
  mockup: DEFAULT_MOCKUP_STATE,
  camera: DEFAULT_CAMERA,
  selectedElementId: null,
  selectedZoomId: null,
  timelineDurationSec: DEFAULT_TIMELINE_DURATION_SEC,
};

export const TEXT_PRESETS = [
  { label: "Título", fontSize: 48, weight: "bold" as const, sample: "Título" },
  { label: "Subtítulo", fontSize: 32, weight: "medium" as const, sample: "Subtítulo" },
  { label: "Cuerpo", fontSize: 24, weight: "normal" as const, sample: "Texto" },
  { label: "Caption", fontSize: 18, weight: "normal" as const, sample: "Caption" },
];

export const FONT_FAMILIES = [
  "Inter",
  "Roboto",
  "Arial",
  "Georgia",
  "Courier New",
  "Comic Sans MS",
];

export const MOCKUP_2D_IDS = [
  "none",
  "macos",
  "chrome",
  "outline",
  "iphone-slim",
  "s24-ultra",
  "vscode",
] as const;

export const MOCKUP_3D_DEVICES = [
  {
    id: "iphone-15",
    label: "iPhone 15",
    model: "/openvid/models/iphone-15-pro-max.glb",
  },
  {
    id: "iphone-13",
    label: "iPhone 13",
    model: "/openvid/models/apple_iphone_13_pro_max.glb",
  },
  {
    id: "macbook",
    label: "MacBook",
    model: "/openvid/models/mac-book.glb",
  },
  {
    id: "ipad",
    label: "iPad mini",
    model: "/openvid/models/ipad_mini_6_2021.glb",
  },
] as const;

/** Resolve the GLB URL for the active 3D mockup (built-in or custom upload). */
export function resolveMockup3dModelUrl(mockup: MockupState): string | null {
  if (!mockup.mockup3dDevice) return null;
  if (mockup.mockup3dDevice === "custom") {
    return mockup.customModelUrl;
  }
  return MOCKUP_3D_DEVICES.find((d) => d.id === mockup.mockup3dDevice)?.model ?? null;
}
