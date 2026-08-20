#include "ui/PreviewController.h"
#include "ui/PreviewEffects.h"
#include "ui/PreviewHost.h"
#include "ui/SequencePlayback.h"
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
    if (host) {
      host->setPlayerVisible(false);
      host->setGapVisible(true);
    }
    if (setEmpty)
      setEmpty(true);
    if (transport)
      transport->setProxyBadge(QString());
    return;
  }
  *following = true;
  const double t = timeline->playhead();
  // Hueco = pista de secuencia (misma regla que el timer), no “cualquier clip bajo cabezal”.
  const int seqTrack = timeline->sequenceTrackId();
  const TimelineClip *c = timeline->clipAtTime(t, seqTrack);
  const bool gap = c == nullptr;
  const bool gapClock = isGapPlaybackActive && isGapPlaybackActive();
  if (host) {
    host->setPlayerVisible(!gap);
    host->setGapVisible(gap);
  }
  if (setEmpty)
    setEmpty(false);
  if (gap) {
    // Solo stop al entrar al hueco. Con reloj activo no thrash (reload cada ~33 ms).
    if (!gapClock) {
      preview->stopPlayback();
      preview->setPaused(true);
    }
    updateClocks();
    return;
  }
  // Salir del hueco: solo detener el reloj; no cancelar sequencePlaying.
  if (!vs::leaveGapClearsSequencePlaying()) {
    if (stopGapTimer)
      stopGapTimer();
  } else if (stopGapPlayback) {
    stopGapPlayback();
  }
  const QString path = c->path;
  const double src = timeline->mappedSourceTime(t, c->track);
  const bool wantPlay = sequencePlaying && *sequencePlaying;
  const double clipSpeed = c->speed > 0.01 ? c->speed : 1.0;
  preview->setSpeed(clipSpeed);
  preview->setPauseOnLoad(vs::pauseAfterFileLoad(false, wantPlay));
  // Tras stop en hueco, duration=0 aunque previewPath coincida: hay que recargar.
  if (path != *previewPath || preview->duration() <= 0.0) {
    if (pendingSeek)
      *pendingSeek = src;
    if (loadFile)
      loadFile(path);
  } else if (qAbs(preview->position() - src) > 0.12) {
    preview->seek(src);
  }
  if (wantPlay)
    preview->setPaused(false);
  if (refreshPreviewFilters)
    refreshPreviewFilters();
  if (transport)
    transport->setProxyBadge(path.contains(QStringLiteral("/proxies/"))
                                 ? QStringLiteral("Vista previa")
                                 : QString());
  updateClocks();
}

void PreviewController::skip(double seconds) {
  if (!timeline)
    return;
  if (following)
    *following = true;
  if (sequencePlaying)
    *sequencePlaying = false;
  if (stopGapPlayback)
    stopGapPlayback();
  double t = timeline->playhead() + seconds;
  if (t < 0.0)
    t = 0.0;
  timeline->setPlayhead(t);
  follow();
}

void PreviewController::playPause() {
  if (following && *following && timeline && timeline->playheadInGap(timeline->playhead())) {
    if (isGapPlaybackActive && isGapPlaybackActive()) {
      if (stopGapPlayback)
        stopGapPlayback();
      if (sequencePlaying)
        *sequencePlaying = false;
      return;
    }
    if (startGapPlayback)
      startGapPlayback();
    follow();
    return;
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
  // En Secuencia el scrub lo gobierna el span del timeline (MainWindow), no mpv.
  const bool sequenceFollow = following && *following;
  if (!sequenceFollow && dur > 0 && scrub) {
    const int v = static_cast<int>((s / dur) * 1000.0);
    if (v != scrub->value())
      scrub->setValue(v);
  }
  const bool wantsSequencePlay = sequencePlaying && *sequencePlaying;
  if (following && *following && timeline) {
    const TimelineClip *c = timeline->clipUnderPlayhead();
    if (c) {
      const double speed = c->speed > 0.01 ? c->speed : 1.0;
      const double srcEnd = vs::clipSourceEnd(c->sourceIn, c->duration, speed);
      if (s >= srcEnd - 0.05) {
        const double endT = c->start + c->duration;
        const double span = timeline->spanSeconds();
        if (updatingPlayhead)
          *updatingPlayhead = true;
        timeline->setPlayhead(endT);
        if (updatingPlayhead)
          *updatingPlayhead = false;
        if (vs::shouldContinueSequencePastClip(wantsSequencePlay, endT, span)) {
          if (updatingPlayhead)
            *updatingPlayhead = true;
          // Hueco intermedio o cola hasta span: reproducir fondo.
          timeline->setPlayhead(endT + vs::sequenceAdvanceEpsilon());
          if (updatingPlayhead)
            *updatingPlayhead = false;
          if (timeline->playheadInGap(timeline->playhead())) {
            // stop del clip mientras el reloj de hueco aún no está activo.
            follow();
            if (startGapPlayback)
              startGapPlayback();
            updateClocks();
            return;
          }
          follow();
          preview->setPaused(false);
          updateClocks();
          return;
        }
        // Fin real del span (o sin play): pausar.
        if (sequencePlaying)
          *sequencePlaying = false;
        preview->setPaused(true);
        follow();
        updateClocks();
        return;
      }
      const double tl = vs::timelineFromSource(c->start, c->sourceIn, s, speed);
      if (updatingPlayhead)
        *updatingPlayhead = true;
      timeline->setPlayhead(qBound(c->start, tl, c->start + c->duration));
      if (updatingPlayhead)
        *updatingPlayhead = false;
      if (refreshTitleAnim)
        refreshTitleAnim();
    }
  }
  // En Secuencia el scrub/Corte siguen el cabezal: sync en cada tick de mpv.
  if (sequenceFollow) {
    updateClocks();
    return;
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
  const bool inGap =
      timeline && following && *following && timeline->playheadInGap(timeline->playhead());
  if (inGap) {
    transport->setSourceClock(QStringLiteral("Fondo"));
  } else {
    const double srcPos = preview ? preview->position() : 0.0;
    const double srcDur = preview ? preview->duration() : 0.0;
    transport->setSourceClock(
        QStringLiteral("Fuente %1 / %2").arg(fmtClock(srcPos), fmtClock(srcDur)));
  }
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
