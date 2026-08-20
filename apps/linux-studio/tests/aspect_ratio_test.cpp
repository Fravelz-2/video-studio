#include "ui/AspectRatio.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

int main() {
  // Wide host → 16:9 pillarboxed and centered.
  {
    const QRect f = vs::aspect::frameRect(QSize(1600, 600), QStringLiteral("16:9"));
    expect(f.width() == 1066 && f.height() == 600, "16:9 wide size");
    expect(f.x() == (1600 - 1066) / 2 && f.y() == 0, "16:9 wide centered");
  }
  // Tall host → 16:9 letterboxed and centered.
  {
    const QRect f = vs::aspect::frameRect(QSize(800, 800), QStringLiteral("16:9"));
    expect(f.width() == 800 && f.height() == 450, "16:9 tall size");
    expect(f.x() == 0 && f.y() == (800 - 450) / 2, "16:9 tall centered");
  }
  // 9:16 in a landscape well stays centered.
  {
    const QRect f = vs::aspect::frameRect(QSize(900, 500), QStringLiteral("9:16"));
    expect(f.width() == 281 && f.height() == 500, "9:16 size");
    expect(f.x() == (900 - 281) / 2 && f.y() == 0, "9:16 centered");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok aspect_ratio_test\n");
  return 0;
}
