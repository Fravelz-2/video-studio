import { HomeStudioClient } from "@/components/HomeStudioClient";
import { getOrCreateLatestProjectId } from "@/lib/projects/create-project";

export const dynamic = "force-dynamic";

export default async function AutomateHomePage() {
  const projectId = await getOrCreateLatestProjectId();
  return <HomeStudioClient projectId={projectId} />;
}
