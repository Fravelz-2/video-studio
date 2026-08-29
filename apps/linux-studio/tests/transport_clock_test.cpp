#include "ui/TransportClock.h"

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
  using vs::PreviewClockMode;

  expectStr(vs::formatPrimaryClock(PreviewClockMode::Sequence, 8.0, 120.0),
            QStringLiteral("0:08 / 2:00"), "sequence uses timeline time only");
  expectStr(vs::formatPrimaryClock(PreviewClockMode::Media, 8.0, 120.0),
            QStringLiteral("0:08 / 2:00"), "media uses the same mm:ss pair");
  expectStr(vs::formatPrimaryClock(PreviewClockMode::Sequence, 0.0, 10.0),
            QStringLiteral("0:00 / 0:10"), "empty sequence span");

  expectStr(vs::formatPreviewCaption(PreviewClockMode::Sequence, QStringLiteral("clip.mp4"), false),
            QStringLiteral("clip.mp4"), "sequence caption is the clip name");
  expectStr(vs::formatPreviewCaption(PreviewClockMode::Media, QStringLiteral("clip.mp4"), false),
            QStringLiteral("clip.mp4"), "media caption has no export warning");
  expectStr(vs::formatPreviewCaption(PreviewClockMode::Sequence, QString(), true), QString(),
            "empty sequence has no caption");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok transport_clock_test\n");
  return 0;
}
