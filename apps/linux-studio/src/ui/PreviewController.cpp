#include "ui/PreviewController.h"
#include "ui/PreviewMode.h"
#include "ui/TransportClock.h"
#include "ui/PreviewEffects.h"
#include "ui/PreviewHost.h"
#include "ui/SequencePlayback.h"
#include "ui/CompositionResolve.h"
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
  const TimelineClip *seq = timeline->programClipAt(t);
  const bool still = seq && clipLooksLikeStill(seq->path, seq->masterPath, seq->label);
  const QString skip = seq ? seq->path : QString();
  const QString skipMaster = seq ? seq->masterPath : QString();
  const bool extra =
      !vs::extraAudioCuesAt(t, 0.0, timeline->clips(), timeline->tracks(), skip, skipMaster)
           .isEmpty();
  const bool hasVideo = vs::timelineHasVideoClip(timeline->clips(), timeline->tracks());
  return vs::planSequencePreview(true, still, seq != nullptr, extra, bg, hasVideo);
}

void PreviewController::follow(bool exactSeek) {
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
  const TimelineClip *seq = timeline->programClipAt(t);
  const bool wantPlay = sequencePlaying && *sequencePlaying;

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
    const bool waitSeek = vs::pausePrimaryUntilPendingSeekLands(src, 0.0);
    preview->setPauseOnLoad(vs::pauseAfterFileLoad(false, wantPlay, waitSeek));
    const double pending = pendingSeek ? *pendingSeek : -1.0;
    if (path != *previewPath || preview->duration() <= 0.0) {
      if (pendingSeek)
        *pendingSeek = src;
      if (loadFile)
        loadFile(path);
    } else if (vs::followShouldIssueSeek(preview->position(), src, pending, exactSeek)) {
      if (pendingSeek)
        *pendingSeek = src;
      preview->seek(src);
    }
    if (host) {
      host->setPlayerVisible(vs::sequenceKeepsRendererMapped(plan));
      host->setGapVisible(!plan.showPlayer);
    }
    if (wantPlay) {
      const double nowPending = pendingSeek ? *pendingSeek : -1.0;
      if (vs::pausePrimaryUntilPendingSeekLands(nowPending, preview->position()))
        preview->setPrimaryPaused(true);
      else
        preview->setPaused(false);
    }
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
    const QString stillPath = TimelineWidget::clipDecodePath(*seq);
    if (stillPath != *previewPath || preview->duration() <= 0.0) {
      if (loadFile)
        loadFile(stillPath);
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
    if (pendingSeek)
      *pendingSeek = -1.0;
    if (host) {
      host->setPlayerVisible(plan.showPlayer);
      host->setGapVisible(!plan.showPlayer);
    }
    if (!plan.showPlayer) {
      const bool gapOn = isGapPlaybackActive && isGapPlaybackActive();
      if (vs::gapPlaybackNeedsTimelineClock(wantPlay, gapOn, plan.useTimelineClock) &&
          startGapPlayback) {
        startGapPlayback();
      }
      if (wantPlay) {
        preview->setPaused(false);
        preview->setPrimaryPaused(true);
      } else {
        preview->setPaused(true);
      }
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
  if (vs::sequenceFollowStopsGapClock(wantPlay)) {
    if (stopGapTimer)
      stopGapTimer();
  }
  const QString path = TimelineWidget::clipDecodePath(*seq);
  const double clipSpeed = seq->speed > 0.01 ? seq->speed : 1.0;
  const double src = qMax(0.0, vs::sourceFromTimeline(seq->start, seq->sourceIn, t, clipSpeed));
  const double pending = pendingSeek ? *pendingSeek : -1.0;
  preview->setSpeed(clipSpeed);
  preview->setLoop(false);
  const bool waitSeek = vs::pausePrimaryUntilPendingSeekLands(src, 0.0);
  preview->setPauseOnLoad(vs::pauseAfterFileLoad(false, wantPlay, waitSeek));
  if (path != *previewPath || preview->duration() <= 0.0) {
    if (pendingSeek)
      *pendingSeek = src;
    if (loadFile)
      loadFile(path);
  } else if (vs::followShouldIssueSeek(preview->position(), src, pending, exactSeek)) {
    if (pendingSeek)
      *pendingSeek = src;
    preview->seek(src);
  }
  if (wantPlay) {
    const double nowPending = pendingSeek ? *pendingSeek : -1.0;
    if (vs::pausePrimaryUntilPendingSeekLands(nowPending, preview->position()))
      preview->setPrimaryPaused(true);
    else
      preview->setPaused(false);
  }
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

void PreviewController::nudgeFrames(int frames, double fps) {
  if (!timeline)
    return;
  if (following)
    *following = true;
  if (sequencePlaying)
    *sequencePlaying = false;
  if (stopGapPlayback)
    stopGapPlayback();
  if (preview)
    preview->setPaused(true);
  const double next =
      vs::stepPlayheadByFrames(timeline->playhead(), frames, fps, 0.0, timeline->spanSeconds());
  timeline->setPlayhead(next);
}

void PreviewController::playPause() {
  const bool sequence = sequenceMode && *sequenceMode && timeline;
  if (!sequence) {
    if (preview)
      preview->togglePause();
    return;
  }

  const bool playing = sequencePlaying && *sequencePlaying;
  if (playing) {
    *sequencePlaying = false;
    if (stopGapPlayback)
      stopGapPlayback();
    if (preview)
      preview->setPaused(true);
    return;
  }

  if (sequencePlaying)
    *sequencePlaying = true;
  if (following)
    *following = true;
  const double span = timeline->spanSeconds();
  if (timeline->playhead() >= span - 0.03)
    timeline->setPlayhead(0.0);

  const vs::SequencePreviewPlan plan = previewPlan();
  if (plan.useTimelineClock) {
    if (startGapPlayback)
      startGapPlayback();
    follow();
    return;
  }
  follow();
  if (preview)
    preview->setPaused(false);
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
    const bool clock = previewPlan().useTimelineClock;
    if (clock) {
      if (pendingSeek && *pendingSeek >= 0.0) {
        if (vs::timelineClockDropsPendingSeek(*pendingSeek, s, dur))
          *pendingSeek = -1.0;
      }
      if (wantsSequencePlay && pendingSeek &&
          !vs::pausePrimaryUntilPendingSeekLands(*pendingSeek, s))
        preview->setPaused(false);
      if (wantsSequencePlay &&
          vs::gapPlaybackNeedsTimelineClock(true, isGapPlaybackActive && isGapPlaybackActive(),
                                            true) &&
          startGapPlayback) {
        startGapPlayback();
      }
      updateClocks();
      return;
    }
    if (pendingSeek && *pendingSeek >= 0.0) {
      if (vs::dropPendingSeek(*pendingSeek, dur, clock)) {
        *pendingSeek = -1.0;
        follow();
        updateClocks();
        return;
      }
      if (vs::pendingSeekBlocksClock(*pendingSeek, s, dur, clock))
        return;
      *pendingSeek = -1.0;
    }
    const TimelineClip *c = timeline->programClipAt(timeline->playhead());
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
          const double nextStart =
              vs::nextProgramClipStart(endT, timeline->clips(), timeline->tracks());
          const double nextT =
              vs::playheadAfterProgramClip(endT, nextStart, vs::sequenceProgramHoldSeconds());
          if (updatingPlayhead)
            *updatingPlayhead = true;
          timeline->setPlayhead(nextT);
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
      if (!vs::sourceTimeInClip(s, c->sourceIn, c->duration, speed)) {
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
      const TimelineClip *now = timeline->programClipAt(timeline->playhead());
      if (now && now->id != c->id)
        follow();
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
