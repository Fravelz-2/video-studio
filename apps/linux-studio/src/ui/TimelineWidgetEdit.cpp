#include "ui/TimelineWidget.h"
#include "ui/TimelineMediaCache.h"

#include <QUuid>
#include <algorithm>
#include <cmath>

void TimelineWidget::setWorkArea(double a, double b) {
  m_workA = qMin(a, b);
  m_workB = qMax(a, b);
  updateScrollRange();
  update();
  emit workAreaChanged();
}

void TimelineWidget::clearWorkArea() {
  pushUndo();
  m_workA = 0;
  m_workB = -1;
  updateScrollRange();
  update();
  emit editStateChanged();
  emit workAreaChanged();
}

void TimelineWidget::clearExportRange() { clearWorkArea(); }

void TimelineWidget::createDefaultWorkArea() {
  const double span = spanSeconds();
  double dur = qMin(m_minSpanSeconds, qMax(1.0, span));
  double in = m_playhead;
  double out = qMin(span, in + dur);
  if (out - in < 0.5) {
    in = qMax(0.0, span - dur);
    out = span;
  }
  setWorkArea(in, out);
}

void TimelineWidget::previewWorkArea(double a, double b) {
  m_workA = qMin(a, b);
  m_workB = qMax(a, b);
  update();
  emit viewChanged();
}

void TimelineWidget::commitWorkArea() {
  if (m_workB - m_workA < 0.04) {
    m_workA = 0;
    m_workB = -1;
  }
  updateScrollRange();
  update();
  emit workAreaChanged();
}

void TimelineWidget::markWorkIn() {
  pushUndo();
  m_workA = m_playhead;
  if (m_workB >= 0 && m_workB <= m_workA)
    m_workB = m_workA + 0.1;
  update();
  emit editStateChanged();
  emit workAreaChanged();
}

void TimelineWidget::markWorkOut() {
  pushUndo();
  m_workB = m_playhead;
  if (m_workB <= m_workA)
    std::swap(m_workA, m_workB);
  update();
  emit editStateChanged();
  emit workAreaChanged();
}

void TimelineWidget::applyRazor(double seconds, int track) {
  if (trackLocked(track))
    return;
  QString hitId;
  for (const TimelineClip &c : m_clips) {
    if (c.track == track && seconds > c.start && seconds < c.start + c.duration) {
      hitId = c.id;
      break;
    }
  }
  if (hitId.isEmpty())
    return;
  if (clipOrLinkLocked(hitId))
    return;
  pushUndo();
  QString linkedId;
  for (const TimelineClip &c : m_clips) {
    if (c.id == hitId) {
      linkedId = c.linkedId;
      break;
    }
  }
  QString newRightA = QUuid::createUuid().toString(QUuid::WithoutBraces);
  QString newRightB = QUuid::createUuid().toString(QUuid::WithoutBraces);
  QVector<TimelineClip> next;
  for (TimelineClip c : m_clips) {
    const bool splitThis =
        c.id == hitId || (!linkedId.isEmpty() && (c.id == linkedId || c.linkedId == hitId));
    if (!splitThis || seconds <= c.start || seconds >= c.start + c.duration) {
      next.push_back(c);
      continue;
    }
    const double splitOffset = seconds - c.start;
    TimelineClip a = c;
    TimelineClip b = c;
    const bool isHit = c.id == hitId;
    b.id = isHit ? newRightA : newRightB;
    b.linkedId = linkedId.isEmpty() ? QString() : (isHit ? newRightB : newRightA);
    a.duration = splitOffset;
    b.start = seconds;
    b.sourceIn = c.sourceIn + splitOffset;
    b.duration = c.start + c.duration - seconds;
    if (a.duration > 0.01)
      next.push_back(a);
    if (b.duration > 0.01)
      next.push_back(b);
  }
  m_clips = next;
  update();
  emit clipsChanged();
}

void TimelineWidget::pushUndo() {
  m_undo.push_back(snapshot());
  if (m_undo.size() > 32)
    m_undo.removeFirst();
  m_redo.clear();
  emit editStateChanged();
}

TimelineEditSnapshot TimelineWidget::snapshot() const {
  TimelineEditSnapshot s;
  s.clips = m_clips;
  s.tracks = m_tracks;
  s.markers = m_markers;
  s.workA = m_workA;
  s.workB = m_workB;
  return s;
}

void TimelineWidget::applySnapshot(const TimelineEditSnapshot &snap) {
  m_clips = snap.clips;
  m_tracks = snap.tracks;
  m_markers = snap.markers;
  m_workA = snap.workA;
  m_workB = snap.workB;
  m_playhead = clampToSpan(m_playhead);
  setMinimumHeight(preferredHeight());
  updateScrollRange();
  update();
  emit clipsChanged();
  emit tracksChanged();
  emit markersChanged();
}

void TimelineWidget::clearEditHistory() {
  m_undo.clear();
  m_redo.clear();
  emit editStateChanged();
}

void TimelineWidget::undo() {
  if (m_undo.isEmpty())
    return;
  m_redo.push_back(snapshot());
  applySnapshot(m_undo.takeLast());
  emit editStateChanged();
}

void TimelineWidget::redo() {
  if (m_redo.isEmpty())
    return;
  m_undo.push_back(snapshot());
  applySnapshot(m_redo.takeLast());
  emit editStateChanged();
}

