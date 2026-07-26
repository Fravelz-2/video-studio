import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export type AgentDocMeta = {
  slug: string;
  title: string;
  href: string;
};

export type AgentDoc = AgentDocMeta & {
  body: string;
};

/** Map content filename (sans .md) → public URL path under /docs */
const SLUG_TO_HREF: Record<string, string> = {
  index: "/docs",
  auth: "/docs/auth",
  "playbook-talking-head": "/docs/playbook/talking-head-short",
  "api-overview": "/docs/api",
  "api-projects": "/docs/api/projects",
  "api-assets": "/docs/api/assets",
  "api-jobs": "/docs/api/jobs",
  "api-exports": "/docs/api/exports",
  "api-presets": "/docs/api/presets",
  "api-media": "/docs/api/media",
};

const HREF_TO_SLUG = Object.fromEntries(
  Object.entries(SLUG_TO_HREF).map(([slug, href]) => [href, slug]),
) as Record<string, string>;

function contentDir(): string {
  return path.join(process.cwd(), "content", "agents");
}

function parseFrontmatter(raw: string): { title?: string; body: string } {
  if (!raw.startsWith("---\n")) {
    return { body: raw };
  }
  const end = raw.indexOf("\n---\n", 4);
  if (end === -1) {
    return { body: raw };
  }
  const fm = raw.slice(4, end);
  const body = raw.slice(end + 5);
  let title: string | undefined;
  for (const line of fm.split("\n")) {
    const m = /^title:\s*(.+)\s*$/.exec(line);
    if (m) {
      title = m[1].trim().replace(/^["']|["']$/g, "");
      break;
    }
  }
  return { title, body };
}

export function hrefForSlug(slug: string): string | undefined {
  return SLUG_TO_HREF[slug];
}

export function slugForHref(href: string): string | undefined {
  const normalized = href.replace(/\/$/, "") || "/docs";
  return HREF_TO_SLUG[normalized];
}

export async function listAgentDocs(): Promise<AgentDocMeta[]> {
  const dir = contentDir();
  const files = await readdir(dir);
  const docs: AgentDocMeta[] = [];
  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    const slug = file.slice(0, -3);
    const href = SLUG_TO_HREF[slug];
    if (!href) continue;
    const raw = await readFile(path.join(dir, file), "utf8");
    const { title } = parseFrontmatter(raw);
    docs.push({
      slug,
      href,
      title: title ?? slug,
    });
  }
  return docs.sort((a, b) => a.href.localeCompare(b.href));
}

export async function getAgentDocBySlug(slug: string): Promise<AgentDoc | null> {
  const href = SLUG_TO_HREF[slug];
  if (!href) return null;
  try {
    const raw = await readFile(path.join(contentDir(), `${slug}.md`), "utf8");
    const { title, body } = parseFrontmatter(raw);
    return {
      slug,
      href,
      title: title ?? slug,
      body,
    };
  } catch {
    return null;
  }
}

export async function getAgentDocByHref(href: string): Promise<AgentDoc | null> {
  const slug = slugForHref(href);
  if (!slug) return null;
  return getAgentDocBySlug(slug);
}

/** Nav order for the docs sidebar */
export const DOCS_NAV: Array<{ href: string; label: string }> = [
  { href: "/docs", label: "Overview" },
  { href: "/docs/auth", label: "Auth" },
  { href: "/docs/playbook/talking-head-short", label: "Playbook" },
  { href: "/docs/api", label: "API" },
  { href: "/docs/api/projects", label: "Projects" },
  { href: "/docs/api/assets", label: "Assets" },
  { href: "/docs/api/jobs", label: "Jobs" },
  { href: "/docs/api/exports", label: "Exports" },
  { href: "/docs/api/presets", label: "Presets" },
  { href: "/docs/api/media", label: "Media" },
];
