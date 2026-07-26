import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { getAgentDocBySlug } from "@/lib/agent-docs";

const RESOURCES = [
  "projects",
  "assets",
  "jobs",
  "exports",
  "presets",
  "media",
] as const;

type Resource = (typeof RESOURCES)[number];

type Props = { params: Promise<{ resource: string }> };

function isResource(value: string): value is Resource {
  return (RESOURCES as readonly string[]).includes(value);
}

export function generateStaticParams() {
  return RESOURCES.map((resource) => ({ resource }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { resource } = await params;
  if (!isResource(resource)) {
    return { title: "API", robots: { index: false, follow: false } };
  }
  const doc = await getAgentDocBySlug(`api-${resource}`);
  return {
    title: doc?.title ?? `API — ${resource}`,
    robots: { index: false, follow: false },
  };
}

export default async function ApiResourcePage({ params }: Props) {
  const { resource } = await params;
  if (!isResource(resource)) notFound();
  const doc = await getAgentDocBySlug(`api-${resource}`);
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
