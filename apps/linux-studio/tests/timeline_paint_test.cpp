#include "ui/TimelineWidget.h"
#include "ui/Theme.h"
#include "ui/TimelineTypes.h"

#include <QApplication>
#include <QImage>
#include <QWidget>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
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

static QImage grabTimeline(TimelineWidget *tl) {
  tl->resize(640, 280);
  tl->show();
  QApplication::processEvents();
  return tl->grab().toImage();
}

static void expectPlayheadVisible(TimelineWidget *tl, double seconds, const char *msg) {
  tl->setPlayhead(seconds);
  const QImage img = grabTimeline(tl);
  const int x = tl->widgetXForTime(tl->playhead());
  expect(columnHasAccent(img, x, 0, vs::theme::rulerH + 8), msg);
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

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_paint_test\n");
  return 0;
}
