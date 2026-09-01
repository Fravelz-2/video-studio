#include "ui/TimelineWidget.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineMediaKeys.h"
#include "ui/Theme.h"
#include "ui/TimelineTypes.h"

#include <QApplication>
#include <QColor>
#include <QFont>
#include <QCoreApplication>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QImage>
#include <QMimeData>
#include <QMouseEvent>
#include <QPainter>
#include <QPixmap>
#include <QScrollBar>
#include <QSignalSpy>
#include <QWidget>
#include <cmath>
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

static QPixmap patternedTile() {
  QPixmap px(80, vs::timeline::kFilmstripTileH);
  px.fill(Qt::black);
  QPainter p(&px);
  p.fillRect(0, 0, 20, px.height(), Qt::red);
  p.end();
  return px;
}

static bool rectHasGreen(const QImage &img, int x0, int y0, int x1, int y1) {
  x0 = qBound(0, x0, img.width() - 1);
  x1 = qBound(0, x1, img.width() - 1);
  y0 = qBound(0, y0, img.height() - 1);
  y1 = qBound(0, y1, img.height() - 1);
  for (int y = y0; y <= y1; ++y) {
    for (int x = x0; x <= x1; ++x) {
      const QColor c = img.pixelColor(x, y);
      if (c.green() >= 180 && c.red() <= 80 && c.blue() <= 80)
        return true;
    }
  }
  return false;
}

static void testFilmstripModes() {
  TimelineClip c;
  c.id = QStringLiteral("modes");
  c.path = QStringLiteral("/tmp/modes.mp4");
  c.track = 0;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;

  TimelineWidget strip;
  strip.setClips({c});
  strip.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration,
                                    {solidTile(Qt::red), solidTile(Qt::green)});
  strip.setFilmstripRepeat(false);
  const QImage stripImg = grabTimeline(&strip);
  const int y0 = imgY(stripImg, &strip, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int y1 = imgY(stripImg, &strip, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  const int earlyX = imgX(stripImg, &strip, strip.widgetXForTime(0.5));
  const int lateX = imgX(stripImg, &strip, strip.widgetXForTime(3.0));
  expect(rectHasRgb(stripImg, earlyX - 4, y0, earlyX + 4, y1, 200, 40, 40),
         "filmstrip paints red in the first half");
  expect(rectHasGreen(stripImg, lateX - 4, y0, lateX + 4, y1),
         "filmstrip paints green in the second half");

  TimelineWidget repeat;
  repeat.setClips({c});
  repeat.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration,
                                     {solidTile(Qt::red), solidTile(Qt::green)});
  repeat.setFilmstripRepeat(true);
  const QImage repeatImg = grabTimeline(&repeat);
  const int ry0 = imgY(repeatImg, &repeat, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int ry1 = imgY(repeatImg, &repeat, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  const int rEarly = imgX(repeatImg, &repeat, repeat.widgetXForTime(0.5));
  const int rLate = imgX(repeatImg, &repeat, repeat.widgetXForTime(3.0));
  expect(rectHasRgb(repeatImg, rEarly - 4, ry0, rEarly + 4, ry1, 200, 40, 40),
         "repeat paints red at the start");
  expect(rectHasRgb(repeatImg, rLate - 4, ry0, rLate + 4, ry1, 200, 40, 40),
         "repeat paints the first capture at the end");
  expect(!rectHasGreen(repeatImg, rLate - 4, ry0, rLate + 4, ry1),
         "repeat ignores later unique tiles");
}

static void testFilmstripNoStretchOnZoom() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("zoom");
  c.path = QStringLiteral("/tmp/zoom.mp4");
  c.track = 0;
  c.start = 0;
  c.duration = 10;
  c.sourceIn = 0;
  tl.setClips({c});
  tl.setFilmstripRepeat(false);
  tl.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration, {patternedTile()});
  const QImage img = grabTimeline(&tl);
  const int y0 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int y1 = imgY(img, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  const int clipLeft = tl.widgetXForTime(0.0);
  const int midFirst = imgX(img, &tl, clipLeft + 50);
  const int leftSecond = imgX(img, &tl, clipLeft + 85);
  expect(!rectHasRgb(img, midFirst - 2, y0, midFirst + 2, y1, 180, 60, 60),
         "native tile is not stretched: mid-first-slot stays black");
  expect(rectHasRgb(img, leftSecond - 2, y0, leftSecond + 2, y1, 180, 60, 60),
         "native tile repeats at 80 px: second slot starts red");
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
  const int textX0 = imgX(img, &tl, tl.widgetXForTime(0.0) + 8);
  const int textX1 = imgX(img, &tl, tl.widgetXForTime(0.0) + 110);
  const int rowY = vs::theme::rulerH + vs::theme::trackRowH + vs::theme::clipPadTop;
  const int y0 = imgY(img, &tl, rowY + 8);
  const int y1 = imgY(img, &tl, rowY + 36);
  expect(!rectHasNear(img, clipX - 8, y0, clipX + 40, y1, vs::theme::audio(), 20, 100, 100),
         "failed waveform does not paint a fake audio() wave");
  // muted() is #9a9aa6 (HSV sat ≈ 18). Hinted glyphs can sit at sat 12–18; requiring
  // 20 only passed where FreeType produced a more chromatic AA fringe.
  expect(rectHasNear(img, textX0, y0, textX1, y1, vs::theme::muted(), 40, 8, 70),
         "failed waveform paints Sin audio in muted()");
}

static QScrollBar *barOf(TimelineWidget *tl, Qt::Orientation orient) {
  for (QScrollBar *sb : tl->findChildren<QScrollBar *>()) {
    if (sb->orientation() == orient)
      return sb;
  }
  return nullptr;
}

static QVector<qint8> fullScalePeaks(int pairs) {
  QVector<qint8> peaks;
  peaks.reserve(pairs * 2);
  for (int i = 0; i < pairs; ++i) {
    peaks.push_back(-127);
    peaks.push_back(127);
  }
  return peaks;
}

static void testLongAudioClipRequestsFileWaveform() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("long-aud");
  c.path = QStringLiteral("/tmp/long-bed.mp3");
  c.track = 2;
  c.start = 0;
  c.duration = 120;
  c.sourceIn = 0;
  c.mediaDuration = 120;
  tl.setClips({c});
  tl.resize(640, 280);
  tl.show();
  QApplication::processEvents();

  const QString wavePath = TimelineWidget::clipWaveformPath(c);
  const double viewT0 = tl.rawTimeAtWidgetX(vs::theme::trackLabelW);
  const double viewT1 = tl.rawTimeAtWidgetX(qMax(vs::theme::trackLabelW + 1, tl.width() - 1));
  const auto win =
      vs::timeline::clipPreviewWindow(c.start, c.duration, c.sourceIn, c.speed, viewT0, viewT1);
  expect(vs::timeline::previewWindowValid(win), "long audio clip has a visible filmstrip window");
  const WaveformStatus fileSt = tl.mediaCache()->waveformStatus(wavePath);
  expect(fileSt == WaveformStatus::Pending || fileSt == WaveformStatus::Failed,
         "long audio clip requests the file-wide waveform");
  expect(tl.mediaCache()->waveformStatus(wavePath, win.sourceIn, win.duration) ==
             WaveformStatus::Missing,
         "scroll window is not a waveform job");
}

