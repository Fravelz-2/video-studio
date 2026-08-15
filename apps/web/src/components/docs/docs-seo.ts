/** Shared copy for docs `<title>` / description / Open Graph. */
export const DOCS_SEO: Record<
  string,
  { title: string; description: string }
> = {
  "/docs": {
    title: "Agent docs",
    description:
      "Guías para operar Video Studio por HTTP: auth, playbooks y referencia de API.",
  },
  "/docs/auth": {
    title: "Auth",
    description:
      "Autenticación Bearer y query token para las rutas /api de Video Studio.",
  },
  "/docs/mcp": {
    title: "MCP",
    description:
      "Servidor MCP local para agentes: tools, playbooks Talking Head y Maestros.",
  },
  "/docs/playbook/talking-head-short": {
    title: "Playbook — Talking Head → Short",
    description:
      "Flujo API-first: subir talking-head, lanzar preset y descargar el export.",
  },
  "/docs/playbook/maestros": {
    title: "Playbook — Maestros del Fútbol (1 clip)",
    description:
      "Clip de fútbol → proyecto con plantilla Maestros vía from-template.",
  },
  "/docs/playbook/maestros-batch": {
    title: "Playbook — Maestros batch (2–4 clips)",
    description:
      "Carpeta de MP4 → varios proyectos Maestros con el script batch.",
  },
  "/docs/api": {
    title: "API overview",
    description:
      "Tabla de endpoints HTTP de Video Studio: projects, assets, jobs, exports y más.",
  },
  "/docs/api/projects": {
    title: "API — Projects",
    description: "CRUD de proyectos, from-prompt, from-template y variables.",
  },
  "/docs/api/assets": {
    title: "API — Assets",
    description: "Subida multipart de media y metadatos de assets.",
  },
  "/docs/api/jobs": {
    title: "API — Jobs",
    description: "Pipeline de jobs: crear, poll, cancel, retry y resume.",
  },
  "/docs/api/exports": {
    title: "API — Exports",
    description: "Descarga de artefactos de export por job.",
  },
  "/docs/api/presets": {
    title: "API — Presets",
    description: "Listado de pipelines canónicos de automatización.",
  },
  "/docs/api/media": {
    title: "API — Media",
    description: "Stream de archivos de media del studio.",
  },
};

export function docsPageMetadata(href: string) {
  const seo = DOCS_SEO[href] ?? {
    title: "Docs",
    description: "Documentación de agentes de Video Studio.",
  };
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: href },
    robots: { index: true, follow: true },
    openGraph: {
      title: seo.title,
      description: seo.description,
      url: href,
      type: "article" as const,
    },
    twitter: {
      title: seo.title,
      description: seo.description,
    },
  };
}