void TimelineWidget::trimClipEdges(const QString &id, double newStart, double newDuration) {
  for (TimelineClip &c : m_clips) {
    if (c.id == id) {
      c.start = qMax(0.0, newStart);
      c.duration = qMax(0.05, newDuration);
      emit clipTrimmed(c.id, c.start, c.duration);
      emit clipsChanged();
      update();
      return;
    }
  }
}

void TimelineWidget::splitAtPlayhead() {
  if (m_clips.isEmpty())
    return;
  int track = 0;
  if (!m_selectedId.isEmpty()) {
    for (const TimelineClip &c : m_clips) {
      if (c.id == m_selectedId) {
        track = c.track;
        break;
      }
    }
  }
  applyRazor(m_playhead, track);
}

void TimelineWidget::rippleDeleteSelected() {
  if (m_selectedId.isEmpty())
    return;
  if (clipOrLinkLocked(m_selectedId))
    return;
  double removedStart = 0;
  double removedDur = 0;
  QSet<int> shiftTracks;
  QString linked;
  bool found = false;
  for (const TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    found = true;
    removedStart = c.start;
    removedDur = c.duration;
    shiftTracks.insert(c.track);
    linked = c.linkedId;
    break;
  }
  if (!found)
    return;
  QStringList dropIds{m_selectedId};
  if (!linked.isEmpty())
    dropIds.append(linked);
  for (const TimelineClip &c : m_clips) {
    if (c.id == linked || (!linked.isEmpty() && c.linkedId == m_selectedId)) {
      shiftTracks.insert(c.track);
      if (!dropIds.contains(c.id))
        dropIds.append(c.id);
    }
  }
  pushUndo();
  QVector<TimelineClip> next;
  for (const TimelineClip &c : m_clips) {
    if (dropIds.contains(c.id))
      continue;
    next.push_back(c);
  }
  for (TimelineClip &c : next) {
    if (shiftTracks.contains(c.track) && c.start > removedStart + 0.001)
      c.start = qMax(0.0, c.start - removedDur);
  }
  m_clips = next;
  m_selectedId.clear();
  update();
  emit clipsChanged();
}

void TimelineWidget::linkSelected() {
  if (m_selectedId.isEmpty())
    return;
  if (clipOrLinkLocked(m_selectedId))
    return;
  const TimelineClip *sel = nullptr;
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_selectedId) {
      sel = &c;
      break;
    }
  }
  if (!sel || !sel->linkedId.isEmpty())
    return;
  const bool selVideo = isVideoTrack(sel->track);
  QString partner;
  double best = 1e9;
  for (const TimelineClip &o : m_clips) {
    if (o.id == sel->id || !o.linkedId.isEmpty())
      continue;
    if (isVideoTrack(o.track) == selVideo)
      continue;
    const double overlap = qMin(sel->start + sel->duration, o.start + o.duration) -
                           qMax(sel->start, o.start);
    const double startDelta = qAbs(o.start - sel->start);
    if (overlap < 0.05 && startDelta > 0.12)
      continue;
    if (startDelta < best) {
      best = startDelta;
      partner = o.id;
    }
  }
  if (partner.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id == m_selectedId)
      c.linkedId = partner;
    else if (c.id == partner)
      c.linkedId = m_selectedId;
  }
  update();
  emit clipsChanged();
}

void TimelineWidget::unlinkSelected() {
  if (m_selectedId.isEmpty())
    return;
  if (clipOrLinkLocked(m_selectedId))
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id == m_selectedId) {
      if (!c.linkedId.isEmpty()) {
        for (TimelineClip &o : m_clips) {
          if (o.id == c.linkedId)
            o.linkedId.clear();
        }
      }
      c.linkedId.clear();
      break;
    }
  }
  update();
  emit clipsChanged();
}

QStringList TimelineWidget::selectedClipEffects() const {
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_selectedId)
      return c.effects;
  }
  return {};
}

void TimelineWidget::toggleClipEffect(const QString &effect, bool on) {
  if (m_selectedId.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    if (on) {
      if (!c.effects.contains(effect))
        c.effects.append(effect);
    } else {
      c.effects.removeAll(effect);
    }
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipTransition(const QString &effect) {
  if (m_selectedId.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    c.effects.removeAll(QStringLiteral("fade"));
    c.effects.removeAll(QStringLiteral("slide"));
    c.effects.removeAll(QStringLiteral("fadeblack"));
    c.effects.removeAll(QStringLiteral("wipe"));
    if (!effect.isEmpty())
      c.effects.append(effect);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipSpeed(double speed) {
  if (m_selectedId.isEmpty())
    return;
  const double s = qBound(0.5, speed, 2.0);
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    const double old = c.speed > 0.01 ? c.speed : 1.0;
    if (qAbs(old - s) < 1e-6)
      return;
    pushUndo();
    // Keep source span fixed; timeline duration scales with 1/speed.
    const double sourceSpan = c.duration * old;
    c.speed = s;
    c.duration = qMax(0.05, sourceSpan / s);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipMask(const ClipMask &mask, bool recordUndo) {
  if (m_selectedId.isEmpty())
    return;
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    if (recordUndo)
      pushUndo();
    c.mask = mask;
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipSpherical(const ClipSpherical &sph, bool recordUndo) {
  if (m_selectedId.isEmpty())
    return;
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    if (recordUndo)
      pushUndo();
    c.spherical = sph;
    break;
  }
  emit clipsChanged();
  update();
}

ClipMask TimelineWidget::selectedClipMask() const {
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_selectedId)
      return c.mask;
  }
  return {};
}

ClipSpherical TimelineWidget::selectedClipSpherical() const {
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_selectedId)
      return c.spherical;
  }
  return {};
}

