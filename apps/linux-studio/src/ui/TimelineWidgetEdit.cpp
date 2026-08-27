#include "ui/TimelineWidget.h"
#include "ui/EffectCatalog.h"
#include "ui/KeyframeMath.h"
#include "ui/TimelineMediaCache.h"

#include <QHash>
#include <QUuid>
#include <algorithm>
#include <cmath>

void TimelineWidget::emitSelectionChanged() {
  emit selectedClipChanged(m_selectedId);
  update();
}

bool TimelineWidget::isClipSelected(const QString &id) const {
  return !id.isEmpty() && (id == m_selectedId || m_selectedIds.contains(id));
}

QStringList TimelineWidget::selectedClipIds() const {
  QStringList out;
  for (const QString &id : m_selectedIds)
    out.append(id);
  if (!m_selectedId.isEmpty() && !out.contains(m_selectedId))
    out.prepend(m_selectedId);
  return out;
}

void TimelineWidget::clearSelection() {
  m_selectedIds.clear();
  m_selectedId.clear();
  emitSelectionChanged();
}

void TimelineWidget::setSelectedClipIds(const QStringList &ids, const QString &primary) {
  m_selectedIds.clear();
  for (const QString &id : ids) {
    if (!id.isEmpty())
      m_selectedIds.insert(id);
  }
  if (!primary.isEmpty() && m_selectedIds.contains(primary))
    m_selectedId = primary;
  else if (!m_selectedIds.isEmpty())
    m_selectedId = *m_selectedIds.constBegin();
  else
    m_selectedId.clear();
  emitSelectionChanged();
}

void TimelineWidget::selectClip(const QString &id, Qt::KeyboardModifiers mods) {
  if (id.isEmpty()) {
    clearSelection();
    return;
  }
  if (mods & Qt::ControlModifier) {
    if (m_selectedIds.contains(id)) {
      m_selectedIds.remove(id);
      if (m_selectedId == id)
        m_selectedId = m_selectedIds.isEmpty() ? QString() : *m_selectedIds.constBegin();
    } else {
      m_selectedIds.insert(id);
      m_selectedId = id;
    }
    emitSelectionChanged();
    return;
  }
  if (mods & Qt::ShiftModifier) {
    const TimelineClip *anchor = nullptr;
    const TimelineClip *hit = nullptr;
    for (const TimelineClip &c : m_clips) {
      if (c.id == m_selectedId)
        anchor = &c;
      if (c.id == id)
        hit = &c;
    }
    if (!hit) {
      emitSelectionChanged();
      return;
    }
    if (!anchor)
      anchor = hit;
    if (anchor->track == hit->track) {
      const double t0 = qMin(anchor->start, hit->start);
      const double t1 = qMax(anchor->start + anchor->duration, hit->start + hit->duration);
      m_selectedIds.clear();
      for (const TimelineClip &c : m_clips) {
        if (c.track != hit->track)
          continue;
        if (c.start + c.duration > t0 - 0.001 && c.start < t1 + 0.001)
          m_selectedIds.insert(c.id);
      }
      m_selectedId = id;
    } else {
      m_selectedIds.clear();
      m_selectedIds.insert(id);
      m_selectedId = id;
    }
    emitSelectionChanged();
    return;
  }
  m_selectedIds.clear();
  m_selectedIds.insert(id);
  m_selectedId = id;
  emitSelectionChanged();
}

QSet<QString> TimelineWidget::expandSelectionWithLinks(const QSet<QString> &ids) const {
  QSet<QString> out = ids;
  bool grew = true;
  while (grew) {
    grew = false;
    for (const TimelineClip &c : m_clips) {
      if (!out.contains(c.id) || c.linkedId.isEmpty() || out.contains(c.linkedId))
        continue;
      out.insert(c.linkedId);
      grew = true;
    }
  }
  return out;
}

QVector<TimelineClip> TimelineWidget::cloneClipsRemapped(const QVector<TimelineClip> &src,
                                                         double timeDelta) const {
  QHash<QString, QString> idMap;
  for (const TimelineClip &c : src)
    idMap.insert(c.id, QUuid::createUuid().toString(QUuid::WithoutBraces));
  QVector<TimelineClip> out;
  out.reserve(src.size());
  for (TimelineClip c : src) {
    const QString oldId = c.id;
    c.id = idMap.value(oldId);
    if (!c.linkedId.isEmpty() && idMap.contains(c.linkedId))
      c.linkedId = idMap.value(c.linkedId);
    else
      c.linkedId.clear();
    c.start = qMax(0.0, c.start + timeDelta);
    out.push_back(c);
  }
  return out;
}

