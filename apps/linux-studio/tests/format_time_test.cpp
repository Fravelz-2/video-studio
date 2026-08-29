#include "ui/FormatTime.h"

#include <cstdio>

static int g_fails = 0;

static void expectStr(const QString &got, const QString &want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got \"%s\" want \"%s\")\n", msg, qUtf8Printable(got),
               qUtf8Printable(want));
  ++g_fails;
}

int main() {
  expectStr(vs::formatTime(0.0), QStringLiteral("0:00"), "zero");
  expectStr(vs::formatTime(8.0), QStringLiteral("0:08"), "eight seconds pad");
  expectStr(vs::formatTime(59.0), QStringLiteral("0:59"), "last second of first minute");
  expectStr(vs::formatTime(60.0), QStringLiteral("1:00"), "one minute");
  expectStr(vs::formatTime(120.0), QStringLiteral("2:00"), "ruler 120s is 2:00");
  expectStr(vs::formatTime(264.0), QStringLiteral("4:24"), "ruler 264s is 4:24");
  expectStr(vs::formatTime(-3.0), QStringLiteral("0:00"), "negative clamps to zero");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok format_time_test\n");
  return 0;
}
