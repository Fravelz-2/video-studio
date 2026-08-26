#include "ui/TimelineRange.h"

#include <cstdio>
#include <cmath>

static int g_fails = 0;

static void expectTrue(bool v, const char *msg) {
  if (v)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectInt(int got, int want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got %d want %d)\n", msg, got, want);
  ++g_fails;
}

static void expectNear(double got, double want, const char *msg) {
  if (std::fabs(got - want) < 1e-9)
    return;
  std::fprintf(stderr, "FAIL %s (got %.4f want %.4f)\n", msg, got, want);
  ++g_fails;
}

int main() {
  constexpr int labelW = 108;
  constexpr int handle = kTimelineRangeHandleHit;
  const int xIn = labelW;
  const int xOut = labelW + 400;

  expectInt(int(timelineRangeHitAtX(xIn, xIn, xOut, handle, labelW)),
            int(TimelineRangeHit::LeftHandle), "left handle at t=0 is hittable on the label edge");
  expectInt(int(timelineRangeHitAtX(xIn - handle, xIn, xOut, handle, labelW)),
            int(TimelineRangeHit::LeftHandle), "left handle hittable a few px into the label");
  expectInt(int(timelineRangeHitAtX(xIn - handle - 1, xIn, xOut, handle, labelW)),
            int(TimelineRangeHit::None), "deeper into the label is not a handle");
  expectInt(int(timelineRangeHitAtX(xOut, xIn, xOut, handle, labelW)),
            int(TimelineRangeHit::RightHandle), "right handle");
  expectInt(int(timelineRangeHitAtX(xIn + 80, xIn, xOut, handle, labelW)),
            int(TimelineRangeHit::Body), "body between handles");
  expectInt(int(timelineRangeHitAtX(40, xIn, xOut, handle, labelW)), int(TimelineRangeHit::None),
            "clicking Rango label does not grab the box");
  expectInt(int(timelineRangeHitAtX(200, 10, 12, handle, labelW)), int(TimelineRangeHit::None),
            "degenerate box is not hittable");

  const TimelineWorkArea wa{2.0, 12.0};
  const TimelineWorkArea moved = moveWorkArea(wa, 8.0, 3.0, 100.0);
  expectNear(moved.in, 5.0, "move keeps grab offset");
  expectNear(moved.out, 15.0, "move keeps duration");

  const TimelineWorkArea clampedMove = moveWorkArea(wa, 0.0, 3.0, 20.0);
  expectNear(clampedMove.in, 0.0, "move clamps to 0");
  expectNear(clampedMove.out, 10.0, "move keeps duration at 0");

  const TimelineWorkArea pastEnd = moveWorkArea(wa, 90.0, 2.0, 20.0);
  expectNear(pastEnd.out, 20.0, "move clamps out to span");
  expectNear(pastEnd.in, 10.0, "move keeps duration at span");

  const TimelineWorkArea left = resizeWorkAreaIn(wa, 0.0, 100.0);
  expectNear(left.in, 0.0, "resize in to 0");
  expectNear(left.out, 12.0, "resize in keeps out");

  const TimelineWorkArea leftPast = resizeWorkAreaIn(wa, 40.0, 100.0);
  expectTrue(leftPast.in < leftPast.out, "resize in does not invert");
  expectNear(leftPast.out, 12.0, "resize in past out stays anchored");
  expectTrue(leftPast.in <= 12.0 - 0.05 + 1e-9, "min duration when in would pass out");

  const TimelineWorkArea right = resizeWorkAreaOut(wa, 50.0, 100.0);
  expectNear(right.in, 2.0, "resize out keeps in");
  expectNear(right.out, 50.0, "resize out follows pointer (no snap)");

  const TimelineWorkArea rightPast = resizeWorkAreaOut(wa, 0.0, 100.0);
  expectTrue(rightPast.out > rightPast.in, "resize out does not invert");
  expectNear(rightPast.in, 2.0, "resize out past in stays anchored");

  const TimelineWorkArea neg = makeWorkArea(-4.0, 8.0, 30.0);
  expectNear(neg.in, 0.0, "negative in clamps to 0");
  expectNear(neg.out, 8.0, "out unchanged when clamping in");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_range_test\n");
  return 0;
}
