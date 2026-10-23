import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { docsPageMetadata } from "@/components/docs/docs-seo";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = docsPageMetadata("/docs/api");

export default async function ApiOverviewPage() {
  const doc = await getAgentDocBySlug("api-overview");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
