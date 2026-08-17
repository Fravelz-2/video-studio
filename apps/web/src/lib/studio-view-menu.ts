export type ViewMenuItemId =
  | "automate"
  | "inspector"
  | "panels"
  | "fullscreen";

export type ViewPanelId = "catalog" | "inspector" | "timeline";

export const STUDIO_VIEW_MENU = {
  items: [
    { id: "automate" as const, label: "Automatizar" },
    { id: "inspector" as const, label: "Inspector" },
    { id: "panels" as const, label: "Paneles" },
    { id: "fullscreen" as const, label: "Pantalla completa", shortcut: "F11" },
  ],
  panels: [
    { id: "catalog" as const, label: "Catálogo" },
    { id: "inspector" as const, label: "Inspector" },
    { id: "timeline" as const, label: "Timeline" },
  ],
} satisfies {
  items: Array<{ id: ViewMenuItemId; label: string; shortcut?: string }>;
  panels: Array<{ id: ViewPanelId; label: string }>;
};
