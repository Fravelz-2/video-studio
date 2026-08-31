#include "ui/SequencePlayback.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectNear(double a, double b, double eps, const char *msg) {
  const double d = a > b ? a - b : b - a;
  expect(d <= eps, msg);
}

int main() {
  expect(!vs::leaveGapClearsSequencePlaying(), "salir de hueco no cancela sequencePlaying");

  expect(!vs::mpvPauseClearsSequencePlaying(true, true),
         "reloj de hueco activo: pause mpv no cancela");
  expect(!vs::mpvPauseClearsSequencePlaying(false, true),
         "secuencia activa: pause transitorio no cancela");
  expect(vs::mpvPauseClearsSequencePlaying(false, false),
         "sin intención de play: pause puede sincronizar");

  expect(!vs::pauseAfterFileLoad(true, false), "live follow no pausa");
  expect(!vs::pauseAfterFileLoad(false, true), "secuencia en play no pausa al cargar");
  expect(vs::pauseAfterFileLoad(false, false), "scrub/carga normal sí pausa");

  expect(vs::sequenceAdvanceEpsilon() > 0.0, "epsilon de avance > 0");
  expectNear(vs::clipSourceEnd(2.0, 4.0, 2.0), 10.0, 1e-9, "source end con 2x");
  expectNear(vs::timelineFromSource(1.0, 2.0, 6.0, 2.0), 3.0, 1e-9, "timeline from source con 2x");

  expect(vs::shouldContinueSequencePastClip(true, 4.7, 10.0),
         "clip acaba antes del span → seguir hueco");
  expect(!vs::shouldContinueSequencePastClip(true, 9.999, 10.0),
         "clip acaba en el span → no seguir");
  expect(!vs::shouldContinueSequencePastClip(false, 4.7, 10.0), "sin sequencePlaying → no seguir");

  expect(vs::timelineDurationsReady(0), "sin pendientes se puede exportar");
  expect(!vs::timelineDurationsReady(1), "duración placeholder bloquea export");

  {
    const vs::SequencePreviewPlan empty =
        vs::planSequencePreview(false, false, false, false, false);
    expect(empty.kind == vs::SequencePreviewKind::Empty, "sin clips → Empty");
    expect(empty.useTimelineClock, "vacío usa reloj de timeline");
    expect(!empty.showPlayer, "vacío sin fondo-vídeo oculta mpv");
    expect(!empty.mutePrimary, "vacío color no silencia un primario");
  }
  {
    const vs::SequencePreviewPlan emptyBg =
        vs::planSequencePreview(false, false, false, false, true);
    expect(emptyBg.kind == vs::SequencePreviewKind::Empty, "vacío + fondo vídeo sigue Empty");
    expect(emptyBg.showPlayer, "fondo vídeo se ve en vacío");
    expect(emptyBg.mutePrimary, "fondo vídeo va muteado");
    expect(emptyBg.useTimelineClock, "vacío + fondo vídeo usa reloj de timeline");
  }
  {
    const vs::SequencePreviewPlan gap = vs::planSequencePreview(true, false, false, false, false);
    expect(gap.kind == vs::SequencePreviewKind::GapSilent,
           "clips pero hueco sin audio → GapSilent");
    expect(gap.useTimelineClock, "hueco silencioso usa reloj de timeline");
    expect(!gap.showPlayer, "hueco color oculta mpv");
  }
  {
    const vs::SequencePreviewPlan gapBg = vs::planSequencePreview(true, false, false, false, true);
    expect(gapBg.kind == vs::SequencePreviewKind::GapSilent, "hueco + fondo vídeo");
    expect(gapBg.showPlayer && gapBg.mutePrimary, "fondo vídeo muteado en hueco");
  }
  {
    const vs::SequencePreviewPlan still = vs::planSequencePreview(true, true, true, false, false);
    expect(still.kind == vs::SequencePreviewKind::Still, "clip still en secuencia");
    expect(still.useTimelineClock, "still usa reloj de timeline (mpv sin duración)");
    expect(still.showPlayer, "still enseña el player");
    expect(!still.mutePrimary, "still no es fondo-vídeo");
  }
  {
    const vs::SequencePreviewPlan video = vs::planSequencePreview(true, false, true, true, false);
    expect(video.kind == vs::SequencePreviewKind::SequenceVideo, "clip de vídeo gana a extras");
    expect(!video.useTimelineClock, "vídeo usa reloj de mpv");
    expect(video.showPlayer, "vídeo enseña el player");
  }
  {
    const vs::SequencePreviewPlan audio = vs::planSequencePreview(true, false, false, true, false);
    expect(audio.kind == vs::SequencePreviewKind::AudioPrimary, "solo audio en hueco");
    expect(!audio.useTimelineClock, "audio primario usa reloj de mpv");
    expect(!audio.showPlayer, "audio primario deja ver la capa hueco");
    expect(!audio.mutePrimary, "el mp3 no va muteado");
    expect(vs::sequenceKeepsRendererMapped(audio),
           "audio primario mantiene libmpv mapeado (vo=libmpv no avanza si se oculta)");
    expect(vs::sequencePrimaryMixPercent(audio.kind, 20, 80) == 80,
           "cama +A usa mix.music, no el de voz");
  }
  {
    const vs::SequencePreviewPlan audioBg = vs::planSequencePreview(true, false, false, true, true);
    expect(audioBg.kind == vs::SequencePreviewKind::AudioPrimary,
           "audio gana al fondo vídeo: hay que oír el bed");
    expect(!audioBg.showPlayer, "capa hueco encima del audio");
    expect(vs::sequenceKeepsRendererMapped(audioBg), "fondo no justifica ocultar el renderer");
  }
  {
    const vs::SequencePreviewPlan video = vs::planSequencePreview(true, false, true, false, false);
    expect(vs::sequenceKeepsRendererMapped(video), "vídeo también mapea el player");
    expect(vs::sequencePrimaryMixPercent(video.kind, 20, 80) == 20, "vídeo usa mix.voice");
  }
  {
    const vs::SequencePreviewPlan gap = vs::planSequencePreview(true, false, false, false, false);
    expect(!vs::sequenceKeepsRendererMapped(gap), "hueco silencioso puede ocultar mpv");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok sequence_playback_test\n");
  return 0;
}
