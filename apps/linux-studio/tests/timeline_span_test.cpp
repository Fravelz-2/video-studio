#include "ui/TimelineSpan.h"

#include <cstdio>
#include <cmath>

static int g_fails = 0;

static void expectNear(double got, double want, const char *msg) {
  if (std::fabs(got - want) < 1e-9)
    return;
  std::fprintf(stderr, "FAIL %s (got %.3f want %.3f)\n", msg, got, want);
  ++g_fails;
}

int main() {
  expectNear(computeTimelineSpan({}), 10.0, "empty → 10s");
  expectNear(computeTimelineSpan({0.0}), 10.0, "only t=0 → 10s");
  expectNear(computeTimelineSpan({5.0}), 5.0, "clip 5s ends at content (no min floor)");
  expectNear(computeTimelineSpan({8.0}), 8.0, "clip 8s ends at content (no pad)");
  expectNear(computeTimelineSpan({15.0}), 15.0, "clip 15s has no trailing pad");
  expectNear(computeTimelineSpan({29.0}), 29.0, "marker 29s has no trailing pad");
  expectNear(computeTimelineSpan({45.0, 20.0, 12.0}), 45.0, "furthest clip wins");
  expectNear(computeTimelineSpan({10.0, 29.0}), 29.0, "clip 10s and marker 29s");
  expectNear(computeTimelineSpan({-3.0, 4.0}), 4.0, "negative ends ignored");
  expectNear(computeTimelineSpan({}, 3.0), 3.0, "custom min 3s empty");
  expectNear(computeTimelineSpan({5.0}, 3.0), 5.0, "custom min does not extend a 5s clip");
  expectNear(computeTimelineSpan({15.0}, 3.0), 15.0, "custom min below content span");
  expectNear(computeTimelineSpan({2.0}, 10.0), 2.0, "short clip is not padded to empty-canvas min");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_span_test\n");
  return 0;
}
