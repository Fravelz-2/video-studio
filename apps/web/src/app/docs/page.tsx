import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = {
  title: "Agent docs",
  description:
    "Cómo operar Video Studio por API: auth, playbooks y referencia HTTP.",
  robots: { index: false, follow: false },
};

export default async function DocsIndexPage() {
  const doc = await getAgentDocBySlug("index");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
