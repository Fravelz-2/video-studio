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

  expect(!vs::timeline::filmstripShouldSeek(14.0, 24), "14 s clip can decode with fps+tile");
  expect(vs::timeline::filmstripShouldSeek(7200.0, 24),
         "2 h clip must seek instead of decoding the whole file");
  const QVector<double> seeks = vs::timeline::filmstripSeekTimes(10.0, 10.0, 2);
  expectInt(seeks.size(), 2, "two tiles → two seek times");
  if (seeks.size() == 2) {
    expect(qAbs(seeks[0] - 12.5) < 1e-9, "first tile midpoint");
    expect(qAbs(seeks[1] - 17.5) < 1e-9, "second tile midpoint");
  }

  const auto shortWin = vs::timeline::clipPreviewWindow(0.0, 14.0, 0.0, 1.0, 0.0, 15.0);
  expect(vs::timeline::previewWindowValid(shortWin), "14 s clip is in view");
  expect(qAbs(shortWin.sourceIn - 0.0) < 1e-9, "short clip keeps sourceIn");
  expect(qAbs(shortWin.duration - 14.0) < 1e-9, "short clip decodes the whole clip");

  const auto longWin = vs::timeline::clipPreviewWindow(0.0, 7200.0, 0.0, 1.0, 0.0, 15.0);
  expect(vs::timeline::previewWindowValid(longWin), "long clip is in view");
  expect(longWin.duration <= 20.0, "long clip only decodes the visible window");
  expect(longWin.sourceIn + longWin.duration <= 22.0,
         "visible window stays near the 0–15 s viewport");
  const auto longWinScrolled = vs::timeline::clipPreviewWindow(0.0, 7200.0, 0.0, 1.0, 60.0, 75.0);
  expect(vs::timeline::previewWindowValid(longWinScrolled), "scrolled long clip is in view");
  expect(qAbs(longWin.sourceIn - longWinScrolled.sourceIn) > 1.0,
         "filmstrip window sourceIn moves with the viewport");

  int i0 = 0;
  int i1 = 0;
  vs::timeline::waveSourcePairRange(10.0, 10.0, 100.0, 100, &i0, &i1);
  expectInt(i0, 10, "file peaks start at sourceIn");
  expectInt(i1, 20, "file peaks end at sourceIn + source span");
  vs::timeline::waveSourcePairRange(0.0, vs::sourceSpanForTimeline(10.0, 2.0), 100.0, 100, &i0,
                                    &i1);
  expectInt(i0, 0, "2x speed still starts at sourceIn");
  expectInt(i1, 20, "2x speed uses source span, not timeline duration");

  const auto hidden = vs::timeline::clipPreviewWindow(100.0, 10.0, 0.0, 1.0, 0.0, 15.0);
  expect(!vs::timeline::previewWindowValid(hidden), "off-screen clip has no window");

  expectInt(static_cast<int>(
                vs::timeline::waveformTimeoutMs(vs::timeline::kLargeWaveBytes, 120000, 15.0)),
            20000, "large file with a 15 s window gets a seek-sized timeout");

  expectInt(vs::timeline::filmstripDestWidth(80, 58, 58), 80, "80x58 tile stays 80 px wide");
  expectInt(vs::timeline::filmstripDestWidth(0, 58, 58), 58, "invalid source falls back to destH");
  expectInt(vs::timeline::filmstripSlotCount(160, 80), 2, "4 s at 40 pps is two 80 px slots");
  expectInt(vs::timeline::filmstripSlotCount(40, 80), 1, "clip narrower than a tile is one slot");
  expectInt(vs::timeline::filmstripSlotCount(400, 80), 5, "zoom-in 400 px is five native slots");
  expectInt(vs::timeline::filmstripSlotCount(10000, 80), 125, "long zoomed clip is ceil(px/tileW)");
  expectInt(vs::timeline::filmstripSlotCount(0, 80), 1, "empty span still one slot");

  expectInt(vs::timeline::filmstripTileIndex(0, 2, 2, false), 0,
            "filmstrip first slot is first tile");
  expectInt(vs::timeline::filmstripTileIndex(1, 2, 2, false), 1,
            "filmstrip second slot is second tile");
  expectInt(vs::timeline::filmstripTileIndex(4, 5, 2, false), 1,
            "zoom-in maps last slots to last tile");
  expectInt(vs::timeline::filmstripTileIndex(1, 2, 24, false), 12,
            "zoom-out subsamples unique tiles");
  expectInt(vs::timeline::filmstripTileIndex(3, 5, 2, true), 0,
            "repeat always uses the first tile");
  expectInt(vs::timeline::filmstripTileIndex(0, 2, 0, false), -1, "no unique tiles → no index");

  expectInt(vs::timeline::kWaveSampleRate, 8000,
            "waveform decodes at 8 kHz so music peaks survive");
  expectInt(vs::timeline::waveColumnStep(2240), 1, "56 s at 40 pps still paints every pixel");
  QVector<qint8> quiet{-16, 16, -8, 8};
  vs::timeline::normalizeWavePeaks(&quiet);
  expectInt(int(quiet.at(1)), 127, "quiet peaks scale up to fill the clip");
  QVector<qint8> full;
  for (int i = 0; i < 32; ++i) {
    full.push_back(-127);
    full.push_back(127);
  }
  const QVector<vs::timeline::WaveEnvelopePoint> env =
      vs::timeline::waveEnvelope(full, 10, 20, 10, 10, 40, 20, true, 0, 0);
  expectInt(env.size(), 20, "envelope is top L→R plus bottom R→L");
  if (env.size() == 20) {
    expectInt(env.at(0).y, 20, "full-scale max reaches mid-amp");
    expectInt(env.at(19).y, 60, "full-scale min reaches mid+amp");
  }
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

