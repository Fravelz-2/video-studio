import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = {
  title: "API overview",
  robots: { index: false, follow: false },
};

export default async function ApiOverviewPage() {
  const doc = await getAgentDocBySlug("api-overview");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
