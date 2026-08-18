#include "ui/PreviewController.h"
#include "ui/PreviewHost.h"
#include "ui/TimelineWidget.h"
#include "ui/TransportBar.h"
#include "preview/MpvWidget.h"

#include <QSlider>
#include <QtGlobal>

namespace {
QString fmtClock(double t) {
  t = qMax(0.0, t);
  const int m = int(t) / 60;
  const int sec = int(t) % 60;
  return QStringLiteral("%1:%2").arg(m).arg(sec, 2, 10, QChar('0'));
}
} // namespace

void PreviewController::follow() {
  if (!timeline || !preview || !previewPath || !following)
    return;
  if (timeline->clips().isEmpty()) {
    *following = false;
    if (host)
      host->setGapVisible(false);
    if (setEmpty)
      setEmpty(true);
    if (transport) {
      transport->setProxyBadge(QString());
      transport->setCutClock(QString());
    }
    return;
  }
  *following = true;
  const double t = timeline->playhead();
  const TimelineClip *c = timeline->clipAtTime(t, 0);
  if (!c)
    c = timeline->clipAtTime(t, 2);
  const bool gap = c == nullptr;
  if (host)
    host->setGapVisible(gap);
  if (setEmpty)
    setEmpty(false);
  if (gap) {
    preview->setPaused(true);
    updateClocks();
    return;
  }
  const QString path = c->path;
  const double src = timeline->mappedSourceTime(t, c->track);
  if (path != *previewPath) {
    if (pendingSeek)
      *pendingSeek = src;
    if (loadFile)
      loadFile(path);
  } else if (qAbs(preview->position() - src) > 0.12) {
    preview->seek(src);
  }
  if (transport)
    transport->setProxyBadge(path.contains(QStringLiteral("/proxies/"))
                                 ? QStringLiteral("Proxy")
                                 : QString());
  updateClocks();
}

void PreviewController::skip(double seconds) {
  if (!timeline)
    return;
  if (following)
    *following = true;
  double t = timeline->playhead() + seconds;
  if (t < 0.0)
    t = 0.0;
  if (seconds == 0.0 && timeline->playheadInGap(timeline->playhead())) {
    const double next = timeline->nextClipStart(timeline->playhead());
    if (next >= 0.0)
      t = next + 1e-3;
  }
  timeline->setPlayhead(t);
  follow();
}

void PreviewController::playPause() {
  if (following && *following && timeline && timeline->playheadInGap(timeline->playhead())) {
    const double next = timeline->nextClipStart(timeline->playhead());
    if (next >= 0.0) {
      timeline->setPlayhead(next + 1e-3);
      follow();
      if (preview)
        preview->setPaused(false);
      return;
    }
  }
  if (preview)
    preview->togglePause();
}

void PreviewController::onScrub(int value) {
  if (!preview)
    return;
  const bool userScrub = (scrubbing && *scrubbing) || (scrub && scrub->isSliderDown());
  if (!userScrub)
    return;
  const double dur = preview->duration();
  if (dur <= 0)
    return;
  preview->seek((value / 1000.0) * dur);
}

void PreviewController::onPosition(double s) {
  if (!preview || (scrubbing && *scrubbing))
    return;
  const double dur = preview->duration();
  if (dur > 0 && scrub) {
    const int v = static_cast<int>((s / dur) * 1000.0);
    if (v != scrub->value())
      scrub->setValue(v);
  }
  if (following && *following && timeline) {
    const TimelineClip *c = timeline->clipAtTime(timeline->playhead(), 0);
    if (!c)
      c = timeline->clipAtTime(timeline->playhead(), 2);
    if (c) {
      if (s >= c->sourceIn + c->duration - 0.05) {
        const double endT = c->start + c->duration;
        const double next = timeline->nextClipStart(c->start, c->track);
        if (updatingPlayhead)
          *updatingPlayhead = true;
        if (next >= 0.0 && !preview->paused()) {
          timeline->setPlayhead(next + 1e-3);
          if (updatingPlayhead)
            *updatingPlayhead = false;
          follow();
          preview->setPaused(false);
          updateClocks();
          return;
        }
        timeline->setPlayhead(endT);
        if (updatingPlayhead)
          *updatingPlayhead = false;
        preview->setPaused(true);
        follow();
        updateClocks();
        return;
      }
      const double tl = c->start + (s - c->sourceIn);
      if (updatingPlayhead)
        *updatingPlayhead = true;
      timeline->setPlayhead(qBound(c->start, tl, c->start + c->duration));
      if (updatingPlayhead)
        *updatingPlayhead = false;
    }
  }
  if (lastShownPos && lastShownDur && int(s) == int(*lastShownPos) && int(dur) == int(*lastShownDur))
    return;
  if (lastShownPos)
    *lastShownPos = s;
  if (lastShownDur)
    *lastShownDur = dur;
  updateClocks();
}

void PreviewController::updateClocks() {
  if (!transport)
    return;
  const double srcPos = preview ? preview->position() : 0.0;
  const double srcDur = preview ? preview->duration() : 0.0;
  transport->setSourceClock(
      QStringLiteral("Fuente %1 / %2").arg(fmtClock(srcPos), fmtClock(srcDur)));
  if (timeline && following && *following) {
    transport->setCutClock(QStringLiteral("Corte %1 / %2")
                               .arg(fmtClock(timeline->concatTimeAt(timeline->playhead())),
                                    fmtClock(timeline->concatDuration())));
  } else {
    transport->setCutClock(QString());
  }
  if (onClocks)
    onClocks();
}
