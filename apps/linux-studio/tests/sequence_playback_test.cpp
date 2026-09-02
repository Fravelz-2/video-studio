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

  expect(vs::gapPlaybackNeedsTimelineClock(true, false, true),
         "play en hueco sin reloj: hay que arrancar el cabezal");
  expect(!vs::gapPlaybackNeedsTimelineClock(true, true, true),
         "reloj de hueco ya activo: no reiniciar");
  expect(!vs::gapPlaybackNeedsTimelineClock(false, false, true),
         "en pausa no arranca el reloj de hueco");
  expect(!vs::gapPlaybackNeedsTimelineClock(true, false, false),
         "clip de vídeo usa mpv, no el reloj de hueco");

  expect(!vs::sequenceFollowStopsGapClock(true),
         "en play, seguir un clip de vídeo no apaga el reloj del corte");
  expect(vs::sequenceFollowStopsGapClock(false), "en pausa, follow puede parar el reloj de hueco");

  expect(!vs::pauseAfterFileLoad(true, false), "live follow no pausa");
  expect(!vs::pauseAfterFileLoad(false, true), "secuencia en play no pausa al cargar");
  expect(vs::pauseAfterFileLoad(false, false), "scrub/carga normal sí pausa");
  expect(vs::pauseAfterFileLoad(false, true, true),
         "loadfile con seek a sourceIn pausa: si no, se ven fotogramas del inicio del archivo");

  expect(vs::sequenceAdvanceEpsilon() > 0.0, "epsilon de avance > 0");
  expect(vs::followSeekSlackSeconds() > 0.05, "slack de follow evita seeks en play");
  expect(!vs::followShouldSeek(1.00, 1.03, false), "desvío de un frame no seek en play");
  expect(vs::followShouldSeek(1.00, 1.20, false), "desvío grande sí seek en play");
  expect(vs::followShouldSeek(1.00, 1.00 + 1.0 / 30.0, true), "jog de un frame sí seek exacto");
  expect(!vs::followShouldSeek(1.00, 1.00, true), "misma posición no re-seek");
  expect(vs::pendingSeekBlocksPosition(8.0, 0.0),
         "pos 0 no mapea mientras el seek a sourceIn está en vuelo");
  expect(!vs::pendingSeekBlocksPosition(-1.0, 0.0), "sin seek pendiente, pos 0 puede mapear");
  expect(!vs::pendingSeekBlocksPosition(8.0, 8.02), "cerca del seek pendiente sí mapea");
  expect(vs::pendingSeekBlocksPosition(1212.5, 0.0),
         "seek a sourceIn 1212 bloquea el pos 0 de loadfile");
  expect(vs::pendingSeekUnreachable(1212.5, 14.2),
         "seek de un recorte de vídeo no puede aterrizar en la cama de 14 s");
  expect(!vs::pendingSeekUnreachable(1212.5, 1534.0),
         "el proxy de vídeo sí puede alcanzar sourceIn 1212");
  expect(!vs::pendingSeekUnreachable(8.0, 0.0), "duración aún desconocida no descarta el seek");
  expect(!vs::pendingSeekUnreachable(-1.0, 14.2), "sin seek pendiente no hay inalcanzable");
  expect(vs::dropPendingSeek(1212.5, 14.2, false), "cama corta descarta seek de vídeo");
  expect(vs::dropPendingSeek(1212.5, 14.2, true),
         "cama corta también descarta con reloj de timeline");
  expect(!vs::dropPendingSeek(1212.5, 1534.0, true),
         "reloj de timeline NO descarta el seek a sourceIn (si no, se ven fotogramas del inicio)");
  expect(!vs::dropPendingSeek(1212.5, 1534.0, false), "vídeo en vuelo conserva el seek");
  expect(!vs::pendingSeekClearedByTimelineClock(1212.5, 0.0),
         "pos 0 de loadfile no borra el seek a 1212");
  expect(vs::pendingSeekClearedByTimelineClock(1212.5, 1212.4),
         "al aterrizar cerca de sourceIn sí se limpia el pending");
  expect(!vs::pendingSeekBlocksClock(1212.5, 7.0, 14.2, false),
         "pos de la cama no bloquea el reloj: el seek es de otro fichero");
  expect(vs::pendingSeekBlocksClock(1212.5, 0.0, 1534.0, false),
         "pos 0 del loadfile de vídeo sí espera al seek");
  expect(!vs::pendingSeekBlocksClock(1212.5, 0.0, 1534.0, true),
         "en hueco el reloj de timeline no se congela por un seek de mpv");
  expect(!vs::timelineClockDropsPendingSeek(1212.5, 0.0, 14.2),
         "el tick no tira sourceIn 1212 porque la duración vieja (cama) es corta");
  expect(vs::timelineClockDropsPendingSeek(1212.5, 1212.4, 1534.0),
         "al aterrizar el reloj sí limpia el pending");
  expect(vs::pendingSeekNeedsRetarget(8.0, 1212.5),
         "otro recorte del mismo fichero pide un sourceIn distinto");
  expect(!vs::pendingSeekNeedsRetarget(1212.5, 1212.4), "mismo recorte no retargetea");
  expect(!vs::pendingSeekNeedsRetarget(-1.0, 1212.5), "sin pending no hay retarget");
  expect(vs::followShouldIssueSeek(7.0, 1212.5, -1.0, false),
         "sin pending y desvío grande: seek al recorte");
  expect(!vs::followShouldIssueSeek(0.0, 1212.5, 1212.5, false),
         "pending al mismo sourceIn: no re-seek cada tick (nunca aterriza)");
  expect(vs::followShouldIssueSeek(7.0, 1212.5, 8.0, false),
         "pending del recorte anterior: retarget a 1212");
  expect(!vs::followShouldIssueSeek(1212.45, 1212.5, -1.0, false),
         "ya en el recorte: slack evita seek");
  expect(vs::pausePrimaryUntilPendingSeekLands(1212.5, 0.0),
         "hasta aterrizar, no reproducir desde 0");
  expect(!vs::pausePrimaryUntilPendingSeekLands(1212.5, 1212.4), "ya en sourceIn: play");
  expect(!vs::pausePrimaryUntilPendingSeekLands(-1.0, 0.0), "sin pending el primario puede ir");
  expect(!vs::unpauseAfterDurationSeek(true, 1212.5, 0.0),
         "duration del fichero no des-pausa: el seek aún no aterrizó");
  expect(vs::unpauseAfterDurationSeek(true, 0.0, 0.0), "sourceIn 0: duration puede des-pausa");
  expect(!vs::unpauseAfterDurationSeek(false, 0.0, 0.0), "sin secuencia en play no des-pausa");
  expect(!vs::sequenceLiveBaseWhileSeeking(true, true),
         "seek a sourceIn: tesela del recorte, no el frame 0 de mpv");
  expect(vs::sequenceLiveBaseWhileSeeking(true, false), "seek aterrizado: mpv es la capa live");
  expect(!vs::sequenceLiveBaseWhileSeeking(false, false), "sin live-base no hay mpv de programa");
  expectNear(vs::clipSourceEnd(2.0, 4.0, 2.0), 10.0, 1e-9, "source end con 2x");
  expectNear(vs::timelineFromSource(1.0, 2.0, 6.0, 2.0), 3.0, 1e-9, "timeline from source con 2x");

  expect(vs::shouldContinueSequencePastClip(true, 4.7, 10.0),
         "clip acaba antes del span → seguir hueco");
  expect(!vs::shouldContinueSequencePastClip(true, 9.999, 10.0),
         "clip acaba en el span → no seguir");
  expect(!vs::shouldContinueSequencePastClip(false, 4.7, 10.0), "sin sequencePlaying → no seguir");

  expectNear(vs::playheadAfterProgramClip(7.3, 7.4, 0.15), 7.4, 1e-12,
             "hueco de 0,1 s entre recortes: el play salta al siguiente");
  expectNear(vs::playheadAfterProgramClip(7.3, 7.3, 0.15), 7.3 + vs::sequenceAdvanceEpsilon(),
             1e-12, "recortes a tope: entra al siguiente, no se queda en el out");
  expectNear(vs::playheadAfterProgramClip(7.3, 9.5, 0.15), 7.3 + vs::sequenceAdvanceEpsilon(),
             1e-12, "hueco real: no salta al clip lejano");
  expectNear(vs::playheadAfterProgramClip(7.3, -1.0, 0.15), 7.3 + vs::sequenceAdvanceEpsilon(),
             1e-12, "sin siguiente clip: avanza al hueco");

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
    expect(video.useTimelineClock,
           "el corte usa reloj de timeline: si mandara mpv, el cabezal se bloqueaba");
    expect(video.showPlayer, "vídeo enseña el player");
  }
  {
    const vs::SequencePreviewPlan audio =
        vs::planSequencePreview(true, false, false, true, false, false);
    expect(audio.kind == vs::SequencePreviewKind::AudioPrimary, "secuencia solo audio en hueco");
    expect(!audio.useTimelineClock, "audio primario usa reloj de mpv");
    expect(!audio.showPlayer, "audio primario deja ver la capa hueco");
    expect(!audio.mutePrimary, "el mp3 no va muteado");
    expect(vs::sequenceKeepsRendererMapped(audio),
           "audio primario mantiene libmpv mapeado (vo=libmpv no avanza si se oculta)");
    expect(vs::sequencePrimaryMixPercent(audio.kind, 20, 80) == 80,
           "cama +A usa mix.music, no el de voz");
  }
  {
    const vs::SequencePreviewPlan cut =
        vs::planSequencePreview(true, false, false, true, false, true);
    expect(cut.kind == vs::SequencePreviewKind::GapSilent,
           "corte con vídeo: la cama no sustituye el programa");
    expect(cut.useTimelineClock,
           "hueco de un corte usa reloj de timeline (el cabezal no se traba)");
    expect(!cut.showPlayer, "hueco de corte oculta mpv");
    expect(!vs::sequenceKeepsRendererMapped(cut), "el hueco no carga la cama como primario");
  }
  {
    const vs::SequencePreviewPlan audioBg = vs::planSequencePreview(true, false, false, true, true);
    expect(audioBg.kind == vs::SequencePreviewKind::AudioPrimary,
           "audio gana al fondo vídeo: hay que oír el bed");
    expect(!audioBg.showPlayer, "capa hueco encima del audio");
    expect(vs::sequenceKeepsRendererMapped(audioBg), "fondo no justifica ocultar el renderer");
  }
  {
    const vs::SequencePreviewPlan cutBg =
        vs::planSequencePreview(true, false, false, true, true, true);
    expect(cutBg.kind == vs::SequencePreviewKind::GapSilent,
           "corte con vídeo + fondo: hueco, no cama como programa");
    expect(cutBg.useTimelineClock, "el cabezal sigue el timeline en ese hueco");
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
