#include "ui/FormatBytes.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectStr(const QString &got, const QString &want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got \"%s\" want \"%s\")\n", msg, qUtf8Printable(got),
               qUtf8Printable(want));
  ++g_fails;
}

int main() {
  expectStr(vs::formatBytes(0), QStringLiteral("0 B"), "zero");
  expectStr(vs::formatBytes(512), QStringLiteral("512 B"), "bytes stay bytes");
  expectStr(vs::formatBytes(1023), QStringLiteral("1023 B"), "just under 1 KB");
  expectStr(vs::formatBytes(1024), QStringLiteral("1 KB"), "1024 B is 1 KB");
  expectStr(vs::formatBytes(595 * 1024), QStringLiteral("595 KB"), "library row in KB");
  expectStr(vs::formatBytes(qint64(34.6 * 1024 * 1024)), QStringLiteral("34.6 MB"),
            "tens of MB stay MB");
  expectStr(vs::formatBytes(1024LL * 1024 * 1024), QStringLiteral("1.0 GB"),
            "1024 MB becomes 1.0 GB");
  // 1341.9 MiB was eliding as "1341.9 ..." on the 122 px card.
  expectStr(vs::formatBytes(qint64(1341.9 * 1024.0 * 1024.0)), QStringLiteral("1.3 GB"),
            "four-digit MB becomes GB");
  expectStr(vs::formatBytes(qint64(1942.5 * 1024.0 * 1024.0)), QStringLiteral("1.9 GB"),
            "video4-sized master");
  expectStr(vs::formatBytes(8553LL * 1024 * 1024), QStringLiteral("8.4 GB"), "video6-sized master");
  expectStr(vs::formatBytes(1024LL * 1024 * 1024 * 1024), QStringLiteral("1.0 TB"),
            "1024 GB becomes 1.0 TB");
  expect(vs::formatBytes(qint64(1.5 * 1024.0 * 1024.0 * 1024.0 * 1024.0))
             .contains(QLatin1String("TB")),
         "terabytes keep a TB unit");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok format_bytes_test\n");
  return 0;
}