void TimelineWidget::copySelected() {
  QSet<QString> ids = m_selectedIds;
  if (!m_selectedId.isEmpty())
    ids.insert(m_selectedId);
  ids = expandSelectionWithLinks(ids);
  m_clipboard.clear();
  for (const TimelineClip &c : m_clips) {
    if (ids.contains(c.id))
      m_clipboard.push_back(c);
  }
}

void TimelineWidget::duplicateSelected() {
  QSet<QString> ids = m_selectedIds;
  if (!m_selectedId.isEmpty())
    ids.insert(m_selectedId);
  ids = expandSelectionWithLinks(ids);
  if (ids.isEmpty())
    return;
  for (const QString &id : ids) {
    if (clipOrLinkLocked(id))
      return;
  }
  QVector<TimelineClip> src;
  for (const TimelineClip &c : m_clips) {
    if (ids.contains(c.id))
      src.push_back(c);
  }
  if (src.isEmpty())
    return;
  pushUndo();
  QVector<TimelineClip> clones = cloneClipsRemapped(src, 0.1);
  for (const TimelineClip &c : clones)
    m_clips.push_back(c);
  std::stable_sort(clones.begin(), clones.end(),
                   [this](const TimelineClip &a, const TimelineClip &b) {
                     const bool av = isVideoTrack(a.track);
                     const bool bv = isVideoTrack(b.track);
                     if (av != bv)
                       return av;
                     return a.start < b.start;
                   });
  QSet<QString> resolved;
  QSet<QString> newIds;
  QString newPrimary;
  for (const TimelineClip &proto : clones) {
    newIds.insert(proto.id);
    if (newPrimary.isEmpty())
      newPrimary = proto.id;
    if (resolved.contains(proto.id))
      continue;
    double prefStart = proto.start;
    int prefTrack = proto.track;
    for (const TimelineClip &c : m_clips) {
      if (c.id == proto.id) {
        prefStart = c.start;
        prefTrack = c.track;
        break;
      }
    }
    applyLaneResolve(proto.id, prefTrack, prefStart);
    resolved.insert(proto.id);
    for (const TimelineClip &c : m_clips) {
      if (c.id == proto.id && !c.linkedId.isEmpty())
        resolved.insert(c.linkedId);
    }
  }
  m_selectedIds = newIds;
  m_selectedId = newPrimary;
  emitSelectionChanged();
  emit clipsChanged();
}

bool TimelineWidget::pasteAtPlayhead() {
  if (m_clipboard.isEmpty())
    return false;
  for (const TimelineClip &c : m_clipboard) {
    if (trackLocked(c.track))
      return false;
  }
  double minStart = m_clipboard.first().start;
  for (const TimelineClip &c : m_clipboard)
    minStart = qMin(minStart, c.start);
  const double delta = m_playhead - minStart;
  pushUndo();
  QVector<TimelineClip> clones = cloneClipsRemapped(m_clipboard, delta);
  for (const TimelineClip &c : clones)
    m_clips.push_back(c);
  std::stable_sort(clones.begin(), clones.end(),
                   [this](const TimelineClip &a, const TimelineClip &b) {
                     const bool av = isVideoTrack(a.track);
                     const bool bv = isVideoTrack(b.track);
                     if (av != bv)
                       return av;
                     return a.start < b.start;
                   });
  QSet<QString> resolved;
  QSet<QString> newIds;
  QString newPrimary;
  for (const TimelineClip &proto : clones) {
    newIds.insert(proto.id);
    if (newPrimary.isEmpty())
      newPrimary = proto.id;
    if (resolved.contains(proto.id))
      continue;
    double prefStart = proto.start;
    int prefTrack = proto.track;
    for (const TimelineClip &c : m_clips) {
      if (c.id == proto.id) {
        prefStart = c.start;
        prefTrack = c.track;
        break;
      }
    }
    applyLaneResolve(proto.id, prefTrack, prefStart);
    resolved.insert(proto.id);
    for (const TimelineClip &c : m_clips) {
      if (c.id == proto.id && !c.linkedId.isEmpty())
        resolved.insert(c.linkedId);
    }
  }
  m_selectedIds = newIds;
  m_selectedId = newPrimary;
  emitSelectionChanged();
  emit clipsChanged();
  return true;
}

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
    vs::remapClipKeyframesOnTrim(a, 0.0, a.duration);
    b.start = seconds;
    b.sourceIn = c.sourceIn + splitOffset;
    b.duration = c.start + c.duration - seconds;
    vs::remapClipKeyframesOnTrim(b, splitOffset, b.duration);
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
  setMinimumHeight(minimumUsefulHeight());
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
      const double deltaStart = qMax(0.0, newStart) - c.start;
      c.start = qMax(0.0, newStart);
      c.duration = qMax(0.05, newDuration);
      vs::remapClipKeyframesOnTrim(c, deltaStart, c.duration);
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

