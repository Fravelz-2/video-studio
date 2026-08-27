#include "ui/TimelineMediaKeys.h"
#include "ui/TimelineMediaCache.h"

#include <QApplication>
#include <QDir>
#include <QFile>
#include <QImage>
#include <QPainter>
#include <QProcess>
#include <QStandardPaths>
#include <QTemporaryDir>
#include <QThread>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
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

static void testKeys() {
  expect(vs::timeline::timeMs(1.0) == vs::timeline::timeMs(1.0000001),
         "1.0 and 1.0000001 collapse to the same ms");
  expect(vs::timeline::filmBaseKey(QStringLiteral("/a.mp4"), 0.0, 1.0) ==
             vs::timeline::filmBaseKey(QStringLiteral("/a.mp4"), 0.0, 1.0000001),
         "filmBaseKey ignores sub-ms duration noise");
  expectInt(vs::timeline::filmstripTileCount(0.4), 1, "short clip still gets one tile");
  expectInt(vs::timeline::filmstripTileCount(2.0), 4, "one tile per 0.5s");
  expectInt(vs::timeline::filmstripTileCount(30.0), 24, "tile count caps at 24");
}

static void testSlice(const QTemporaryDir &tmp) {
  QImage sprite(240, vs::timeline::kFilmstripTileH, QImage::Format_RGB32);
  sprite.fill(Qt::black);
  QPainter p(&sprite);
  p.fillRect(0, 0, 80, sprite.height(), Qt::red);
  p.fillRect(80, 0, 80, sprite.height(), Qt::green);
  p.fillRect(160, 0, 80, sprite.height(), Qt::blue);
  p.end();
  const QString path = tmp.filePath(QStringLiteral("strip.jpg"));
  expect(sprite.save(path, "JPEG", 95), "write synthetic sprite");
  const QVector<QImage> tiles = vs::timeline::sliceFilmstripSprite(path, 3);
  expectInt(tiles.size(), 3, "240px sprite slices into 3 tiles");
  if (tiles.size() == 3) {
    expectInt(tiles[0].width(), vs::timeline::kFilmstripTileW, "tile 0 width");
    expect(tiles[0].pixelColor(40, 20).red() > 80, "first tile is red");
    expect(tiles[1].pixelColor(40, 20).green() > 80, "second tile is green");
    expect(tiles[2].pixelColor(40, 20).blue() > 80, "third tile is blue");
  }
}

static void testDecodePath(const QTemporaryDir &tmp) {
  const QString proxy = tmp.filePath(QStringLiteral("proxy.mp4"));
  const QString master = tmp.filePath(QStringLiteral("master.ts"));
  const QString missing = tmp.filePath(QStringLiteral("nope.mp4"));
  QFile pf(proxy);
  expect(pf.open(QIODevice::WriteOnly) && pf.write("p") > 0, "create proxy file");
  pf.close();
  QFile mf(master);
  expect(mf.open(QIODevice::WriteOnly) && mf.write("m") > 0, "create master file");
  mf.close();

  expect(vs::timeline::clipDecodePath(proxy, master) == proxy, "existing proxy wins over master");
  expect(vs::timeline::clipDecodePath(missing, master) == master,
         "falls back to master if proxy gone");
  expect(vs::timeline::clipDecodePath(missing, QString()) == missing,
         "returns preview path when nothing exists");

  expect(vs::timeline::clipWaveformPath(proxy, master) == master,
         "waveform prefers master when preview is not a studio proxy");
  expect(vs::timeline::clipWaveformPath(proxy, QString()) == proxy,
         "waveform uses preview path when there is no master");
  expect(vs::timeline::clipWaveformPath(missing, master) == master,
         "waveform uses master if preview path is gone");

  QDir().mkpath(tmp.filePath(QStringLiteral("proxies")));
  const QString studioProxy = tmp.filePath(QStringLiteral("proxies/a1.mp4"));
  QFile sp(studioProxy);
  expect(sp.open(QIODevice::WriteOnly) && sp.write("s") > 0, "create studio proxy file");
  sp.close();
  expect(vs::timeline::isStudioProxyPath(studioProxy), "detects /proxies/ in path");
  expect(vs::timeline::clipWaveformPath(studioProxy, master) == studioProxy,
         "waveform prefers studio proxy over master");

  expectInt(static_cast<int>(vs::timeline::waveformTimeoutMs(1000, 40000)), 40000,
            "small file keeps probed timeout");
  expectInt(
      static_cast<int>(vs::timeline::waveformTimeoutMs(vs::timeline::kLargeWaveBytes, 120000)),
      static_cast<int>(vs::timeline::kLargeWaveTimeoutMs), "large file caps waveform timeout");
  expectInt(static_cast<int>(vs::timeline::waveformTimeoutMs(vs::timeline::kLargeWaveBytes, 0)),
            static_cast<int>(vs::timeline::kLargeWaveTimeoutMs),
            "large file without probe still caps");
}

static bool haveBin(const QString &name) { return !QStandardPaths::findExecutable(name).isEmpty(); }

static void testFfmpegJob(QApplication &app) {
  if (!haveBin(QStringLiteral("ffmpeg"))) {
    std::fprintf(stdout, "skip ffmpeg filmstrip/waveform job (no ffmpeg)\n");
    return;
  }
  QStandardPaths::setTestModeEnabled(true);
  QTemporaryDir media;
  expect(media.isValid(), "temp media dir");
  const QString mp4 = media.filePath(QStringLiteral("clip.mp4"));
  QProcess gen;
  gen.start(QStringLiteral("ffmpeg"),
            {QStringLiteral("-hide_banner"), QStringLiteral("-loglevel"), QStringLiteral("error"),
             QStringLiteral("-f"), QStringLiteral("lavfi"), QStringLiteral("-i"),
             QStringLiteral("color=c=red:s=160x90:d=1"), QStringLiteral("-f"),
             QStringLiteral("lavfi"), QStringLiteral("-i"),
             QStringLiteral("sine=frequency=440:duration=1"), QStringLiteral("-shortest"),
             QStringLiteral("-y"), mp4});
  if (!gen.waitForFinished(15000) || gen.exitCode() != 0) {
    std::fprintf(stdout, "skip ffmpeg job (could not write lavfi mp4)\n");
    return;
  }

  TimelineMediaCache cache;
  cache.requestFilmstrip(mp4, 0.0, 1.0);
  cache.requestWaveform(mp4);
  for (int i = 0;
       i < 400 && (cache.filmstrip(mp4, 0.0, 1.0).isEmpty() || cache.waveformPeaks(mp4).size() < 4);
       ++i) {
    app.processEvents();
    QThread::msleep(25);
  }
  expect(!cache.filmstrip(mp4, 0.0, 1.0).isEmpty(), "filmstrip job fills RAM");
  expect(cache.waveformPeaks(mp4).size() >= 4, "waveform job fills RAM");
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);
  QTemporaryDir tmp;
  expect(tmp.isValid(), "temp dir");

  testKeys();
  testSlice(tmp);
  testDecodePath(tmp);
  testFfmpegJob(app);

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_media_cache_test\n");
  return 0;
}
