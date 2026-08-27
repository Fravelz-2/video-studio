#include "ui/EffectCatalog.h"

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
  expect(vs::isTransitionId(QStringLiteral("fade")), "fade is transition");
  expect(vs::isTransitionId(QStringLiteral("slide")), "legacy slide is transition");
  expect(vs::isTransitionId(QStringLiteral("circleopen")), "circleopen is transition");
  expect(!vs::isTransitionId(QStringLiteral("blur")), "blur is not transition");
  expect(!vs::isTransitionId(QStringLiteral("anim-in")), "anim-in is not transition");

  expect(vs::xfadeName(QStringLiteral("slide")) == QLatin1String("slideleft"),
         "legacy slide maps to slideleft");
  expect(vs::xfadeName(QStringLiteral("wipe")) == QLatin1String("wipeleft"),
         "legacy wipe maps to wipeleft");
  expect(vs::xfadeName(QStringLiteral("fade")) == QLatin1String("fade"), "fade xfade");
  expect(vs::xfadeName(QStringLiteral("zoomin")) == QLatin1String("zoomin"), "zoomin xfade");
  expect(vs::xfadeName(QStringLiteral("nope")).isEmpty(), "unknown xfade empty");

  expect(vs::transitionBadge(QStringLiteral("fade")) == QLatin1String("F"), "fade badge");
  expect(vs::transitionBadge(QStringLiteral("wipeleft")) == QLatin1String("W"), "wipe badge");

  expectNear(vs::clampTransitionDuration(0.01), 0.15, 1e-12, "dur min");
  expectNear(vs::clampTransitionDuration(9.0), 2.0, 1e-12, "dur max");
  expectNear(vs::clampTransitionDuration(0.5), 0.5, 1e-12, "dur mid");

  {
    ClipFilter blur;
    blur.id = QStringLiteral("blur");
    blur.enabled = true;
    blur.amount = 0.5;
    const QString vf = vs::filterVf(blur);
    expect(vf.contains(QLatin1String("boxblur")), "blur vf");
  }
  {
    ClipFilter off;
    off.id = QStringLiteral("blur");
    off.enabled = false;
    expect(vs::filterVf(off).isEmpty(), "disabled filter empty");
  }
  {
    ClipFilter bw;
    bw.id = QStringLiteral("bw");
    expect(vs::filterVf(bw).contains(QLatin1String("hue=s=0")), "bw vf");
  }
  {
    QVector<ClipFilter> stack;
    ClipFilter a;
    a.id = QStringLiteral("vignette");
    ClipFilter b;
    b.id = QStringLiteral("grain");
    stack << a << b;
    const QString vf = vs::filtersVf(stack);
    expect(vf.contains(QLatin1String("vignette")), "stack vignette");
    expect(vf.contains(QLatin1String("noise")), "stack grain");
    expect(vf.contains(QLatin1Char(',')), "stack joined");
  }
  {
    ClipFilter lut;
    lut.id = QStringLiteral("lut3d");
    lut.path = QStringLiteral("/tmp/look.cube");
    expect(vs::filterVf(lut).contains(QLatin1String("lut3d=")), "lut3d vf");
    lut.path = QStringLiteral("/tmp/x.cube:evil");
    expect(vs::filterVf(lut).isEmpty(), "lut path injection rejected");
  }
  {
    ClipFilter key;
    key.id = QStringLiteral("chromakey");
    key.color = QStringLiteral("#00ff00");
    key.similarity = 0.3;
    key.blend = 0.1;
    const QString vf = vs::filterVf(key);
    expect(vf.contains(QLatin1String("chromakey")), "chromakey vf");
    expect(vf.contains(QLatin1String("despill")), "despill vf");
  }

  {
    TimelineClip c;
    c.effects = QStringList{QStringLiteral("fade"), QStringLiteral("Desenfoque"),
                            QStringLiteral("anim-in")};
    vs::migrateLegacyEffects(c);
    expect(c.transition.id == QLatin1String("fade"), "legacy fade -> transition");
    expectNear(c.transition.duration, 0.5, 1e-12, "legacy duration default");
    expect(c.filters.size() == 1, "legacy blur migrated");
    if (!c.filters.isEmpty())
      expect(c.filters[0].id == QLatin1String("blur"), "Desenfoque -> blur");
  }
  {
    TimelineClip c;
    c.effects = QStringList{QStringLiteral("Viñeta"), QStringLiteral("B/N")};
    vs::migrateLegacyEffects(c);
    expect(c.transition.id.isEmpty(), "no transition from filters");
    expect(c.filters.size() == 2, "two legacy filters");
  }

  expect(vs::clipTransformIdentity(ClipTransform{}), "default transform is identity");
  {
    ClipTransform t;
    t.x = 0.1;
    expect(!vs::clipTransformIdentity(t), "offset is not identity");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok effect_catalog_test\n");
  return 0;
}
