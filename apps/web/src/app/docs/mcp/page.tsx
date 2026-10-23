import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { docsPageMetadata } from "@/components/docs/docs-seo";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = docsPageMetadata("/docs/mcp");

export default async function DocsMcpPage() {
  const doc = await getAgentDocBySlug("mcp");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
