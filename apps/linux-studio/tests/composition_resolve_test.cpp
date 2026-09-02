#include "ui/CompositionResolve.h"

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
  TimelineTrack v0;
  v0.id = 0;
  v0.type = QStringLiteral("video");
  TimelineTrack v1;
  v1.id = 1;
  v1.type = QStringLiteral("video");
  const QVector<TimelineTrack> tracks{v0, v1};

  TimelineClip a;
  a.id = QStringLiteral("a");
  a.path = QStringLiteral("/tmp/a.mp4");
  a.track = 0;
  a.start = 0;
  a.duration = 4;
  a.sourceIn = 1;
  a.transition.id = QStringLiteral("wipeleft");
  a.transition.duration = 0.5;

  TimelineClip b;
  b.id = QStringLiteral("b");
  b.path = QStringLiteral("/tmp/b.mp4");
  b.track = 0;
  b.start = 4;
  b.duration = 4;
  b.sourceIn = 0;

  TimelineClip pip;
  pip.id = QStringLiteral("pip");
  pip.path = QStringLiteral("/tmp/pip.mp4");
  pip.track = 1;
  pip.start = 1;
  pip.duration = 2;
  pip.transform.x = 0.1;
  pip.transform.y = 0.1;
  pip.transform.w = 0.3;
  pip.transform.h = 0.3;

  {
    const vs::ResolvedFrame f = vs::resolveAt(1.0, {a, b, pip}, tracks, {});
    expect(f.video.size() == 2, "base + pip at t=1");
    expect(f.video[0].clipId == QLatin1String("a"), "base is a");
    expect(f.video[1].clipId == QLatin1String("pip"), "pip on top");
    expectNear(f.video[1].transform.x, 0.1, 1e-12, "pip x");
    expect(f.transitionId.isEmpty(), "no transition mid clip");
    expect(vs::sequenceLiveBaseFromPlayer(f), "live base when no xfade");
    expect(vs::compositorPaintStartIndex(true, f) == 1, "skip base layer when live");
    TimelineClip aScaled = a;
    aScaled.transform.scale = 0.5;
    const vs::ResolvedFrame scaled = vs::resolveAt(1.0, {aScaled, pip}, tracks, {});
    expect(vs::sequenceLiveBaseFromPlayer(scaled), "scaled base still live mpv");
    expect(vs::compositorPaintStartIndex(true, scaled) == 1, "scaled base skips filmstrip tile");
    expect(vs::compositorPaintStartIndex(false, f) == 0, "paint base when not live");
  }
  {
    const vs::ResolvedFrame f = vs::resolveAt(3.75, {a, b}, tracks, {});
    expect(f.transitionId == QLatin1String("wipeleft"), "in outgoing window");
    expect(f.video.size() == 2, "outgoing + incoming");
    expectNear(f.transitionMix, 0.5, 0.05, "mix mid window");
    expect(!vs::sequenceLiveBaseFromPlayer(f), "xfade is not live-base");
    expect(vs::compositorPaintStartIndex(true, f) == 0, "xfade paints both tiles");
  }
  {
    CanvasElement el;
    el.kind = QStringLiteral("image");
    el.path = QStringLiteral("/tmp/sticker.png");
    const vs::ResolvedFrame f = vs::resolveAt(0.0, {a}, tracks, {el});
    expect(f.canvas.size() == 1, "canvas passthrough");
    expect(vs::sequenceLiveBaseFromPlayer(f), "single clip is live-base");
    expect(vs::compositorPaintStartIndex(true, f) == 1, "single clip skips tile");
  }

  // V2 (id más alto) cubre el programa: el preview debe reproducir V2, no V1.
  TimelineClip v2;
  v2.id = QStringLiteral("v2");
  v2.path = QStringLiteral("/tmp/v2.mp4");
  v2.track = 1;
  v2.start = 1;
  v2.duration = 2;

  {
    const vs::ResolvedFrame f = vs::resolveAt(1.5, {a, v2}, tracks, {});
    expect(f.video.size() == 2, "V1 + V2 apilados");
    expect(f.video[0].clipId == QLatin1String("a"), "V1 sigue abajo");
    expect(f.video[1].clipId == QLatin1String("v2"), "V2 arriba");
    expect(vs::previewProgramClipId(1.5, {a, v2}, tracks) == QLatin1String("v2"),
           "programa de preview es V2 a pantalla completa");
    expect(vs::previewLiveLayerIndex(f) == 1, "mpv reproduce la capa de V2");
    expect(vs::compositorPaintStartIndex(true, f) == 2, "no pintar tesela de V2 encima de mpv");
    expect(!vs::previewHasVideoGap(1.5, {a, v2}, tracks), "no es hueco si V2 cubre");
  }

  {
    // Proyecto real: V2 es track id 3 (no 1). Hueco en V1 a t=16.7.
    TimelineTrack vExtra;
    vExtra.id = 3;
    vExtra.type = QStringLiteral("video");
    const QVector<TimelineTrack> realTracks{vExtra, v0};
    TimelineClip extra;
    extra.id = QStringLiteral("v2-real");
    extra.path = QStringLiteral("/tmp/proxy.mp4");
    extra.track = 3;
    extra.start = 16.7;
    extra.duration = 3.1;
    TimelineClip v1early = a;
    v1early.duration = 11.4;
    expect(vs::previewProgramClipId(16.8, {v1early, extra}, realTracks) == QLatin1String("v2-real"),
           "track 3 en hueco de V1 es el programa");
    expect(!vs::previewHasVideoGap(16.8, {v1early, extra}, realTracks),
           "no tratar Vídeo 2 como hueco");
  }

  {
    const vs::ResolvedFrame f = vs::resolveAt(1.5, {v2}, tracks, {});
    expect(f.video.size() == 1, "solo V2 en el hueco de V1");
    expect(f.video[0].clipId == QLatin1String("v2"), "la única capa es V2");
    expect(vs::previewProgramClipId(1.5, {v2}, tracks) == QLatin1String("v2"),
           "V2 es el programa aunque la pista 0 esté vacía");
    expect(vs::previewLiveLayerIndex(f) == 0, "mpv carga V2");
    expect(vs::compositorPaintStartIndex(true, f) == 1, "no saltarse la única capa sin mpv de V2");
    expect(!vs::previewHasVideoGap(1.5, {v2}, tracks), "V2-only no es hueco");
    expect(vs::previewHasVideoGap(0.0, {v2}, tracks), "antes de V2 sí es hueco");
  }

  {
    expect(vs::previewProgramClipId(1.0, {a, pip}, tracks) == QLatin1String("a"),
           "PiP no sustituye el programa a pantalla completa");
    const vs::ResolvedFrame f = vs::resolveAt(1.0, {a, pip}, tracks, {});
    expect(vs::previewLiveLayerIndex(f) == 0, "mpv sigue en V1 con PiP encima");
    expect(vs::compositorPaintStartIndex(true, f) == 1, "el compositor pinta el PiP");
  }

  {
    TimelineClip lateLow;
    lateLow.id = QStringLiteral("late");
    lateLow.path = QStringLiteral("/tmp/late.mp4");
    lateLow.track = 1;
    lateLow.start = 1.2;
    lateLow.duration = 1;
    TimelineClip earlyHigh;
    earlyHigh.id = QStringLiteral("early");
    earlyHigh.path = QStringLiteral("/tmp/early.mp4");
    earlyHigh.track = 1;
    earlyHigh.start = 0.5;
    earlyHigh.duration = 2;
    TimelineTrack vTop;
    vTop.id = 2;
    vTop.type = QStringLiteral("video");
    earlyHigh.track = 2;
    const QVector<TimelineTrack> three{v0, v1, vTop};
    const vs::ResolvedFrame f = vs::resolveAt(1.3, {a, lateLow, earlyHigh}, three, {});
    expect(f.video.size() == 3, "base + dos extras");
    expect(f.video[1].clipId == QLatin1String("late"), "extra de id menor debajo");
    expect(f.video[2].clipId == QLatin1String("early"),
           "id más alto encima, no el que empieza antes");
    expect(vs::previewProgramClipId(1.3, {a, lateLow, earlyHigh}, three) == QLatin1String("early"),
           "el cubrimiento más alto gana");
  }

  {
    expect(vs::timelineHasVideoClip({a}, tracks), "hay clips de vídeo en el corte");
    TimelineTrack audio;
    audio.id = 4;
    audio.type = QStringLiteral("audio");
    TimelineClip bed;
    bed.id = QStringLiteral("bed");
    bed.path = QStringLiteral("/tmp/bed.mp4");
    bed.track = 4;
    bed.start = 0;
    bed.duration = 14;
    expect(!vs::timelineHasVideoClip({bed}, {audio}), "cama sola no es un corte de vídeo");
  }

  {
    // Recortes consecutivos dejan ~0,1 s entre el 2º y el 3º: el cabezal a 0:07
    // no debe caer a hueco (la cama se comía el programa y se trababa).
    TimelineClip cut2;
    cut2.id = QStringLiteral("cut2");
    cut2.path = QStringLiteral("/tmp/v.mp4");
    cut2.track = 0;
    cut2.start = 3.4;
    cut2.duration = 3.9; // acaba ~7.3
    TimelineClip cut3;
    cut3.id = QStringLiteral("cut3");
    cut3.path = QStringLiteral("/tmp/v.mp4");
    cut3.track = 0;
    cut3.start = 7.4;
    cut3.duration = 4.07;
    cut3.sourceIn = 1212.5;
    expect(vs::sequenceProgramHoldSeconds() >= 0.1, "hold cubre un hueco de un recorte");
    expect(vs::previewProgramClipId(7.25, {cut2, cut3}, tracks) == QLatin1String("cut2"),
           "aún dentro del 2º recorte el programa es cut2");
    expect(vs::previewProgramClipId(7.301, {cut2, cut3}, tracks) == QLatin1String("cut3"),
           "al salir del 2º recorte el programa es el siguiente, no el que acaba de terminar");
    expect(vs::previewProgramClipId(7.35, {cut2, cut3}, tracks) == QLatin1String("cut3"),
           "hueco de 0,1 s entre recortes sigue el clip siguiente");
    expect(!vs::previewHasVideoGap(7.35, {cut2, cut3}, tracks),
           "0:07 entre dos recortes no es hueco de programa");
    expect(vs::previewProgramClipId(16.0, {cut2, cut3}, tracks).isEmpty(),
           "un hueco real (varios segundos) sí deja el programa vacío");
    expect(vs::previewHasVideoGap(16.0, {cut2, cut3}, tracks), "t=16 sí es hueco");
    expect(vs::previewProgramClipId(7.31, {cut2}, tracks).isEmpty(),
           "tras el último recorte no se agarra el anterior (eso congelaba el play en el corte)");
    expectNear(vs::nextProgramClipStart(7.3, {cut2, cut3}, tracks), 7.4, 1e-12,
               "siguiente programa tras cut2 es cut3");
    expect(vs::nextProgramClipStart(12.0, {cut2, cut3}, tracks) < 0.0,
           "no hay programa más adelante");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok composition_resolve_test\n");
  return 0;
}
