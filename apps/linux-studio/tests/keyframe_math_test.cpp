#include "ui/KeyframeMath.h"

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
  expectNear(vs::applyEasing(0.5, QStringLiteral("linear")), 0.5, 1e-12, "linear mid");
  expectNear(vs::applyEasing(0.5, QStringLiteral("hold")), 0.0, 1e-12, "hold stays");
  expect(vs::applyEasing(0.5, QStringLiteral("easeIn")) < 0.5, "easeIn below linear");
  expect(vs::applyEasing(0.5, QStringLiteral("easeOut")) > 0.5, "easeOut above linear");

  KeyframeTrack tr;
  tr.property = QStringLiteral("opacity");
  vs::upsertKeyframe(tr, 0.0, 0.0);
  vs::upsertKeyframe(tr, 1.0, 1.0);
  expectNear(vs::sampleTrack(tr, 0.0), 0.0, 1e-12, "kf start");
  expectNear(vs::sampleTrack(tr, 1.0), 1.0, 1e-12, "kf end");
  expectNear(vs::sampleTrack(tr, 0.5), 0.5, 1e-12, "kf mid linear");
  vs::upsertKeyframe(tr, 0.25, 0.25);
  expect(tr.keys.size() == 3, "upsert adds distinct time");
  vs::upsertKeyframe(tr, 0.0, 0.2);
  expect(tr.keys.size() == 3, "upsert same time replaces");
  expectNear(vs::sampleTrack(tr, 0.0), 0.2, 1e-12, "replaced start");

  TimelineClip c;
  c.start = 2.0;
  c.duration = 4.0;
  c.transform.opacity = 1.0;
  KeyframeTrack op;
  op.property = QStringLiteral("opacity");
  vs::upsertKeyframe(op, 0.0, 0.0);
  vs::upsertKeyframe(op, 4.0, 1.0);
  c.keyframes.push_back(op);
  expectNear(vs::resolveTransform(c, 2.0).opacity, 0.0, 1e-12, "resolve at clip start");
  expectNear(vs::resolveTransform(c, 4.0).opacity, 0.5, 1e-12, "resolve mid clip");

  KeyframeTrack trimTr;
  vs::upsertKeyframe(trimTr, 1.0, 0.25);
  vs::upsertKeyframe(trimTr, 3.0, 0.75);
  vs::upsertKeyframe(trimTr, 8.0, 1.0);
  vs::remapTrackOnTrim(trimTr, 1.0, 3.0);
  expect(trimTr.keys.size() == 2, "trim drops keys outside new span");
  expectNear(trimTr.keys[0].t, 0.0, 1e-9, "first key shifted to 0");
  expectNear(trimTr.keys[1].t, 2.0, 1e-9, "second key shifted by -1");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok keyframe_math_test\n");
  return 0;
}
