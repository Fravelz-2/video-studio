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

  expect(vs::transportClockFollowsTimeline(true), "reloj de Secuencia es el span del timeline");
  expect(!vs::transportClockFollowsTimeline(false), "reloj de Medio es el archivo");
  expect(vs::previewMixesTimelineAudio(true), "Secuencia mezcla camas y fades");
  expect(!vs::previewMixesTimelineAudio(false), "Medio no mezcla el corte encima del archivo");
  expect(vs::previewShowsProgramCanvas(true), "Secuencia muestra títulos");
  expect(!vs::previewShowsProgramCanvas(false), "Medio oculta el canvas del corte");
  expect(vs::previewShowsAspectGuide(true), "Secuencia muestra el marco de exportación");
  expect(!vs::previewShowsAspectGuide(false), "Medio muestra el archivo sin recorte 9:16");
  expect(vs::previewAppliesProjectLook(true), "Secuencia aplica look");
  expect(!vs::previewAppliesProjectLook(false), "Medio es la fuente sin look");
  expect(vs::keepPlayingOnPreviewModeSwitch(), "cambiar de modo no pausa ni lanza play");
  expect(!vs::mediaPreviewShowsSequenceProxyBadge(), "Medio no hereda el badge de proxy");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok preview_mode_test\n");
  return 0;
}
