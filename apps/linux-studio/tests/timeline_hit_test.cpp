#include "ui/TimelineHit.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectKind(vs::TimelineHitKind got, vs::TimelineHitKind want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got %d want %d)\n", msg, int(got), int(want));
  ++g_fails;
}

int main() {
  const vs::TimelineView view{100.0, 0.0, 80};
  const int trimPx = 6;
  const int playheadPx = 6;
  // Clip 2–4 s → x0=280, x1=480. Centro = 3 s = x 380.
  QVector<TimelineInterval> clips{{QStringLiteral("c"), 0, 2.0, 2.0}};

  const int playheadAt3 = vs::timeToX(view, 3.0);
  expect(playheadAt3 == 380, "playhead x at 3s");

  {
    const vs::TimelineHit h =
        vs::hitTestTimeline(playheadAt3, 0, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::Playhead, "click on playhead over clip body");
  }
  {
    const int left = vs::timeToX(view, 2.0);
    const vs::TimelineHit h =
        vs::hitTestTimeline(left, 0, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::TrimLeft, "left edge is trim");
    expect(h.clipIndex == 0, "trim reports clip index");
    const vs::TimelineHit inner =
        vs::hitTestTimeline(left + trimPx, 0, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(inner.kind, vs::TimelineHitKind::TrimLeft, "trim handle includes trimPx");
    const vs::TimelineHit past =
        vs::hitTestTimeline(left + trimPx + 1, 0, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(past.kind, vs::TimelineHitKind::Body, "past trim handle is body");
  }
  {
    const int playheadAway = vs::timeToX(view, 0.5);
    const int center = vs::timeToX(view, 3.0);
    const vs::TimelineHit h =
        vs::hitTestTimeline(center, 0, playheadAway, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::Body, "clip center is body when playhead is away");
  }
  {
    const int left = vs::timeToX(view, 2.0);
    const vs::TimelineHit h = vs::hitTestTimeline(left, 0, left, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::TrimLeft, "trim wins when playhead sits on the edge");
  }
  {
    const int right = vs::timeToX(view, 4.0);
    const vs::TimelineHit h =
        vs::hitTestTimeline(right, 0, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::TrimRight, "right edge is trim");
  }
  {
    const vs::TimelineHit h =
        vs::hitTestTimeline(playheadAt3, -1, playheadAt3, clips, view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::Playhead, "playhead hit without a track (ruler)");
  }
  {
    const vs::TimelineHit h = vs::hitTestTimeline(vs::timeToX(view, 1.0), 0, playheadAt3, clips,
                                                  view, trimPx, playheadPx);
    expectKind(h.kind, vs::TimelineHitKind::None, "empty gap on the track is not a clip hit");
  }

  {
    expect(vs::effectiveTrimHandlePx(8, 6) == 3, "clip de 8 px deja cuerpo de al menos 1 px");
    expect(vs::effectiveTrimHandlePx(1, 6) == 0, "clip de 1 px es todo cuerpo");
    expect(vs::effectiveTrimHandlePx(40, 6) == 6, "clip ancho conserva el asa de 6 px");
  }

  {
    // Recortes de ~0.08 s a 100 px/s: 8 px. Con asas de 6 px no había cuerpo y
    // el arrastre recortaba el clip hacia t=0 (la «zona inicial»).
    const vs::TimelineView close{100.0, 0.0, 80};
    QVector<TimelineInterval> tiny{{QStringLiteral("cut"), 0, 0.0, 0.08}};
    const int x0 = vs::timeToX(close, 0.0);
    const int x1 = vs::timeToX(close, 0.08);
    expect(x1 - x0 == 8, "clip corto mide 8 px");
    const int center = (x0 + x1) / 2;
    const vs::TimelineHit body =
        vs::hitTestTimeline(center, 0, vs::timeToX(close, 2.0), tiny, close, trimPx, playheadPx);
    expectKind(body.kind, vs::TimelineHitKind::Body,
               "el centro de un recorte corto se puede mover");
    const vs::TimelineHit left =
        vs::hitTestTimeline(x0, 0, vs::timeToX(close, 2.0), tiny, close, trimPx, playheadPx);
    expectKind(left.kind, vs::TimelineHitKind::TrimLeft, "el borde izquierdo sigue recortando");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_hit_test\n");
  return 0;
}
