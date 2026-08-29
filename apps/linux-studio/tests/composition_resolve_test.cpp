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

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok composition_resolve_test\n");
  return 0;
}
