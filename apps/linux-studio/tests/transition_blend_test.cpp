#include "ui/TransitionBlend.h"

#include <QImage>
#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

int main() {
  QImage a(8, 8, QImage::Format_ARGB32);
  a.fill(QColor(255, 0, 0, 255));
  QImage b(8, 8, QImage::Format_ARGB32);
  b.fill(QColor(0, 0, 255, 255));

  const QImage fade = vs::blendTransition(a, b, QStringLiteral("fade"), 1.0);
  expect(fade.size() == a.size(), "fade size");
  expect(fade.pixelColor(4, 4).blue() > 200, "mix 1 is incoming blue");

  const QImage wipe0 = vs::blendTransition(a, b, QStringLiteral("wipeleft"), 0.0);
  expect(wipe0.pixelColor(4, 4).red() > 200, "wipe mix 0 is outgoing red");

  const QImage wipe1 = vs::blendTransition(a, b, QStringLiteral("wipe"), 1.0);
  expect(wipe1.pixelColor(7, 4).blue() > 200, "wipe mix 1 shows incoming on right");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok transition_blend_test\n");
  return 0;
}
