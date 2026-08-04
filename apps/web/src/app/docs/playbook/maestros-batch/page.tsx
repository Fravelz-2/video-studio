import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { docsPageMetadata } from "@/components/docs/docs-seo";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = docsPageMetadata(
  "/docs/playbook/maestros-batch",
);

export default async function PlaybookMaestrosBatchPage() {
  const doc = await getAgentDocBySlug("playbook-maestros-batch");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
