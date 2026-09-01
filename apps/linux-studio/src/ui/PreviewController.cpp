#include "ui/PreviewController.h"
#include "ui/PreviewMode.h"
#include "ui/TransportClock.h"
#include "ui/PreviewEffects.h"
#include "ui/PreviewHost.h"
#include "ui/SequencePlayback.h"
#include "ui/TimelineLane.h"
#include "ui/TimelineWidget.h"
#include "ui/TransportBar.h"
#include "preview/MpvWidget.h"

#include <QSlider>
#include <QtGlobal>

vs::SequencePreviewPlan PreviewController::previewPlan() const {
  const bool bg = isBackgroundVideo && isBackgroundVideo();
  if (!timeline)
    return vs::planSequencePreview(false, false, false, false, bg);
  if (timeline->clips().isEmpty())
    return vs::planSequencePreview(false, false, false, false, bg);
  const double t = timeline->playhead();
  const TimelineClip *seq = timeline->clipAtTime(t, timeline->sequenceTrackId());
  const bool still = seq && clipLooksLikeStill(seq->path, seq->masterPath, seq->label);
  const QString skip = seq ? seq->path : QString();
  const bool extra =
      !vs::extraAudioCuesAt(t, 0.0, timeline->clips(), timeline->tracks(), skip).isEmpty();
  return vs::planSequencePreview(true, still, seq != nullptr, extra, bg);
}

void PreviewController::follow() {
  if (!timeline || !preview || !previewPath || !following)
    return;
  const vs::SequencePreviewPlan plan = previewPlan();
  if (plan.kind == vs::SequencePreviewKind::Empty) {
    if (host) {
      host->setPlayerVisible(plan.showPlayer);
      host->setGapVisible(!plan.showPlayer);
    }
    if (setEmpty)
      setEmpty(true);
    if (transport)
      transport->setProxyBadge(QString());
    return;
  }
  *following = true;
  if (setEmpty)
    setEmpty(false);
  const double t = timeline->playhead();
  const int seqTrack = timeline->sequenceTrackId();
  const TimelineClip *seq = timeline->clipAtTime(t, seqTrack);
  const bool wantPlay = sequencePlaying && *sequencePlaying;
  const bool gapClock = isGapPlaybackActive && isGapPlaybackActive();

  if (plan.kind == vs::SequencePreviewKind::AudioPrimary) {
    const auto cues =
        vs::extraAudioCuesAt(t, 0.0, timeline->clips(), timeline->tracks(), QString());
    if (cues.isEmpty())
      return;
    if (stopGapTimer)
      stopGapTimer();
    const QString path = cues[0].path;
    const double src = cues[0].sourceTime;
    double clipSpeed = 1.0;
    for (const TimelineClip &clip : timeline->clips()) {
      if (clip.path == path && t + 1e-3 >= clip.start && t <= clip.start + clip.duration + 1e-3) {
        clipSpeed = clip.speed > 0.01 ? clip.speed : 1.0;
        break;
      }
    }
    preview->setSpeed(clipSpeed);
    preview->setLoop(false);
    preview->setPauseOnLoad(vs::pauseAfterFileLoad(false, wantPlay));
    if (path != *previewPath || preview->duration() <= 0.0) {
      if (pendingSeek)
        *pendingSeek = src;
      if (loadFile)
        loadFile(path);
    } else if (qAbs(preview->position() - src) > 0.12) {
      preview->seek(src);
    }
    if (host) {
      host->setPlayerVisible(vs::sequenceKeepsRendererMapped(plan));
      host->setGapVisible(!plan.showPlayer);
    }
    if (wantPlay)
      preview->setPaused(false);
    if (refreshPreviewFilters)
      refreshPreviewFilters();
    updateClocks();
    return;
  }

  if (plan.kind == vs::SequencePreviewKind::Still && seq) {
    if (host) {
      host->setPlayerVisible(true);
      host->setGapVisible(false);
    }
    preview->setSpeed(1.0);
    preview->setLoop(true);
    preview->setPauseOnLoad(true);
    if (seq->path != *previewPath || preview->duration() <= 0.0) {
      if (loadFile)
        loadFile(seq->path);
    }
    preview->setPaused(true);
    if (refreshPreviewFilters)
      refreshPreviewFilters();
    if (transport)
      transport->setProxyBadge(QString());
    updateClocks();
    return;
  }

  if (plan.kind == vs::SequencePreviewKind::GapSilent) {
    if (host) {
      host->setPlayerVisible(plan.showPlayer);
      host->setGapVisible(!plan.showPlayer);
    }
    if (!gapClock && !plan.showPlayer) {
      preview->stopPlayback();
      preview->setPaused(true);
    }
    updateClocks();
    return;
  }

  // SequenceVideo
  if (!seq)
    return;
  if (host) {
    host->setPlayerVisible(true);
    host->setGapVisible(false);
  }
  if (!vs::leaveGapClearsSequencePlaying()) {
    if (stopGapTimer)
      stopGapTimer();
  } else if (stopGapPlayback) {
    stopGapPlayback();
  }
  const QString path = seq->path;
  const double src = timeline->mappedSourceTime(t, seq->track);
  const double clipSpeed = seq->speed > 0.01 ? seq->speed : 1.0;
  preview->setSpeed(clipSpeed);
  preview->setLoop(false);
  preview->setPauseOnLoad(vs::pauseAfterFileLoad(false, wantPlay));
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
    transport->setProxyBadge(
        path.contains(QStringLiteral("/proxies/")) ? QStringLiteral("Vista previa") : QString());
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
  if (following && *following && timeline && previewPlan().useTimelineClock) {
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
  const bool sequenceFollow = following && *following;
  if (!sequenceFollow && dur > 0 && scrub) {
    const int v = static_cast<int>((s / dur) * 1000.0);
    if (v != scrub->value())
      scrub->setValue(v);
  }
  const bool wantsSequencePlay = sequencePlaying && *sequencePlaying;
  if (following && *following && timeline) {
    if (previewPlan().useTimelineClock) {
      updateClocks();
      return;
    }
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
          timeline->setPlayhead(endT + vs::sequenceAdvanceEpsilon());
          if (updatingPlayhead)
            *updatingPlayhead = false;
          follow();
          if (previewPlan().useTimelineClock) {
            if (startGapPlayback)
              startGapPlayback();
          } else if (preview) {
            preview->setPaused(false);
          }
          updateClocks();
          return;
        }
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
  if (sequenceFollow) {
    updateClocks();
    return;
  }
  if (lastShownPos && lastShownDur && int(s) == int(*lastShownPos) &&
      int(dur) == int(*lastShownDur))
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
  const bool sequence =
      vs::transportClockFollowsTimeline(sequenceMode && *sequenceMode) && timeline;
  if (sequence) {
    transport->setClock(vs::formatPrimaryClock(vs::PreviewClockMode::Sequence,
                                               timeline->concatTimeAt(timeline->playhead()),
                                               timeline->concatDuration()));
  } else {
    const double srcPos = preview ? preview->position() : 0.0;
    const double srcDur = preview ? preview->duration() : 0.0;
    transport->setClock(vs::formatPrimaryClock(vs::PreviewClockMode::Media, srcPos, srcDur));
  }
  if (onClocks)
    onClocks();
}