static void testLongAudioWaveformSurvivesScroll() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("scroll-aud");
  c.path = QStringLiteral("/tmp/scroll-bed.mp3");
  c.track = 2;
  c.start = 0;
  c.duration = 120;
  c.sourceIn = 0;
  c.mediaDuration = 120;
  tl.setClips({c});
  tl.mediaCache()->seedWaveform(TimelineWidget::clipWaveformPath(c), fullScalePeaks(64));

  const QImage first = grabTimeline(&tl);
  const int rowY = vs::theme::rulerH + vs::theme::trackRowH + vs::theme::clipPadTop;
  const int y0 = imgY(first, &tl, rowY + 8);
  const int y1 = imgY(first, &tl, rowY + 36);
  const int earlyX = imgX(first, &tl, tl.widgetXForTime(1.0));
  expect(rectHasNear(first, earlyX - 6, y0, earlyX + 6, y1, vs::theme::audio(), 25, 80, 80),
         "seeded long clip paints audio() in the first viewport");

  QScrollBar *hbar = barOf(&tl, Qt::Horizontal);
  expect(hbar != nullptr, "timeline has a horizontal scrollbar");
  if (!hbar)
    return;
  hbar->setValue(int(60.0 * tl.pixelsPerSecond()));
  QApplication::processEvents();
  const QImage scrolled = tl.grab().toImage();
  const int lateX = imgX(scrolled, &tl, tl.widgetXForTime(61.0));
  expect(rectHasNear(scrolled, lateX - 6, y0, lateX + 6, y1, vs::theme::audio(), 25, 80, 80),
         "seeded long clip still paints audio() after scrolling to 60 s");
}

static void testVideoTracksStackUp() {
  TimelineWidget tl;
  tl.addTrack(QStringLiteral("video"));
  expect(tl.tracks().size() == 3, "default V+A plus extra video");
  expect(tl.tracks()[0].type == QLatin1String("video") && tl.tracks()[0].id != 0,
         "new video track is the top row");
  expect(tl.tracks()[1].id == 0 && tl.tracks()[1].type == QLatin1String("video"),
         "program id 0 stays the bottom video row");
  expect(tl.tracks()[2].type == QLatin1String("audio"), "audio block stays under video");
}

