#include "ui/PreviewMode.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

int main() {
  using vs::PreviewToggleResult;

  expect(vs::resolvePreviewToggle(true, true) == PreviewToggleResult::EnterSequence,
         "Secuencia con medio seleccionado");
  expect(vs::resolvePreviewToggle(true, false) == PreviewToggleResult::EnterSequence,
         "Secuencia sin medio en biblioteca");
  expect(vs::resolvePreviewToggle(false, true) == PreviewToggleResult::EnterMedia,
         "Medio con archivo seleccionado");
  expect(vs::resolvePreviewToggle(false, false) == PreviewToggleResult::RejectMediaNoAsset,
         "Medio sin selección no deja el modo a medias");

  expect(vs::librarySelectionEntersMedia(true),
         "clip seleccionado no bloquea la vista previa del medio");
  expect(vs::librarySelectionEntersMedia(false), "sin clip, clic en biblioteca entra en Medio");

  expect(vs::transportSkipUsesTimeline(true), "skip en Secuencia mueve el cabezal");
  expect(!vs::transportSkipUsesTimeline(false), "skip en Medio busca en el archivo");

  expect(vs::sequenceCompositorActive(true, true), "Secuencia con clips usa compositor");
  expect(!vs::sequenceCompositorActive(false, true), "Medio no deja teselas encima del archivo");
  expect(!vs::sequenceCompositorActive(true, false), "secuencia vacía sin compositor");

  expect(vs::previewAppliesTimelineClipFx(true), "Secuencia aplica vf del clip");
  expect(!vs::previewAppliesTimelineClipFx(false), "Medio no hereda máscara/filtros del clip");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok preview_mode_test\n");
  return 0;
}
