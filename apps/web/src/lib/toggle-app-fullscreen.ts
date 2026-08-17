export type FullscreenToggleResult = "entered" | "exited" | "failed";

export async function toggleAppFullscreen(
  doc: Document = document,
): Promise<FullscreenToggleResult> {
  try {
    if (!doc.fullscreenElement) {
      await doc.documentElement.requestFullscreen();
      return "entered";
    }
    await doc.exitFullscreen();
    return "exited";
  } catch {
    return "failed";
  }
}