static void testVerticalTrackScroll() {
  TimelineWidget tl;
  for (int i = 0; i < 5; ++i)
    tl.addTrack(QStringLiteral("video"));
  for (int i = 0; i < 5; ++i)
    tl.addTrack(QStringLiteral("audio"));
  expect(tl.tracks().size() == 12, "12 tracks fill past the default pane");

  int lastVideo = 0;
  int lastVideoRow = 0;
  for (int i = 0; i < tl.tracks().size(); ++i) {
    if (tl.tracks()[i].type == QLatin1String("video")) {
      lastVideo = tl.tracks()[i].id;
      lastVideoRow = i;
    }
  }
  TimelineClip c;
  c.id = QStringLiteral("bottom");
  c.path = QStringLiteral("/tmp/bottom-scroll.mp4");
  c.track = lastVideo;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  tl.mediaCache()->seedFilmstrip(c.path, c.sourceIn, c.duration, {solidTile(Qt::red)});

  tl.resize(640, 260);
  tl.show();
  QApplication::processEvents();

  QScrollBar *vbar = barOf(&tl, Qt::Vertical);
  expect(vbar != nullptr, "timeline has a vertical scrollbar");
  if (!vbar)
    return;
  expect(vbar->maximum() > 0, "overflowing tracks enable vertical scroll");

  const QImage top = tl.grab().toImage();
  const int clipX = imgX(top, &tl, tl.widgetXForTime(1.0));
  const int y0 = imgY(top, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 4);
  const int y1 = imgY(top, &tl, vs::theme::rulerH + vs::theme::clipPadTop + 28);
  expect(!rectHasRgb(top, clipX - 8, y0, clipX + 40, y1, 180, 90, 90),
         "bottom-track clip is not in the first row before scroll");

  vbar->setValue(lastVideoRow * vs::theme::trackRowH);
  QApplication::processEvents();
  const QImage scrolled = tl.grab().toImage();
  expect(rectHasRgb(scrolled, clipX - 8, y0, clipX + 40, y1, 180, 90, 90),
         "scrolling vertically brings the bottom video track to the first row");
}

static void sendPress(QWidget *w, const QPoint &pos) {
  QMouseEvent ev(QEvent::MouseButtonPress, QPointF(pos), w->mapToGlobal(pos), Qt::LeftButton,
                 Qt::LeftButton, Qt::NoModifier);
  QCoreApplication::sendEvent(w, &ev);
}

static void sendMove(QWidget *w, const QPoint &pos) {
  QMouseEvent ev(QEvent::MouseMove, QPointF(pos), w->mapToGlobal(pos), Qt::NoButton, Qt::LeftButton,
                 Qt::NoModifier);
  QCoreApplication::sendEvent(w, &ev);
}

static void sendRelease(QWidget *w, const QPoint &pos) {
  QMouseEvent ev(QEvent::MouseButtonRelease, QPointF(pos), w->mapToGlobal(pos), Qt::LeftButton,
                 Qt::NoButton, Qt::NoModifier);
  QCoreApplication::sendEvent(w, &ev);
}

static void testClipMoveGhostDoesNotMutateUntilRelease() {
  TimelineWidget tl;
  TimelineClip c;
  c.id = QStringLiteral("move");
  c.track = 0;
  c.start = 0;
  c.duration = 4;
  c.sourceIn = 0;
  tl.setClips({c});
  tl.setPlayhead(9.0);
  tl.resize(640, 280);
  tl.show();
  QApplication::processEvents();

  const int y = vs::theme::rulerH + vs::theme::clipPadTop + 20;
  const QPoint from(tl.widgetXForTime(1.0), y);
  const QPoint to(tl.widgetXForTime(2.5), y);
  sendPress(&tl, from);
  sendMove(&tl, to);
  expect(std::fabs(tl.clips().at(0).start) < 1e-6, "clip stays put while the ghost follows");
  sendRelease(&tl, to);
  expect(std::fabs(tl.clips().at(0).start - 1.5) < 0.15, "release commits the planned start");
}

static TimelineClip makeClip(const char *id, int track, double start, double duration,
                             double sourceIn = 0) {
  TimelineClip c;
  c.id = QString::fromUtf8(id);
  c.track = track;
  c.start = start;
  c.duration = duration;
  c.sourceIn = sourceIn;
  return c;
}

static const TimelineClip *clipStartingAt(const QVector<TimelineClip> &clips, double start) {
  for (const TimelineClip &c : clips) {
    if (std::fabs(c.start - start) < 1e-6)
      return &c;
  }
  return nullptr;
}

