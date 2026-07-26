import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentMarkdown } from "@/components/docs/AgentMarkdown";
import { getAgentDocBySlug } from "@/lib/agent-docs";

export const metadata: Metadata = {
  title: "Playbook — Talking Head → Short",
  robots: { index: false, follow: false },
};

export default async function PlaybookTalkingHeadPage() {
  const doc = await getAgentDocBySlug("playbook-talking-head");
  if (!doc) notFound();
  return <AgentMarkdown content={doc.body} />;
}