static void testWaveformFileKeyIgnoresViewport() {
  TimelineMediaCache cache;
  const QString path = QStringLiteral("/tmp/bed-120s.mp3");
  QVector<qint8> peaks;
  peaks.reserve(64);
  for (int i = 0; i < 32; ++i) {
    peaks.push_back(-127);
    peaks.push_back(127);
  }
  cache.seedWaveform(path, peaks);
  const auto win0 = vs::timeline::clipPreviewWindow(0.0, 120.0, 0.0, 1.0, 0.0, 15.0);
  const auto win1 = vs::timeline::clipPreviewWindow(0.0, 120.0, 0.0, 1.0, 60.0, 75.0);
  expect(vs::timeline::previewWindowValid(win0) && vs::timeline::previewWindowValid(win1),
         "120 s clip has a filmstrip window in both viewports");
  expect(cache.waveformPeaks(path).size() == peaks.size(),
         "seeded file-wide peaks stay on the path key");
  expect(cache.waveformStatus(path) == WaveformStatus::Ready, "file-wide status is Ready");
  expect(cache.waveformPeaks(path, win0.sourceIn, win0.duration).isEmpty(),
         "viewport 0–15 s is not the audio cache key");
  expect(cache.waveformPeaks(path, win1.sourceIn, win1.duration).isEmpty(),
         "viewport 60–75 s is not the audio cache key");
}

static void testWaveformLruIsPerFile() {
  TimelineMediaCache cache;
  const QVector<qint8> peaks{-127, 127, -64, 64};
  QString firstPath;
  QString lastPath;
  for (int i = 0; i < 33; ++i) {
    const QString path = QStringLiteral("/tmp/wave-lru-%1.mp3").arg(i);
    cache.seedWaveform(path, peaks);
    if (i == 0)
      firstPath = path;
    lastPath = path;
  }
  expect(cache.waveformPeaks(firstPath).isEmpty(), "33rd file-wide insert evicts the oldest path");
  expect(cache.waveformPeaks(lastPath).size() == peaks.size(),
         "newest file-wide peaks stay in RAM");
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
  const QVector<qint8> peaks = cache.waveformPeaks(mp4);
  expect(peaks.size() >= 4, "waveform job fills RAM");
  int maxAmp = 0;
  for (qint8 sample : peaks)
    maxAmp = qMax(maxAmp, qAbs(int(sample)));
  expect(maxAmp >= 40, "440 Hz sine keeps audible peaks (not 200 Hz-resampled silence)");
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);
  QTemporaryDir tmp;
  expect(tmp.isValid(), "temp dir");

  testKeys();
  testSlice(tmp);
  testDecodePath(tmp);
  testWaveformFileKeyIgnoresViewport();
  testWaveformLruIsPerFile();
  testFfmpegJob(app);

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_media_cache_test\n");
  return 0;
}
