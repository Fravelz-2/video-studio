#include "ui/PreviewEffects.h"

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
  expectNear(vs::kXfadeSecs, 0.5, 1e-12, "xfade secs");

  expect(vs::outgoingTransitionId({QStringLiteral("anim-in"), QStringLiteral("fade")}) ==
             QLatin1String("fade"),
         "prefers fade id");
  expect(vs::outgoingTransitionId({QStringLiteral("wipe")}) == QLatin1String("wipe"), "wipe");
  expect(vs::outgoingTransitionId({QStringLiteral("anim-out")}).isEmpty(), "no transition");

  expectNear(vs::transitionOutAlpha(1.0), 1.0, 1e-12, "before window");
  expectNear(vs::transitionOutAlpha(0.25), 0.5, 1e-12, "mid fade");
  expectNear(vs::transitionOutAlpha(0.0), 0.0, 1e-12, "at end");

  expectNear(vs::titleAnimAlpha(0.0, 10.0, true, false), 0.0, 1e-12, "anim in start");
  expectNear(vs::titleAnimAlpha(0.25, 10.0, true, false), 0.5, 1e-12, "anim in mid");
  expectNear(vs::titleAnimAlpha(1.0, 10.0, true, false), 1.0, 1e-12, "anim in done");
  expectNear(vs::titleAnimAlpha(9.75, 10.0, false, true), 0.5, 1e-12, "anim out mid");
  expectNear(vs::titleAnimAlpha(5.0, 10.0, true, true), 1.0, 1e-12, "both mid");

  expectNear(vs::transitionFadeSourceStart(2.0, 4.0, 1.0), 5.5, 1e-12, "fade src start 1x");
  expectNear(vs::transitionFadeSourceStart(1.0, 2.0, 2.0), 4.0, 1e-12, "fade src start 2x");

  {
    ClipMask m;
    m.enabled = true;
    m.kind = QStringLiteral("ellipse");
    const QString vf = vs::clipMaskVf(m);
    expect(vf.contains(QLatin1String("geq=lum=")), "mask geq");
    expect(vf.contains(QLatin1String("hypot")), "ellipse hypot");
  }
  {
    ClipMask off;
    expect(vs::clipMaskVf(off).isEmpty(), "mask off empty");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok preview_effects_test\n");
  return 0;
}
