#include "ui/TimelineMath.h"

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
  expectNear(vs::clamp(5.0, 0.0, 3.0), 3.0, 1e-12, "clamp hi");
  expectNear(vs::clamp(-1.0, 0.0, 3.0), 0.0, 1e-12, "clamp lo");
  expectNear(vs::sourceSpanForTimeline(4.0, 2.0), 8.0, 1e-12, "source span 2x");
  expectNear(vs::timelineDurationForSource(8.0, 2.0), 4.0, 1e-12, "timeline dur 2x");
  expectNear(vs::clipSourceEnd(1.0, 2.0, 0.5), 2.0, 1e-12, "source end 0.5x");
  expectNear(vs::clipSourceEnd(2.0, 4.0, 2.0), 10.0, 1e-12, "source end 2x");
  expectNear(vs::timelineFromSource(1.0, 2.0, 6.0, 2.0), 3.0, 1e-12, "timeline from source 2x");
  expectNear(vs::sourceFromTimeline(1.0, 2.0, 3.0, 2.0), 6.0, 1e-12, "source from timeline 2x");
  // Ida y vuelta: es la propiedad que importa, porque el preview convierte en
  // un sentido y el timeline en el otro sobre el mismo clip.
  expectNear(vs::sourceFromTimeline(1.0, 2.0, vs::timelineFromSource(1.0, 2.0, 9.5, 1.75), 1.75),
             9.5, 1e-9, "ida y vuelta source/timeline");
  expectNear(vs::sourceFromTimeline(0.0, 0.0, 4.0, 0.0), 4.0, 1e-12, "speed 0 cae a 1x");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_math_test\n");
  return 0;
}
