#include "ui/TimelineWidget.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineMediaKeys.h"
#include "ui/Theme.h"
#include "ui/TimelineTypes.h"

#include <QApplication>
#include <QColor>
#include <QImage>
#include <QPixmap>
#include <QWidget>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static int imgX(const QImage &img, const QWidget *w, int widgetX) {
  if (w->width() <= 0)
    return widgetX;
  return qBound(0, widgetX * img.width() / w->width(), img.width() - 1);
}

static int imgY(const QImage &img, const QWidget *w, int widgetY) {
  if (w->height() <= 0)
    return widgetY;
  return qBound(0, widgetY * img.height() / w->height(), img.height() - 1);
}

static bool columnHasAccent(const QImage &img, int x, int y0, int y1) {
  const QColor want = vs::theme::accent();
  const int x0 = qMax(0, x - 2);
  const int x1 = qMin(img.width() - 1, x + 2);
  y0 = qBound(0, y0, img.height() - 1);
  y1 = qBound(0, y1, img.height() - 1);
  for (int y = y0; y <= y1; ++y) {
    for (int cx = x0; cx <= x1; ++cx) {
      const QColor c = img.pixelColor(cx, y);
      if (qAbs(c.hue() - want.hue()) <= 25 && c.saturation() >= 80 && c.value() >= 80)
        return true;
    }
  }
  return false;
}

static bool rectHasRgb(const QImage &img, int x0, int y0, int x1, int y1, int rMin, int gMax,
                       int bMax) {
  x0 = qBound(0, x0, img.width() - 1);
  x1 = qBound(0, x1, img.width() - 1);
  y0 = qBound(0, y0, img.height() - 1);
  y1 = qBound(0, y1, img.height() - 1);
  for (int y = y0; y <= y1; ++y) {
    for (int x = x0; x <= x1; ++x) {
      const QColor c = img.pixelColor(x, y);
      if (c.red() >= rMin && c.green() <= gMax && c.blue() <= bMax)
        return true;
    }
  }
  return false;
}

static bool rectHasNear(const QImage &img, int x0, int y0, int x1, int y1, const QColor &want,
                        int hueTol, int minSat, int minVal) {
  x0 = qBound(0, x0, img.width() - 1);
  x1 = qBound(0, x1, img.width() - 1);
  y0 = qBound(0, y0, img.height() - 1);
  y1 = qBound(0, y1, img.height() - 1);
  for (int y = y0; y <= y1; ++y) {
    for (int x = x0; x <= x1; ++x) {
      const QColor c = img.pixelColor(x, y);
      if (qAbs(c.hue() - want.hue()) <= hueTol && c.saturation() >= minSat && c.value() >= minVal)
        return true;
    }
  }
  return false;
}

static QImage grabTimeline(TimelineWidget *tl) {
  tl->resize(640, 280);
  tl->show();
  QApplication::processEvents();
  return tl->grab().toImage();
}

static void expectPlayheadVisible(TimelineWidget *tl, double seconds, const char *msg) {
  tl->setPlayhead(seconds);
  const QImage img = grabTimeline(tl);
  const int x = imgX(img, tl, tl->widgetXForTime(tl->playhead()));
  expect(columnHasAccent(img, x, 0, imgY(img, tl, vs::theme::rulerH + 8)), msg);
}

static QPixmap solidTile(const QColor &color) {
  QPixmap px(80, vs::timeline::kFilmstripTileH);
  px.fill(color);
  return px;
}

static void testSeededFilmstripRed() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("red");
  c.path = QStringLiteral("/tmp/red.mp4");
  c.track = 0;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  expect(tl.mediaCache() != nullptr, "timeline has a media cache");
  tl.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration, {solidTile(Qt::red)});
  expect(!tl.mediaCache()->filmstrip(c.path, c.sourceIn, c.duration).isEmpty(),
         "seeded filmstrip is in RAM before grab");
  const QImage img = grabTimeline(&tl);
  const int clipX = imgX(img, &tl, tl.widgetXForTime(1.0));
  const int y0 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int y1 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  expect(rectHasRgb(img, clipX - 4, y0, clipX + 4, y1, 200, 40, 40),
         "seeded red filmstrip paints red pixels in the video clip body");
}

static void testSeededWaveformTeal() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("aud");
  c.path = QStringLiteral("/tmp/wave.wav");
  c.track = 2;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  QVector<qint8> peaks;
  peaks.reserve(128);
  for (int i = 0; i < 64; ++i) {
    peaks.push_back(-127);
    peaks.push_back(127);
  }
  tl.mediaCache()->seedWaveform(TimelineWidget::clipWaveformPath(c), peaks);
  const QImage img = grabTimeline(&tl);
  const int clipX = imgX(img, &tl, tl.widgetXForTime(1.0));
  const int rowY = vs::theme::rulerH + vs::theme::trackRowH + vs::theme::clipPadTop;
  const int y0 = imgY(img, &tl, rowY + 8);
  const int y1 = imgY(img, &tl, rowY + 36);
  expect(rectHasNear(img, clipX - 6, y0, clipX + 6, y1, vs::theme::audio(), 25, 80, 80),
         "seeded waveform paints audio() pixels in the audio clip body");
}

static void testFilmstripSeams() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("two");
  c.path = QStringLiteral("/tmp/two.mp4");
  c.track = 0;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  tl.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration,
                                 {solidTile(Qt::black), solidTile(Qt::black)});
  const QImage img = grabTimeline(&tl);
  const int seamX = imgX(img, &tl, tl.widgetXForTime(2.0));
  const int y0 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int y1 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  expect(rectHasNear(img, seamX - 2, y0, seamX + 2, y1, vs::theme::videoClipBorder(), 30, 40, 80),
         "black filmstrip tiles still show a clip-border seam");
}

static void testFailedWaveformCopy() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("mute");
  c.path = QStringLiteral("/tmp/silent.ts");
  c.track = 2;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  tl.mediaCache()->markWaveformFailed(TimelineWidget::clipWaveformPath(c));
  const QImage img = grabTimeline(&tl);
  const int clipX = imgX(img, &tl, tl.widgetXForTime(1.0));
  const int rowY = vs::theme::rulerH + vs::theme::trackRowH + vs::theme::clipPadTop;
  const int y0 = imgY(img, &tl, rowY + 8);
  const int y1 = imgY(img, &tl, rowY + 36);
  expect(!rectHasNear(img, clipX - 8, y0, clipX + 40, y1, vs::theme::audio(), 20, 100, 100),
         "failed waveform does not paint a fake audio() wave");
  expect(rectHasNear(img, clipX, y0, clipX + 80, y1, vs::theme::muted(), 30, 20, 80),
         "failed waveform paints Sin audio in muted()");
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);

  TimelineWidget empty;
  expect(empty.clips().isEmpty(), "timeline starts empty");
  expectPlayheadVisible(&empty, 0.0, "playhead visible on empty timeline at t=0");
  expectPlayheadVisible(&empty, 2.0, "playhead visible on empty timeline while playing mid-span");
  expectPlayheadVisible(&empty, empty.spanSeconds(),
                        "playhead visible on empty timeline at span end");

  TimelineWidget withClip;
  TimelineClip c;
  c.id = QStringLiteral("c1");
  c.track = 0;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  withClip.setClips({c});
  expectPlayheadVisible(&withClip, 1.0, "playhead still visible when clips exist");

  testSeededFilmstripRed();
  testSeededWaveformTeal();
  testFilmstripSeams();
  testFailedWaveformCopy();

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_paint_test\n");
  return 0;
}