void TimelineWidget::rippleDeleteSelected() { removeSelectedClips(true); }

void TimelineWidget::liftDeleteSelected() { removeSelectedClips(false); }

void TimelineWidget::removeSelectedClips(bool ripple) {
  QSet<QString> ids = m_selectedIds;
  if (!m_selectedId.isEmpty())
    ids.insert(m_selectedId);
  ids = expandSelectionWithLinks(ids);
  if (ids.isEmpty())
    return;
  for (const QString &id : ids) {
    if (clipOrLinkLocked(id))
      return;
  }
  QHash<int, QVector<QPair<double, double>>> removedByTrack;
  QVector<TimelineClip> next;
  next.reserve(m_clips.size());
  for (const TimelineClip &c : m_clips) {
    if (ids.contains(c.id)) {
      removedByTrack[c.track].append(qMakePair(c.start, c.duration));
      continue;
    }
    next.push_back(c);
  }
  if (next.size() == m_clips.size())
    return;
  pushUndo();
  if (ripple) {
    for (TimelineClip &c : next) {
      double shift = 0;
      for (const auto &rd : removedByTrack.value(c.track)) {
        if (rd.first < c.start - 0.001)
          shift += rd.second;
      }
      if (shift > 0.0)
        c.start = qMax(0.0, c.start - shift);
    }
  }
  m_clips = next;
  m_selectedIds.clear();
  m_selectedId.clear();
  emitSelectionChanged();
  emit clipsChanged();
  update();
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
    const double overlap =
        qMin(sel->start + sel->duration, o.start + o.duration) - qMax(sel->start, o.start);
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

TimelineClip TimelineWidget::selectedClip() const {
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_selectedId)
      return c;
  }
  return {};
}

ClipTransform TimelineWidget::selectedClipTransform() const { return selectedClip().transform; }

QVector<ClipFilter> TimelineWidget::selectedClipFilters() const {
  TimelineClip c = selectedClip();
  vs::migrateLegacyEffects(c);
  return c.filters;
}

ClipTransition TimelineWidget::selectedClipTransition() const {
  TimelineClip c = selectedClip();
  vs::migrateLegacyEffects(c);
  return c.transition;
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
    vs::migrateLegacyEffects(c);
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
    vs::migrateLegacyEffects(c);
    c.transition.id = effect;
    if (c.transition.duration <= 0)
      c.transition.duration = vs::kDefaultTransitionDur;
    vs::syncEffectsFromTransition(c);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipTransitionDuration(double seconds) {
  if (m_selectedId.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    vs::migrateLegacyEffects(c);
    c.transition.duration = vs::clampTransitionDuration(seconds);
    vs::syncEffectsFromTransition(c);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipFilters(const QVector<ClipFilter> &filters) {
  if (m_selectedId.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    vs::migrateLegacyEffects(c);
    c.filters = filters;
    vs::syncEffectsFromTransition(c);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::setSelectedClipTransform(const ClipTransform &xf, bool recordUndo) {
  if (m_selectedId.isEmpty())
    return;
  if (recordUndo)
    pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    c.transform = xf;
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::upsertSelectedKeyframe(const QString &property, double tLocal, double value) {
  if (m_selectedId.isEmpty() || property.isEmpty())
    return;
  pushUndo();
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    KeyframeTrack *tr = vs::findTrackMut(c.keyframes, property);
    if (!tr) {
      KeyframeTrack neu;
      neu.property = property;
      c.keyframes.push_back(neu);
      tr = &c.keyframes.last();
    }
    vs::upsertKeyframe(*tr, tLocal, value);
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

void TimelineWidget::setSelectedClipAudio(double volume, double fadeIn, double fadeOut) {
  if (m_selectedId.isEmpty())
    return;
  const double vol = qBound(0.0, volume, 1.5);
  const double fin = qMax(0.0, fadeIn);
  const double fout = qMax(0.0, fadeOut);
  for (TimelineClip &c : m_clips) {
    if (c.id != m_selectedId)
      continue;
    if (qAbs(c.volume - vol) < 1e-4 && qAbs(c.fadeIn - fin) < 1e-4 && qAbs(c.fadeOut - fout) < 1e-4)
      return;
    pushUndo();
    c.volume = vol;
    c.fadeIn = fin;
    c.fadeOut = fout;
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
