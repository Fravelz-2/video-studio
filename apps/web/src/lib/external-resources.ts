/** Curated external tools shown in Medios → Recursos → Enlaces. */

export type ExternalResource = {
  id: string;
  name: string;
  url: string;
  blurb: string;
  tags: string[];
};

export const EXTERNAL_RESOURCES: readonly ExternalResource[] = [
  {
    id: "swishy",
    name: "Swishy",
    url: "https://www.swishy.ai/",
    blurb:
      "Motion graphics y tipografía cinética con IA — overlays y animaciones rápidas para shorts.",
    tags: ["motion", "ia", "overlays"],
  },
  {
    id: "originkit",
    name: "OriginKit",
    url: "https://www.originkit.dev/",
    blurb:
      "Kit de componentes React con efectos (texto, cursores, galerías) útil como referencia visual.",
    tags: ["ui", "motion", "react"],
  },
] as const;

export function filterExternalResources(
  resources: readonly ExternalResource[],
  query: string,
): ExternalResource[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...resources];
  return resources.filter(
    (r) =>
      r.name.toLowerCase().includes(q) ||
      r.blurb.toLowerCase().includes(q) ||
      r.tags.some((t) => t.includes(q)) ||
      r.url.toLowerCase().includes(q),
  );
}