static void testSplitAtPlayheadCutsClipUnderHead() {
  TimelineWidget tl;
  tl.setClips({makeClip("c1", 0, 0, 4, 0)});
  tl.selectClip(QStringLiteral("c1"));
  tl.setPlayhead(1.5);
  tl.splitAtPlayhead();
  const QVector<TimelineClip> clips = tl.clips();
  expect(clips.size() == 2, "split at playhead yields two clips");
  const TimelineClip *left = clipStartingAt(clips, 0);
  const TimelineClip *right = clipStartingAt(clips, 1.5);
  expect(left != nullptr, "left piece starts at original start");
  expect(right != nullptr, "right piece starts at playhead");
  if (!left || !right)
    return;
  expect(left->id == QStringLiteral("c1"), "left piece keeps id");
  expect(std::fabs(left->duration - 1.5) < 1e-6, "left piece ends at playhead");
  expect(std::fabs(right->duration - 2.5) < 1e-6, "right piece is the remainder");
  expect(std::fabs(right->sourceIn - 1.5) < 1e-6, "right piece advances sourceIn");
  expect(right->id != left->id, "right piece gets a new id");
}

static void testSplitAtPlayheadMissIsNoOp() {
  TimelineWidget tl;
  tl.setClips({makeClip("c1", 0, 2, 2, 0)});
  tl.setPlayhead(0.5);
  tl.splitAtPlayhead();
  expect(tl.clips().size() == 1, "playhead outside clip does not split");
}

static void testSplitAtPlayheadUsesSelectedTrack() {
  TimelineWidget tl;
  tl.setClips({makeClip("v", 0, 0, 4, 0), makeClip("a", 2, 0, 4, 0)});
  tl.selectClip(QStringLiteral("a"));
  tl.setPlayhead(2.0);
  tl.splitAtPlayhead();
  int nVideo = 0;
  int nAudio = 0;
  for (const TimelineClip &c : tl.clips()) {
    if (c.track == 0)
      ++nVideo;
    if (c.track == 2)
      ++nAudio;
  }
  expect(nVideo == 1, "unselected video track stays whole");
  expect(nAudio == 2, "selected track splits at playhead");
}

static void testApplyRazorCutsAtGivenTimeNotPlayhead() {
  TimelineWidget tl;
  tl.setClips({makeClip("c1", 0, 0, 4, 0)});
  tl.setPlayhead(0.5);
  tl.applyRazor(3.0, 0);
  const QVector<TimelineClip> clips = tl.clips();
  expect(clips.size() == 2, "razor at 3s yields two clips");
  expect(clipStartingAt(clips, 3.0) != nullptr, "razor cuts at the click time, not the playhead");
  expect(clipStartingAt(clips, 0.5) == nullptr, "razor does not cut at the playhead");
}

static void testLockedDropIsSilentNoOp() {
  TimelineWidget tl;
  tl.toggleTrackLocked(0);
  tl.resize(640, 280);
  tl.show();
  QApplication::processEvents();

  QMimeData mime;
  mime.setData(QStringLiteral("application/x-studio-asset"), QByteArray("asset-1"));
  QSignalSpy spy(&tl, &TimelineWidget::assetDropped);
  const QPoint pos(tl.widgetXForTime(1.0), vs::theme::rulerH + vs::theme::clipPadTop + 20);
  QDragEnterEvent enter(pos, Qt::CopyAction, &mime, Qt::LeftButton, Qt::NoModifier);
  QCoreApplication::sendEvent(&tl, &enter);
  QDropEvent drop(QPointF(pos), Qt::CopyAction, &mime, Qt::LeftButton, Qt::NoModifier);
  QCoreApplication::sendEvent(&tl, &drop);
  expect(spy.count() == 0, "drop on a locked track does not emit assetDropped");
  expect(tl.clips().isEmpty(), "locked drop does not add a clip");
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);
  QFont appFont(QStringLiteral("DejaVu Sans"));
  appFont.setStyleHint(QFont::SansSerif);
  app.setFont(appFont);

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
  expect(std::fabs(withClip.spanSeconds() - 4.0) < 1e-9,
         "span ends at last clip (no 2s pad / minSpan tail)");
  expectPlayheadVisible(&withClip, 1.0, "playhead still visible when clips exist");

  testSeededFilmstripRed();
  testSeededWaveformTeal();
  testFilmstripSeams();
  testFilmstripModes();
  testFilmstripNoStretchOnZoom();
  testFailedWaveformCopy();
  testLongAudioClipRequestsFileWaveform();
  testLongAudioWaveformSurvivesScroll();
  testVideoTracksStackUp();
  testVerticalTrackScroll();
  testClipMoveGhostDoesNotMutateUntilRelease();
  testLockedDropIsSilentNoOp();
  testSplitAtPlayheadCutsClipUnderHead();
  testSplitAtPlayheadMissIsNoOp();
  testSplitAtPlayheadUsesSelectedTrack();
  testApplyRazorCutsAtGivenTimeNotPlayhead();

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_paint_test\n");
  return 0;
}
