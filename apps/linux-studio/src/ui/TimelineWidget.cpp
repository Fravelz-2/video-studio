#include "ui/TimelineWidget.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineSpan.h"
#include "ui/Theme.h"
#include "ui/IconHelper.h"
#include "engine/EngineBridge.h"

#include <QContextMenuEvent>
#include <QInputDialog>
#include <QKeyEvent>
#include <QLineEdit>
#include <QMenu>
#include <QMouseEvent>
#include <QPainter>
#include <QPainterPath>
#include <QPolygon>
#include <QWheelEvent>
#include <QEvent>
#include <QDragEnterEvent>
#include <QDragLeaveEvent>
#include <QDragMoveEvent>
#include <QDropEvent>
#include <QHash>
#include <QMimeData>
#include <QProcess>
#include <QSet>
#include <QtMath>
#include <algorithm>
#include <cmath>
#include <QUuid>
#include <QFileInfo>
#include <QScrollBar>
#include <QResizeEvent>
#include <QSignalBlocker>
#include <QStyleOption>
#include <QToolTip>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(preferredHeight());
  setMouseTracking(true);
  setFocusPolicy(Qt::StrongFocus);
  setAcceptDrops(true);
  setAccessibleName(QStringLiteral("Línea de tiempo"));
  m_tracks = {
      {0, QStringLiteral("video"), false, false},
      {2, QStringLiteral("audio"), false, false},
  };
  m_hScroll = new QScrollBar(Qt::Horizontal, this);
  connect(m_hScroll, &QScrollBar::valueChanged, this, [this](int v) {
    m_scroll = v;
    update();
    emit viewChanged();
  });
  m_media = new TimelineMediaCache(this);
  connect(m_media, &TimelineMediaCache::mediaReady, this, qOverload<>(&QWidget::update));
  connect(this, &TimelineWidget::clipTrimmed, this,
          [this](const QString &id, double /*start*/, double /*duration*/) {
            for (const TimelineClip &c : m_clips) {
              if (c.id == id) {
                invalidateMediaForClip(c);
                refreshVisibleMediaPreviews();
                break;
              }
            }
          });
}

QString TimelineWidget::clipDecodePath(const TimelineClip &c) {
  if (!c.masterPath.isEmpty() && QFileInfo::exists(c.masterPath))
    return c.masterPath;
  return c.path;
}

void TimelineWidget::invalidateMediaForClip(const TimelineClip &c) {
  if (!m_media)
    return;
  const QString decode = clipDecodePath(c);
  m_media->invalidateFilmstrip(decode, c.sourceIn, c.duration);
  m_media->invalidatePath(decode);
  if (decode != c.path) {
    m_media->invalidateFilmstrip(c.path, c.sourceIn, c.duration);
    m_media->invalidatePath(c.path);
  }
  if (!c.masterPath.isEmpty() && c.masterPath != decode)
    m_media->invalidatePath(c.masterPath);
}

void TimelineWidget::refreshVisibleMediaPreviews() {
  requestVisibleFilmstrips();
  update();
}

void TimelineWidget::setTracks(const QVector<TimelineTrack> &tracks) {
  QVector<TimelineTrack> next;
  bool hasVideo = false;
  bool hasAudio = false;
  for (const TimelineTrack &t : tracks) {
    if (t.type != QLatin1String("video") && t.type != QLatin1String("audio"))
      continue;
    next.push_back(t);
    if (t.type == QLatin1String("video"))
      hasVideo = true;
    else
      hasAudio = true;
  }
  if (!hasVideo)
    next.prepend({0, QStringLiteral("video"), false, false});
  if (!hasAudio)
    next.push_back({2, QStringLiteral("audio"), false, false});
  std::sort(next.begin(), next.end(), [](const TimelineTrack &a, const TimelineTrack &b) {
    const int ar = a.type == QLatin1String("video") ? 0 : 1;
    const int br = b.type == QLatin1String("video") ? 0 : 1;
    if (ar != br)
      return ar < br;
    return a.id < b.id;
  });
  m_tracks = next;
  setMinimumHeight(preferredHeight());
  update();
}

int TimelineWidget::nextTrackId() const {
  int id = 2;
  for (const TimelineTrack &t : m_tracks)
    id = qMax(id, t.id);
  return id + 1;
}

int TimelineWidget::preferredHeight() const {
  return vs::theme::rulerH + qMax(2, m_tracks.size()) * vs::theme::trackRowH + 48;
}

int TimelineWidget::trackCountOfType(const QString &type) const {
  int n = 0;
  for (const TimelineTrack &t : m_tracks) {
    if (t.type == type)
      ++n;
  }
  return n;
}

QString TimelineWidget::trackType(int trackId) const {
  for (const TimelineTrack &t : m_tracks) {
    if (t.id == trackId)
      return t.type;
  }
  return trackId == 0 ? QStringLiteral("video") : QStringLiteral("audio");
}

bool TimelineWidget::isVideoTrack(int trackId) const {
  return trackType(trackId) == QLatin1String("video");
}

void TimelineWidget::addTrack(const QString &type) {
  addTrackInternal(type, true);
}

void TimelineWidget::addTrackInternal(const QString &type, bool undo) {
  if (type != QLatin1String("video") && type != QLatin1String("audio"))
    return;
  if (trackCountOfType(type) >= kMaxTracksPerType)
    return;
  if (undo)
    pushUndo();
  TimelineTrack t;
  t.id = nextTrackId();
  t.type = type;
  QVector<TimelineTrack> next = m_tracks;
  next.push_back(t);
  setTracks(next);
  emit tracksChanged();
}

QVector<TimelineInterval> TimelineWidget::intervalsExcept(const QString &id) const {
  QVector<TimelineInterval> out;
  for (const TimelineClip &c : m_clips) {
    if (c.id == id)
      continue;
    out.push_back({c.id, c.track, c.start, c.duration});
  }
  return out;
}

QVector<TimelineTrackRef> TimelineWidget::trackRefs() const {
  QVector<TimelineTrackRef> out;
  for (const TimelineTrack &t : m_tracks)
    out.push_back({t.id, t.type, t.locked});
  return out;
}

void TimelineWidget::applyLaneResolve(const QString &clipId, int preferredTrack, double start) {
  int clipIndex = -1;
  for (int i = 0; i < m_clips.size(); ++i) {
    if (m_clips[i].id == clipId) {
      clipIndex = i;
      break;
    }
  }
  if (clipIndex < 0)
    return;
  const TimelineClip clipBeforeResolve = m_clips.at(clipIndex);
  const int requestedTrack = preferredTrack >= 0 ? preferredTrack : clipBeforeResolve.track;
  const QString ty = trackType(requestedTrack);
  TimelineInterval incoming{clipBeforeResolve.id, clipBeforeResolve.track, start,
                            clipBeforeResolve.duration};
  const LaneResolve r = resolveLane(incoming, intervalsExcept(clipBeforeResolve.id), trackRefs(), ty,
                                    requestedTrack,
                                    kMaxTracksPerType, nextTrackId());
  if (r.trackId < 0)
    return;
  if (r.createdTrack)
    addTrackInternal(ty, false);
  m_clips[clipIndex].track = r.trackId;
  m_clips[clipIndex].start = r.start;
  if (!clipBeforeResolve.linkedId.isEmpty()) {
    for (int i = 0; i < m_clips.size(); ++i) {
      if (m_clips[i].id != clipBeforeResolve.linkedId)
        continue;
      const TimelineClip linkedBeforeResolve = m_clips.at(i);
      TimelineInterval ain{linkedBeforeResolve.id, linkedBeforeResolve.track, r.start,
                           linkedBeforeResolve.duration};
      const LaneResolve ar =
          resolveLane(ain, intervalsExcept(linkedBeforeResolve.id), trackRefs(),
                      trackType(linkedBeforeResolve.track), linkedBeforeResolve.track,
                      kMaxTracksPerType, nextTrackId());
      if (ar.trackId < 0)
        break;
      if (ar.createdTrack)
        addTrackInternal(trackType(linkedBeforeResolve.track), false);
      m_clips[i].track = ar.trackId;
      m_clips[i].start = ar.start;
      break;
    }
  }
  update();
  emit clipsChanged();
}

bool TimelineWidget::removeTrack(int trackId) {
  if (trackId == 0 || trackId == 2)
    return false;
  const QString ty = trackType(trackId);
  if (trackCountOfType(ty) <= 1)
    return false;
  QVector<TimelineTrack> next;
  for (const TimelineTrack &t : m_tracks) {
    if (t.id != trackId)
      next.push_back(t);
  }
  if (next.size() == m_tracks.size())
    return false;
  pushUndo();
  QVector<TimelineClip> kept;
  for (const TimelineClip &c : m_clips) {
    if (c.track != trackId)
      kept.push_back(c);
  }
  m_clips = kept;
  setTracks(next);
  emit clipsChanged();
  emit tracksChanged();
  return true;
}

void TimelineWidget::setClips(const QVector<TimelineClip> &clips) {
  m_clips = clips;
  if (m_clips.isEmpty())
    m_playhead = 0;
  else
    m_playhead = clampToSpan(m_playhead);
  updateScrollRange();
  requestVisibleFilmstrips();
  update();
  emit clipsChanged();
}

void TimelineWidget::requestVisibleFilmstrips() {
  if (!m_media || m_dragMode != DragMode::None)
    return;
  for (const TimelineClip &c : m_clips) {
    if (!isVideoTrack(c.track))
      continue;
    const int x = timeToX(c.start);
    const int xEnd = timeToX(c.start + c.duration);
    if (xEnd < vs::theme::trackLabelW || x > width())
      continue;
    const int w = qMax(4, xEnd - x);
    const int tiles =
        qBound(1, (w + vs::theme::filmstripTileW - 1) / vs::theme::filmstripTileW, 24);
    m_media->requestFilmstrip(clipDecodePath(c), c.sourceIn, c.duration, tiles);
  }
}

void TimelineWidget::setPlayhead(double seconds) {
  const int oldX = timeToX(m_playhead);
  m_playhead = clampToSpan(seconds);
  if (oldX == timeToX(m_playhead))
    return;
  update();
}

void TimelineWidget::setPixelsPerSecond(double pps) {
  m_pps = qBound(5.0, pps, 400.0);
  updateScrollRange();
  update();
  emit viewChanged();
}

void TimelineWidget::addMarker(double t, const QString &label) {
  for (const TimelineMarker &existing : m_markers) {
    if (qAbs(existing.time - t) < 0.04)
      return;
  }
  pushUndo();
  TimelineMarker m;
  m.time = qMax(0.0, t);
  m.label = label.isEmpty() ? QStringLiteral("M") : label;
  m_markers.push_back(m);
  m_playhead = clampToSpan(m_playhead);
  updateScrollRange();
  update();
  emit markersChanged();
}

void TimelineWidget::setMarkers(const QVector<TimelineMarker> &markers) {
  m_markers = markers;
  m_playhead = clampToSpan(m_playhead);
  updateScrollRange();
  update();
}

void TimelineWidget::removeMarkerAt(int index) {
  if (index < 0 || index >= m_markers.size())
    return;
  pushUndo();
  m_markers.removeAt(index);
  m_playhead = clampToSpan(m_playhead);
  updateScrollRange();
  update();
  emit markersChanged();
}

void TimelineWidget::renameMarkerAt(int index, const QString &label) {
  if (index < 0 || index >= m_markers.size())
    return;
  m_markers[index].label = label.isEmpty() ? QStringLiteral("M") : label;
  update();
  emit markersChanged();
}

int TimelineWidget::nextMarkerIndex(double from) const {
  int best = -1;
  double bestT = 0;
  for (int i = 0; i < m_markers.size(); ++i) {
    if (m_markers[i].time > from + 0.04 && (best < 0 || m_markers[i].time < bestT)) {
      best = i;
      bestT = m_markers[i].time;
    }
  }
  return best;
}

int TimelineWidget::prevMarkerIndex(double from) const {
  int best = -1;
  double bestT = 0;
  for (int i = 0; i < m_markers.size(); ++i) {
    if (m_markers[i].time < from - 0.04 && (best < 0 || m_markers[i].time > bestT)) {
      best = i;
      bestT = m_markers[i].time;
    }
  }
  return best;
}

bool TimelineWidget::trackMuted(int trackId) const {
  for (const TimelineTrack &t : m_tracks) {
    if (t.id == trackId)
      return t.muted;
  }
  return false;
}

bool TimelineWidget::trackLocked(int trackId) const {
  for (const TimelineTrack &t : m_tracks) {
    if (t.id == trackId)
      return t.locked;
  }
  return false;
}

void TimelineWidget::toggleTrackMuted(int trackId) {
  for (TimelineTrack &t : m_tracks) {
    if (t.id != trackId)
      continue;
    pushUndo();
    t.muted = !t.muted;
    update();
    emit tracksChanged();
    emit editStateChanged();
    return;
  }
}

void TimelineWidget::toggleTrackLocked(int trackId) {
  for (TimelineTrack &t : m_tracks) {
    if (t.id != trackId)
      continue;
    pushUndo();
    t.locked = !t.locked;
    update();
    emit tracksChanged();
    emit editStateChanged();
    return;
  }
}

QRect TimelineWidget::muteBtnRect(int row) const {
  const int y = vs::theme::rulerH + row * vs::theme::trackRowH;
  const int btn = vs::theme::trackHeaderBtn;
  const int x = vs::theme::trackLabelW - 8 - btn - 4 - btn;
  return QRect(x, y + (vs::theme::trackRowH - btn) / 2, btn, btn);
}

QRect TimelineWidget::lockBtnRect(int row) const {
  const int y = vs::theme::rulerH + row * vs::theme::trackRowH;
  const int btn = vs::theme::trackHeaderBtn;
  const int x = vs::theme::trackLabelW - 8 - btn;
  return QRect(x, y + (vs::theme::trackRowH - btn) / 2, btn, btn);
}

int TimelineWidget::addButtonsY() const {
  const int scrollH = m_hScroll ? qMax(12, m_hScroll->sizeHint().height()) : 14;
  int y = vs::theme::rulerH + m_tracks.size() * vs::theme::trackRowH + 4;
  const int maxY = height() - scrollH - 26;
  if (maxY >= vs::theme::rulerH + 4)
    y = qMin(y, maxY);
  return y;
}

QRect TimelineWidget::addVideoTrackRect() const {
  const int y = addButtonsY();
  const int w = (vs::theme::trackLabelW - 16) / 2;
  return QRect(8, y, w - 2, 22);
}

QRect TimelineWidget::addAudioTrackRect() const {
  const int y = addButtonsY();
  const int w = (vs::theme::trackLabelW - 16) / 2;
  return QRect(8 + w + 2, y, w - 2, 22);
}

int TimelineWidget::headerRowAtY(int y) const {
  const int header = vs::theme::rulerH;
  if (y < header)
    return -1;
  const int row = (y - header) / vs::theme::trackRowH;
  if (row < 0 || row >= m_tracks.size())
    return -1;
  return row;
}

int TimelineWidget::markerIndexAt(const QPoint &pos) const {
  if (pos.x() < vs::theme::trackLabelW)
    return -1;
  if (pos.y() > vs::theme::rulerH + 4)
    return -1;
  int best = -1;
  int bestDist = 10;
  for (int i = 0; i < m_markers.size(); ++i) {
    const int x = timeToX(m_markers[i].time);
    const int d = qAbs(pos.x() - x);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

bool TimelineWidget::clipOrLinkLocked(const QString &clipId) const {
  QString linked;
  int track = -1;
  for (const TimelineClip &c : m_clips) {
    if (c.id != clipId)
      continue;
    track = c.track;
    linked = c.linkedId;
    break;
  }
  if (track < 0)
    return false;
  if (trackLocked(track))
    return true;
  if (linked.isEmpty())
    return false;
  for (const TimelineClip &c : m_clips) {
    if (c.id == linked)
      return trackLocked(c.track);
  }
  return false;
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

double TimelineWidget::timeAtWidgetX(int x) const {
  return clampToSpan(snapTime(xToTime(x)));
}

int TimelineWidget::widgetXForTime(double t) const { return timeToX(t); }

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

void TimelineWidget::setEmptyHint(const QString &text) {
  m_emptyHint = text;
  update();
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

double TimelineWidget::xToTime(int x) const {
  return (x - vs::theme::trackLabelW + m_scroll) / m_pps;
}

int TimelineWidget::timeToX(double t) const {
  return vs::theme::trackLabelW + int(t * m_pps - m_scroll);
}

double TimelineWidget::snapTime(double t) const {
  if (!m_snap)
    return t;
  const double thresh = vs::theme::snapPx / qMax(1.0, m_pps);
  const double grid = 0.1;
  double best = qRound(t / grid) * grid;
  double bestDist = qAbs(t - best);
  const double playDist = qAbs(t - m_playhead);
  if (playDist < thresh && playDist < bestDist) {
    best = m_playhead;
    bestDist = playDist;
  }
  for (const TimelineClip &c : m_clips) {
    for (double edge : {c.start, c.start + c.duration}) {
      const double d = qAbs(t - edge);
      if (d < thresh && d < bestDist) {
        best = edge;
        bestDist = d;
      }
    }
  }
  for (const TimelineMarker &m : m_markers) {
    const double d = qAbs(t - m.time);
    if (d < thresh && d < bestDist) {
      best = m.time;
      bestDist = d;
    }
  }
  return best;
}

double TimelineWidget::spanSeconds() const {
  QVector<double> ends;
  ends.reserve(m_clips.size() + m_markers.size() + 2);
  for (const TimelineClip &c : m_clips)
    ends.push_back(c.start + c.duration);
  for (const TimelineMarker &m : m_markers)
    ends.push_back(m.time);
  if (hasWorkArea())
    ends.push_back(m_workB);
  return computeTimelineSpan(ends, m_minSpanSeconds);
}

void TimelineWidget::setMinSpanSeconds(double seconds) {
  const double clamped = qBound(0.5, seconds, 300.0);
  if (qFuzzyCompare(clamped, m_minSpanSeconds))
    return;
  m_minSpanSeconds = clamped;
  if (m_playhead > spanSeconds())
    m_playhead = spanSeconds();
  updateScrollRange();
  update();
  emit minSpanChanged();
  emit viewChanged();
}

double TimelineWidget::clampToSpan(double t) const {
  return qBound(0.0, t, spanSeconds());
}

void TimelineWidget::updateScrollRange() {
  if (!m_hScroll)
    return;
  const int viewW = qMax(1, width() - vs::theme::trackLabelW);
  const int maxScroll = qMax(0, int(std::ceil(spanSeconds() * m_pps)) - viewW);
  QSignalBlocker b(m_hScroll);
  m_hScroll->setRange(0, maxScroll);
  m_hScroll->setPageStep(viewW);
  if (m_scroll > maxScroll)
    m_scroll = maxScroll;
  m_hScroll->setValue(int(m_scroll));
  emit viewChanged();
}

int TimelineWidget::trackRow(int trackId) const {
  for (int i = 0; i < m_tracks.size(); ++i) {
    if (m_tracks[i].id == trackId)
      return i;
  }
  return -1;
}

int TimelineWidget::trackAtY(int y) const {
  const int header = vs::theme::rulerH;
  if (y < header)
    return -1;
  const int row = (y - header) / vs::theme::trackRowH;
  if (row < 0 || row >= m_tracks.size())
    return -1;
  return m_tracks[row].id;
}

TimelineClip *TimelineWidget::clipAt(const QPoint &pos) {
  TimelineClip *c = nullptr;
  if (hitTestDetailed(pos, &c) == HitTarget::Body)
    return c;
  return nullptr;
}

TimelineWidget::HitTarget TimelineWidget::hitTestDetailed(const QPoint &pos,
                                                          TimelineClip **outClip) const {
  if (outClip)
    *outClip = nullptr;
  const int tr = trackAtY(pos.y());
  if (tr < 0)
    return HitTarget::None;
  const double t = xToTime(pos.x());
  const int edgePx = 8;
  for (int i = 0; i < m_clips.size(); ++i) {
    const TimelineClip &c = m_clips[i];
    if (c.track != tr)
      continue;
    if (t < c.start || t > c.start + c.duration)
      continue;
    const int x0 = timeToX(c.start);
    const int x1 = timeToX(c.start + c.duration);
    if (pos.x() - x0 <= edgePx) {
      if (outClip)
        *outClip = const_cast<TimelineClip *>(&m_clips[i]);
      return HitTarget::LeftEdge;
    }
    if (x1 - pos.x() <= edgePx) {
      if (outClip)
        *outClip = const_cast<TimelineClip *>(&m_clips[i]);
      return HitTarget::RightEdge;
    }
    if (outClip)
      *outClip = const_cast<TimelineClip *>(&m_clips[i]);
    return HitTarget::Body;
  }
  return HitTarget::None;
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

void TimelineWidget::selectClipAt(const QPoint &pos) {
  TimelineClip *c = nullptr;
  const HitTarget hit = hitTestDetailed(pos, &c);
  if (hit != HitTarget::None && c) {
    m_selectedId = c->id;
  } else {
    m_selectedId.clear();
  }
  emit selectedClipChanged(m_selectedId);
  update();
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
    if (!effect.isEmpty())
      c.effects.append(effect);
    break;
  }
  emit clipsChanged();
  update();
}

void TimelineWidget::keyPressEvent(QKeyEvent *event) {
  if (event->key() == Qt::Key_Delete || event->key() == Qt::Key_Backspace) {
    rippleDeleteSelected();
    event->accept();
    return;
  }
  if (event->key() == Qt::Key_S && m_tool == Select) {
    splitAtPlayhead();
    event->accept();
    return;
  }
  if (event->key() == Qt::Key_I && !(event->modifiers() & Qt::ControlModifier)) {
    markWorkIn();
    event->accept();
    return;
  }
  if (event->key() == Qt::Key_O && !(event->modifiers() & Qt::ControlModifier)) {
    markWorkOut();
    event->accept();
    return;
  }
  QWidget::keyPressEvent(event);
}

void TimelineWidget::updateCursorFromPos(const QPoint &pos) {
  if (pos.x() < vs::theme::trackLabelW) {
    const int row = headerRowAtY(pos.y());
    if (row >= 0 && (muteBtnRect(row).contains(pos) || lockBtnRect(row).contains(pos)))
      setCursor(Qt::PointingHandCursor);
    else
      setCursor(Qt::ArrowCursor);
    return;
  }
  if (markerIndexAt(pos) >= 0) {
    setCursor(Qt::PointingHandCursor);
    return;
  }
  if (m_tool == Razor) {
    setCursor(Qt::CrossCursor);
    return;
  }
  if (pos.y() < vs::theme::rulerH) {
    setCursor(Qt::SplitHCursor);
    return;
  }
  TimelineClip *c = nullptr;
  const HitTarget hit = hitTestDetailed(pos, &c);
  if (hit == HitTarget::LeftEdge || hit == HitTarget::RightEdge)
    setCursor(Qt::SizeHorCursor);
  else if (hit == HitTarget::Body && m_tool == Select)
    setCursor(Qt::OpenHandCursor);
  else
    setCursor(Qt::ArrowCursor);
}

static QString trackName(int tr, const QVector<TimelineTrack> &tracks) {
  if (tr < 0 || tr >= tracks.size())
    return QStringLiteral("Pista");
  const QString &ty = tracks[tr].type;
  int ordinal = 0;
  for (int i = 0; i <= tr; ++i) {
    if (tracks[i].type == ty)
      ++ordinal;
  }
  int total = 0;
  for (const TimelineTrack &t : tracks) {
    if (t.type == ty)
      ++total;
  }
  const QString base = ty == QLatin1String("video") ? QStringLiteral("Vídeo")
                                                    : QStringLiteral("Audio");
  if (total <= 1)
    return base;
  return QStringLiteral("%1 %2").arg(base).arg(ordinal);
}

static QColor clipColor(const QString &type) {
  if (type != QLatin1String("video"))
    return vs::theme::audioSoft();
  return vs::theme::videoClip();
}

static QColor clipBorder(const QString &type) {
  if (type != QLatin1String("video"))
    return vs::theme::audio();
  return vs::theme::videoClipBorder();
}

void TimelineWidget::paintEvent(QPaintEvent *) {
  updateScrollRange();
  QPainter p(this);
  p.fillRect(rect(), vs::theme::panel());

  const int trackH = vs::theme::trackRowH;
  const int header = vs::theme::rulerH;
  const int tracks = qMax(1, m_tracks.size());
  const int labelW = vs::theme::trackLabelW;
  const int scrollH = m_hScroll ? m_hScroll->sizeHint().height() : 0;

  p.fillRect(0, 0, labelW, height(), vs::theme::panelElevated());
  p.setPen(vs::theme::border());
  p.drawLine(labelW, 0, labelW, height());

  p.setPen(vs::theme::muted());
  p.drawText(QRect(8, 0, labelW - 8, header), Qt::AlignVCenter | Qt::AlignLeft,
             QStringLiteral("Tiempo"));

  QFont mono = font();
  mono.setFamily(QStringLiteral("JetBrains Mono"));
  mono.setPixelSize(11);
  p.setFont(mono);
  const double span = spanSeconds();
  const int spanX = timeToX(span);
  const int minLabelPx = 48;
  const int tickStep = qMax(1, int(std::ceil(minLabelPx / qMax(1.0, m_pps))));
  for (int x = labelW; x < width() && x <= spanX; x += int(qMax(1.0, m_pps))) {
    const double t = xToTime(x);
    if (t > span + 0.001)
      break;
    p.setPen(vs::theme::rulerTick());
    p.drawLine(x, 0, x, header);
    if (int(t + 0.001) % tickStep == 0)
      p.drawText(x + 2, 14, QString::number(int(t)) + QStringLiteral("s"));
  }

  for (int tr = 0; tr < tracks; ++tr) {
    const int y = header + tr * trackH;
    const bool muted = m_tracks[tr].muted;
    const bool locked = m_tracks[tr].locked;
    QColor rowBg = vs::theme::trackBg();
    if (muted)
      rowBg = rowBg.darker(125);
    p.fillRect(labelW, y, qMax(0, qMin(width(), spanX) - labelW), trackH - 2, rowBg);
    p.setPen(vs::theme::border());
    p.drawLine(labelW, y + trackH - 2, qMin(width(), spanX), y + trackH - 2);
    QFont lf = font();
    lf.setPixelSize(11);
    p.setFont(lf);
    p.setPen(muted ? vs::theme::disabledText() : vs::theme::muted());
    p.drawText(QRect(8, y, muteBtnRect(tr).x() - 10, trackH), Qt::AlignVCenter | Qt::AlignLeft,
               trackName(tr, m_tracks));
    const QRect muteR = muteBtnRect(tr);
    const QRect lockR = lockBtnRect(tr);
    const QPixmap mutePm = IconHelper::tintedPixmap(
        muted ? QStringLiteral(":/icons/volume-x.svg") : QStringLiteral(":/icons/volume-2.svg"),
        muted ? vs::theme::accent() : vs::theme::muted(), vs::theme::trackHeaderBtn);
    const QPixmap lockPm = IconHelper::tintedPixmap(
        QStringLiteral(":/icons/lock.svg"),
        locked ? vs::theme::accent() : vs::theme::muted(), vs::theme::trackHeaderBtn);
    p.drawPixmap(muteR, mutePm);
    p.drawPixmap(lockR, lockPm);
  }

  if (spanX < width()) {
    p.fillRect(qMax(labelW, spanX), 0, width() - qMax(labelW, spanX), height() - scrollH,
               vs::theme::background());
    p.setPen(vs::theme::border());
    p.drawLine(spanX, 0, spanX, height() - scrollH);
  }

  auto paintAdd = [&](const QRect &r, const QString &label, bool enabled) {
    p.setBrush(vs::theme::panelElevated());
    p.setPen(vs::theme::border());
    p.drawRoundedRect(r, 4, 4);
    p.setPen(enabled ? vs::theme::muted() : vs::theme::disabledText());
    QFont f = font();
    f.setPixelSize(10);
    p.setFont(f);
    p.drawText(r, Qt::AlignCenter, label);
  };
  paintAdd(addVideoTrackRect(), QStringLiteral("+V"),
           trackCountOfType(QStringLiteral("video")) < kMaxTracksPerType);
  paintAdd(addAudioTrackRect(), QStringLiteral("+A"),
           trackCountOfType(QStringLiteral("audio")) < kMaxTracksPerType);

  if (m_clips.isEmpty()) {
    p.setPen(vs::theme::muted());
    const int hintW = qMax(80, qMin(width(), spanX) - labelW - 32);
    p.drawText(QRect(labelW + 16, header, hintW, height() - header - scrollH - 8),
               Qt::AlignCenter | Qt::TextWordWrap, m_emptyHint);
  } else {
    // Hatch gaps on video track
    QVector<TimelineClip> video;
    for (const TimelineClip &c : m_clips) {
      if (c.track == 0)
        video.push_back(c);
    }
    std::sort(video.begin(), video.end(),
              [](const TimelineClip &a, const TimelineClip &b) { return a.start < b.start; });
    double cursor = 0;
    QColor hatch = vs::theme::gapHatch();
    for (const TimelineClip &c : video) {
      if (c.start > cursor + 0.02) {
        const int x0 = qMax(labelW, timeToX(cursor));
        const int x1 = timeToX(c.start);
        const int y = header + vs::theme::clipPadTop;
        const int h = vs::theme::clipBodyH;
        p.fillRect(x0, y, qMax(0, x1 - x0), h, hatch);
      }
      cursor = qMax(cursor, c.start + c.duration);
    }
  }

  if (hasWorkArea()) {
    const int x0 = qMax(labelW, timeToX(m_workA));
    const int x1 = timeToX(m_workB);
    const int overlayH = height() - scrollH;
    QColor fill = vs::theme::accent();
    fill.setAlpha(18);
    p.fillRect(x0, 0, qMax(0, x1 - x0), overlayH, fill);
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.drawLine(x0, 0, x0, overlayH);
    p.drawLine(x1, 0, x1, overlayH);
  }

  p.setClipRect(labelW, 0, width() - labelW, height());
  for (const TimelineClip &c : m_clips) {
    const int row = trackRow(c.track);
    if (row < 0)
      continue;
    const int clipLeft = timeToX(c.start);
    const int clipRight = timeToX(c.start + c.duration);
    const int x = qMax(labelW, clipLeft);
    const int w = qMax(4, clipRight - x);
    if (clipRight < labelW || x > width())
      continue;
    const int y = header + row * trackH + vs::theme::clipPadTop;
    const int h = vs::theme::clipBodyH;
    const bool selected = c.id == m_selectedId;
    const QString ty = trackType(c.track);
    const QString decodePath = clipDecodePath(c);
    if (ty != QLatin1String("video") && m_dragMode == DragMode::None)
      m_media->requestWaveform(decodePath);
    p.fillRect(x, y, w, h, clipColor(ty));
    const int x0 = qMax(clipLeft, labelW);
    const int x1 = qMin(clipRight, width());
    if (ty != QLatin1String("video") && x1 - x0 > 8) {
      const QVector<qint8> pk = m_media->waveformPeaks(decodePath);
      if (pk.size() >= 4) {
        const int pairs = pk.size() / 2;
        const double mediaDur = c.mediaDuration > 0.05 ? c.mediaDuration : c.duration;
        const int i0 = qBound(0, int(c.sourceIn / mediaDur * pairs), pairs - 1);
        const int i1 = qBound(i0 + 1, int((c.sourceIn + c.duration) / mediaDur * pairs),
                              pairs - 1);
        p.setPen(QPen(vs::theme::audio(), 1));
        const int mid = y + h / 2;
        const int amp = qMax(2, h / 2 - 4);
        for (int xpx = x0 + 1; xpx < x1 - 1; ++xpx) {
          const double u = double(xpx - clipLeft) / double(qMax(1, clipRight - clipLeft));
          const int idx = qMin(i0 + int(u * (i1 - i0)), pairs - 1);
          const int lo = pk[idx * 2];
          const int hi = pk[idx * 2 + 1];
          const int y0 = mid - hi * amp / 127;
          const int y1 = mid - lo * amp / 127;
          p.drawLine(xpx, y0, xpx, y1);
        }
      }
    }
    if (ty == QLatin1String("video") && w > 24) {
      const QVector<QPixmap> tiles = m_media->filmstrip(decodePath, c.sourceIn, c.duration);
      if (!tiles.isEmpty()) {
        const int tw = vs::theme::filmstripTileW;
        for (int i = 0; i < tiles.size(); ++i) {
          const int tx = clipLeft + 1 + i * tw;
          const int drawLeft = qMax(tx, x + 1);
          const int drawRight = qMin(tx + tw, x + w - 1);
          if (drawLeft >= drawRight)
            continue;
          if (tx >= x + w - 1)
            break;
          const int sourceLeft = qMax(0, drawLeft - tx);
          p.drawPixmap(QRect(drawLeft, y + 1, drawRight - drawLeft, h - 2), tiles[i],
                       QRect(sourceLeft, 0, drawRight - drawLeft, tiles[i].height()));
        }
      } else {
        QPixmap thumb = m_thumbs.value(decodePath);
        if (thumb.isNull())
          thumb = m_thumbs.value(c.path);
        if (!thumb.isNull())
          p.drawPixmap(QRect(x + 1, y + 1, qMin(w - 2, thumb.width()), h - 2), thumb);
      }
    }
    p.setPen(QPen(selected ? vs::theme::foreground() : clipBorder(ty), selected ? 2 : 1));
    p.drawRoundedRect(x, y, w, h, 4, 4);
    if (selected || m_hoverId == c.id) {
      p.fillRect(x, y, vs::theme::trimHandlePx, h, vs::theme::foreground());
      p.fillRect(x + w - vs::theme::trimHandlePx, y, vs::theme::trimHandlePx, h,
                 vs::theme::foreground());
    }
    if (!c.linkedId.isEmpty()) {
      p.setPen(vs::theme::accent());
      p.drawLine(x + 4, y + 4, x + 14, y + 4);
    }
    const QRect labelRect(x + 1, y + h - 19, qMax(0, w - 2), 18);
    p.fillRect(labelRect, QColor(0, 0, 0, 140));
    p.setPen(vs::theme::foreground());
    p.drawText(labelRect.adjusted(7, 0, -7, 0), Qt::AlignVCenter | Qt::AlignLeft,
               p.fontMetrics().elidedText(c.label, Qt::ElideRight, w - 16));
  }

  if (m_dropPreviewTime >= 0) {
    const double dur = qMax(0.25, m_dropPreviewDuration);
    const int x = qMax(labelW, timeToX(m_dropPreviewTime));
    const int xEnd = timeToX(m_dropPreviewTime + dur);
    const int w = qMax(28, xEnd - x);
    const bool dropTrackOccupied = m_dropPreviewTrack >= 0 &&
                                   clipAtTime(m_dropPreviewTime, m_dropPreviewTrack) != nullptr;
    for (int row = 0; row < tracks; ++row) {
      const int trackId = m_tracks[row].id;
      if (m_dropPreviewTrack >= 0 && trackId != m_dropPreviewTrack)
        continue;
      const int y = header + row * trackH + vs::theme::clipPadTop;
      const int h = vs::theme::clipBodyH;
      QColor fill = clipColor(m_tracks[row].type);
      fill.setAlpha(90);
      p.setBrush(fill);
      p.setPen(QPen(dropTrackOccupied ? vs::theme::audio() : vs::theme::accent(), 2, Qt::DashLine));
      p.drawRoundedRect(x, y, w, h, 4, 4);
      p.setPen(vs::theme::foreground());
      p.drawText(QRect(x + 8, y, w - 16, h), Qt::AlignVCenter | Qt::AlignLeft,
                 dropTrackOccupied ? QStringLiteral("→ nueva pista") : QStringLiteral("Soltar aquí"));
    }
  }
  p.setClipping(false);

  for (const TimelineMarker &m : m_markers) {
    const int x = timeToX(m.time);
    if (x < labelW || x > width())
      continue;
    p.setPen(QPen(QColor(220, 180, 60), 1));
    p.drawLine(x, header, x, height() - scrollH);
    QPolygon flag;
    flag << QPoint(x, 2) << QPoint(x + 9, 8) << QPoint(x, 14);
    p.setBrush(QColor(220, 180, 60));
    p.setPen(Qt::NoPen);
    p.drawPolygon(flag);
    p.setPen(vs::theme::background());
    QFont mf = font();
    mf.setPixelSize(9);
    p.setFont(mf);
    p.drawText(QRect(x + 10, 1, 48, header - 2), Qt::AlignVCenter | Qt::AlignLeft,
               p.fontMetrics().elidedText(m.label, Qt::ElideRight, 46));
  }

  if (m_snapGuide >= 0) {
    const int gx = timeToX(m_snapGuide);
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.drawLine(gx, 0, gx, height());
  }

  if (!m_clips.isEmpty()) {
    const int px = timeToX(m_playhead);
    p.setPen(QPen(vs::theme::accent(), 2));
    p.drawLine(px, 0, px, height() - scrollH);
    const int d = 6;
    QPolygon diamond;
    diamond << QPoint(px, header - d) << QPoint(px + d, header) << QPoint(px, header + d)
            << QPoint(px - d, header);
    p.setBrush(vs::theme::accent());
    p.drawPolygon(diamond);
  }
  requestVisibleFilmstrips();
}

void TimelineWidget::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::RightButton)
    return;
  if (event->pos().x() < vs::theme::trackLabelW) {
    if (event->button() == Qt::LeftButton) {
      if (addVideoTrackRect().contains(event->pos())) {
        addTrack(QStringLiteral("video"));
        return;
      }
      if (addAudioTrackRect().contains(event->pos())) {
        addTrack(QStringLiteral("audio"));
        return;
      }
    }
    const int row = headerRowAtY(event->pos().y());
    if (row >= 0 && row < m_tracks.size()) {
      if (muteBtnRect(row).contains(event->pos())) {
        toggleTrackMuted(m_tracks[row].id);
        return;
      }
      if (lockBtnRect(row).contains(event->pos())) {
        toggleTrackLocked(m_tracks[row].id);
        return;
      }
    }
    return;
  }
  const int markerHit = markerIndexAt(event->pos());
  if (markerHit >= 0) {
    m_playhead = m_markers[markerHit].time;
    emit playheadChanged(m_playhead);
    update();
    return;
  }
  const double t = snapTime(xToTime(event->pos().x()));
  if (m_tool == Razor) {
    const int track = trackAtY(event->pos().y());
    const double cut = clampToSpan(t);
    applyRazor(cut, track);
    emit razorAt(cut, track);
    return;
  }
  TimelineClip *hit = nullptr;
  const HitTarget edge = hitTestDetailed(event->pos(), &hit);
  if (edge == HitTarget::LeftEdge && hit) {
    if (clipOrLinkLocked(hit->id))
      return;
    m_selectedId = hit->id;
    emit selectedClipChanged(m_selectedId);
    m_dragMode = DragMode::TrimLeft;
    m_dragId = hit->id;
    m_dragOrigin = t;
    m_trimOrigStart = hit->start;
    m_trimOrigSourceIn = hit->sourceIn;
    m_trimOrigDuration = hit->duration;
    m_trimLinkedId = hit->linkedId;
    pushUndo();
    update();
    return;
  }
  if (edge == HitTarget::RightEdge && hit) {
    if (clipOrLinkLocked(hit->id))
      return;
    m_selectedId = hit->id;
    emit selectedClipChanged(m_selectedId);
    m_dragMode = DragMode::TrimRight;
    m_dragId = hit->id;
    m_dragOrigin = t;
    m_trimOrigStart = hit->start;
    m_trimOrigSourceIn = hit->sourceIn;
    m_trimOrigDuration = hit->duration;
    m_trimLinkedId = hit->linkedId;
    pushUndo();
    update();
    return;
  }
  if (edge == HitTarget::Body && hit) {
    m_selectedId = hit->id;
    emit selectedClipChanged(m_selectedId);
    if (!clipOrLinkLocked(hit->id)) {
      m_dragMode = DragMode::ClipMove;
      m_dragId = hit->id;
      m_dragOrigin = t;
      m_dragClipStart = hit->start;
      m_dragMoved = false;
    }
    update();
    return;
  }
  m_selectedId.clear();
  emit selectedClipChanged(m_selectedId);
  m_dragMode = DragMode::Playhead;
  m_playhead = clampToSpan(t);
  emit playheadChanged(m_playhead);
  update();
}

void TimelineWidget::mouseMoveEvent(QMouseEvent *event) {
  updateCursorFromPos(event->pos());
  QString tipKey;
  QString tip;
  if (event->pos().x() < vs::theme::trackLabelW) {
    const int row = headerRowAtY(event->pos().y());
    if (row >= 0 && row < m_tracks.size()) {
      if (muteBtnRect(row).contains(event->pos())) {
        tipKey = QStringLiteral("m%1").arg(row);
        tip = m_tracks[row].type == QLatin1String("video")
                  ? (m_tracks[row].id == 0
                         ? QStringLiteral(
                               "Silencia el audio de esta pista; el vídeo se exporta igual.")
                         : QStringLiteral("No superpone esta pista de vídeo en el export."))
                  : QStringLiteral("No mezclar extras de audio en preview ni export.");
      } else if (lockBtnRect(row).contains(event->pos())) {
        tipKey = QStringLiteral("l%1").arg(row);
        tip = QStringLiteral("Pista bloqueada");
      }
    } else if (addVideoTrackRect().contains(event->pos())) {
      tipKey = QStringLiteral("addv");
      tip = QStringLiteral("Añadir pista de vídeo (export la superpone; la vista previa sigue un archivo)");
    } else if (addAudioTrackRect().contains(event->pos())) {
      tipKey = QStringLiteral("adda");
      tip = QStringLiteral("Añadir pista de audio (se mezcla en el export al 100 %)");
    }
  }
  if (tipKey != m_headerTipKey) {
    m_headerTipKey = tipKey;
    if (tip.isEmpty())
      QToolTip::hideText();
    else
      QToolTip::showText(event->globalPosition().toPoint(), tip, this);
  }
  TimelineClip *hover = nullptr;
  hitTestDetailed(event->pos(), &hover);
  m_hoverId = hover ? hover->id : QString();
  if (m_dragMode == DragMode::None) {
    update();
    return;
  }
  if (event->pos().x() < vs::theme::trackLabelW)
    return;
  const double t = snapTime(xToTime(event->pos().x()));
  m_snapGuide = t;
  if (m_dragMode == DragMode::Playhead) {
    m_playhead = clampToSpan(t);
    emit playheadChanged(m_playhead);
    update();
    return;
  }
  if (m_dragMode == DragMode::ClipMove) {
    if (!m_dragMoved) {
      pushUndo();
      m_dragMoved = true;
    }
    const double newStart = qMax(0.0, m_dragClipStart + (t - m_dragOrigin));
    const int destTrack = trackAtY(event->pos().y());
    QString linked;
    QString srcType;
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId) {
        linked = c.linkedId;
        srcType = trackType(c.track);
        c.start = newStart;
        if (destTrack >= 0 && !trackLocked(destTrack) && trackType(destTrack) == srcType)
          c.track = destTrack;
        break;
      }
    }
    if (!linked.isEmpty()) {
      for (TimelineClip &o : m_clips) {
        if (o.id == linked)
          o.start = newStart;
      }
    }
    update();
    return;
  }
  if (m_dragMode == DragMode::TrimLeft) {
    m_dragMoved = true;
    const double end = m_trimOrigStart + m_trimOrigDuration;
    const double delta = t - m_dragOrigin;
    double ns = qMin(m_trimOrigStart + delta, end - 0.05);
    double start = qMax(0.0, ns);
    double sourceIn = m_trimOrigSourceIn + (start - m_trimOrigStart);
    if (sourceIn < 0) {
      start -= sourceIn;
      sourceIn = 0;
    }
    const double duration = qMax(0.05, end - start);
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId || (!m_trimLinkedId.isEmpty() && c.id == m_trimLinkedId)) {
        c.start = start;
        c.sourceIn = sourceIn;
        c.duration = duration;
      }
    }
    m_snapGuide = start;
    update();
    return;
  }
  if (m_dragMode == DragMode::TrimRight) {
    m_dragMoved = true;
    double duration = qMax(0.05, t - m_trimOrigStart);
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId || (!m_trimLinkedId.isEmpty() && c.id == m_trimLinkedId)) {
        double maxDur = duration;
        if (c.mediaDuration > 0.05)
          maxDur = qMin(duration, qMax(0.05, c.mediaDuration - c.sourceIn));
        c.duration = maxDur;
      }
    }
    m_snapGuide = m_trimOrigStart + duration;
    update();
  }
}

void TimelineWidget::mouseReleaseEvent(QMouseEvent *) {
  const bool emitClips = m_dragMoved && (m_dragMode == DragMode::ClipMove ||
                                         m_dragMode == DragMode::TrimLeft ||
                                         m_dragMode == DragMode::TrimRight);
  bool laneResolveEmitted = false;
  if (m_dragMoved && m_dragMode == DragMode::ClipMove && !m_dragId.isEmpty()) {
    int preferred = -1;
    double start = 0;
    for (const TimelineClip &c : m_clips) {
      if (c.id == m_dragId) {
        preferred = c.track;
        start = c.start;
        break;
      }
    }
    applyLaneResolve(m_dragId, preferred, start);
    laneResolveEmitted = true;
  }
  if (emitClips &&
      (m_dragMode == DragMode::TrimLeft || m_dragMode == DragMode::TrimRight)) {
    for (TimelineClip &c : m_clips) {
      if (c.id != m_dragId && (m_trimLinkedId.isEmpty() || c.id != m_trimLinkedId))
        continue;
      TimelineInterval iv{c.id, c.track, c.start, c.duration};
      const double sourceDelta = clampTrimToNeighbors(&iv, intervalsExcept(c.id));
      c.start = iv.start;
      c.sourceIn += sourceDelta;
      c.duration = iv.duration;
    }
  }
  m_dragMode = DragMode::None;
  m_dragId.clear();
  m_snapGuide = -1;
  m_dragMoved = false;
  if (emitClips && !laneResolveEmitted)
    emit clipsChanged();
  update();
}

void TimelineWidget::leaveEvent(QEvent *) {
  m_headerTipKey.clear();
  QToolTip::hideText();
  setCursor(Qt::ArrowCursor);
}

void TimelineWidget::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasFormat(QStringLiteral("application/x-studio-asset"))) {
    event->acceptProposedAction();
    m_dropPreviewDuration = dropPreviewDuration(event->mimeData());
    m_dropPreviewTime = dropTimeAt(event->position().toPoint());
    m_dropPreviewTrack = trackAtY(event->position().toPoint().y());
    m_snapGuide = m_dropPreviewTime;
    update();
  }
}

void TimelineWidget::dragMoveEvent(QDragMoveEvent *event) {
  if (!event->mimeData()->hasFormat(QStringLiteral("application/x-studio-asset"))) {
    event->ignore();
    return;
  }
  event->acceptProposedAction();
  m_dropPreviewDuration = dropPreviewDuration(event->mimeData());
  m_dropPreviewTime = dropTimeAt(event->position().toPoint());
  m_dropPreviewTrack = trackAtY(event->position().toPoint().y());
  m_snapGuide = m_dropPreviewTime;
  update();
}

void TimelineWidget::dragLeaveEvent(QDragLeaveEvent *) {
  m_dropPreviewTime = -1;
  m_dropPreviewDuration = 3.0;
  m_dropPreviewTrack = -1;
  m_snapGuide = -1;
  update();
}

void TimelineWidget::dropEvent(QDropEvent *event) {
  m_dropPreviewTime = -1;
  m_dropPreviewDuration = 3.0;
  m_dropPreviewTrack = -1;
  m_snapGuide = -1;
  const int track = trackAtY(event->position().toPoint().y());
  if (track >= 0 && trackLocked(track)) {
    update();
    return;
  }
  const QByteArray id = event->mimeData()->data(QStringLiteral("application/x-studio-asset"));
  if (id.isEmpty()) {
    update();
    return;
  }
  emit assetDropped(QString::fromUtf8(id), dropTimeAt(event->position().toPoint()),
                    track >= 0 ? track : 0);
  event->acceptProposedAction();
  update();
}

void TimelineWidget::wheelEvent(QWheelEvent *event) {
  if (event->modifiers() & Qt::ControlModifier) {
    const double f = event->angleDelta().y() > 0 ? 1.15 : 1.0 / 1.15;
    const double t = xToTime(int(event->position().x()));
    setPixelsPerSecond(m_pps * f);
    m_scroll = qMax(0.0, t * m_pps - (event->position().x() - vs::theme::trackLabelW));
    updateScrollRange();
    if (m_hScroll)
      m_hScroll->setValue(int(m_scroll));
    update();
  } else {
    m_scroll = qMax(0.0, m_scroll - event->angleDelta().y());
    updateScrollRange();
    if (m_hScroll)
      m_hScroll->setValue(int(m_scroll));
    update();
  }
}

const TimelineClip *TimelineWidget::clipAtTime(double t, int trackId) const {
  const TimelineClip *best = nullptr;
  for (const TimelineClip &c : m_clips) {
    if (c.track != trackId)
      continue;
    if (t >= c.start && t < c.start + c.duration)
      best = &c;
  }
  return best;
}

const TimelineClip *TimelineWidget::clipUnderPlayhead() const {
  const double t = m_playhead;
  if (!m_selectedId.isEmpty()) {
    for (const TimelineClip &c : m_clips) {
      if (c.id == m_selectedId && t >= c.start && t < c.start + c.duration)
        return &c;
    }
  }
  for (const TimelineTrack &tr : m_tracks) {
    if (const TimelineClip *c = clipAtTime(t, tr.id))
      return c;
  }
  return nullptr;
}

bool TimelineWidget::playheadInGap(double t, int trackId) const {
  if (m_clips.isEmpty())
    return true;
  return clipAtTime(t, trackId) == nullptr;
}

double TimelineWidget::probeMediaDuration(const QString &path) {
  if (path.isEmpty())
    return -1.0;
  QProcess proc;
  const QString ffprobe =
      qEnvironmentVariable("FFPROBE_PATH", QStringLiteral("ffprobe"));
  const QStringList args{
      QStringLiteral("-v"),
      QStringLiteral("error"),
      QStringLiteral("-show_entries"),
      QStringLiteral("format=duration"),
      QStringLiteral("-of"),
      QStringLiteral("default=noprint_wrappers=1:nokey=1"),
      path,
  };
  proc.start(ffprobe, args);
  if (!proc.waitForStarted(1200))
    return -1.0;
  if (!proc.waitForFinished(2500))
    return -1.0;
  if (proc.exitStatus() != QProcess::NormalExit || proc.exitCode() != 0)
    return -1.0;
  bool ok = false;
  const double dur = QString::fromUtf8(proc.readAllStandardOutput()).trimmed().toDouble(&ok);
  if (!ok || dur <= 0.01)
    return -1.0;
  return dur;
}

double TimelineWidget::dropPreviewDuration(const QMimeData *mime) const {
  if (!mime)
    return 3.0;
  const QByteArray idData = mime->data(QStringLiteral("application/x-studio-asset"));
  const QString assetId = QString::fromUtf8(idData).trimmed();
  if (assetId.isEmpty())
    return 3.0;
  if (m_dropDurationByAsset.contains(assetId))
    return m_dropDurationByAsset.value(assetId);
  const QString previewPath = EngineBridge::scrubPath(assetId);
  const double dur = probeMediaDuration(previewPath);
  if (dur > 0.01) {
    m_dropDurationByAsset.insert(assetId, dur);
    return dur;
  }
  return 3.0;
}

double TimelineWidget::mappedSourceTime(double t, int trackId) const {
  const TimelineClip *c = clipAtTime(t, trackId);
  if (!c)
    return 0;
  return qMax(0.0, c->sourceIn + (t - c->start));
}

double TimelineWidget::concatDuration() const {
  return spanSeconds();
}

double TimelineWidget::concatTimeAt(double t) const {
  return qBound(0.0, t, spanSeconds());
}

double TimelineWidget::nextClipStart(double t, int trackId) const {
  double best = -1;
  for (const TimelineClip &c : m_clips) {
    if (c.track != trackId)
      continue;
    if (c.start > t + 1e-3 && (best < 0 || c.start < best))
      best = c.start;
  }
  return best;
}

double TimelineWidget::dropTimeAt(const QPoint &pos) const {
  return clampToSpan(snapTime(xToTime(pos.x())));
}

void TimelineWidget::ensurePlayheadVisible() {
  const int x = timeToX(m_playhead);
  const int left = vs::theme::trackLabelW + 8;
  const int right = width() - 24;
  if (x < left)
    m_scroll = qMax(0.0, m_playhead * m_pps - 8);
  else if (x > right)
    m_scroll = m_playhead * m_pps - (right - vs::theme::trackLabelW);
  if (m_hScroll) {
    QSignalBlocker b(m_hScroll);
    m_hScroll->setValue(int(m_scroll));
  }
  update();
}

void TimelineWidget::setClipThumb(const QString &path, const QPixmap &px) {
  if (path.isEmpty() || px.isNull())
    return;
  m_thumbs.insert(path, px.scaled(80, vs::theme::clipBodyH - 2, Qt::KeepAspectRatioByExpanding,
                                  Qt::SmoothTransformation));
  update();
}

void TimelineWidget::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  if (!m_hScroll)
    return;
  const int h = m_hScroll->sizeHint().height();
  m_hScroll->setGeometry(vs::theme::trackLabelW, height() - h, width() - vs::theme::trackLabelW, h);
  updateScrollRange();
}

void TimelineWidget::contextMenuEvent(QContextMenuEvent *event) {
  const QPoint pos = event->pos();
  if (pos.x() < vs::theme::trackLabelW) {
    const int row = headerRowAtY(pos.y());
    if (row >= 0) {
      showTrackHeaderMenu(event->globalPos(), row);
      event->accept();
      return;
    }
    QMenu menu(this);
    auto *addV = menu.addAction(QStringLiteral("Añadir pista de vídeo"));
    auto *addA = menu.addAction(QStringLiteral("Añadir pista de audio"));
    addV->setEnabled(trackCountOfType(QStringLiteral("video")) < kMaxTracksPerType);
    addA->setEnabled(trackCountOfType(QStringLiteral("audio")) < kMaxTracksPerType);
    const QAction *chosen = menu.exec(event->globalPos());
    if (chosen == addV)
      addTrack(QStringLiteral("video"));
    else if (chosen == addA)
      addTrack(QStringLiteral("audio"));
    event->accept();
    return;
  }
  const int markerHit = markerIndexAt(pos);
  if (markerHit >= 0) {
    showMarkerContextMenu(event->globalPos(), markerHit);
    event->accept();
    return;
  }
  TimelineClip *clip = nullptr;
  hitTestDetailed(pos, &clip);
  if (clip) {
    showClipContextMenu(event->globalPos(), clip);
    event->accept();
    return;
  }
  if (pos.x() >= vs::theme::trackLabelW && pos.y() >= vs::theme::rulerH) {
    showGapContextMenu(event->globalPos());
    event->accept();
    return;
  }
  QWidget::contextMenuEvent(event);
}

void TimelineWidget::showTrackHeaderMenu(const QPoint &globalPos, int row) {
  if (row < 0 || row >= m_tracks.size())
    return;
  const TimelineTrack &tr = m_tracks[row];
  QMenu menu(this);
  auto *addV = menu.addAction(QStringLiteral("Añadir pista de vídeo"));
  auto *addA = menu.addAction(QStringLiteral("Añadir pista de audio"));
  addV->setEnabled(trackCountOfType(QStringLiteral("video")) < kMaxTracksPerType);
  addA->setEnabled(trackCountOfType(QStringLiteral("audio")) < kMaxTracksPerType);
  auto *del = menu.addAction(QStringLiteral("Eliminar pista"));
  del->setEnabled(tr.id != 0 && tr.id != 2 && trackCountOfType(tr.type) > 1);
  const QAction *chosen = menu.exec(globalPos);
  if (chosen == addV)
    addTrack(QStringLiteral("video"));
  else if (chosen == addA)
    addTrack(QStringLiteral("audio"));
  else if (chosen == del)
    removeTrack(tr.id);
}

void TimelineWidget::showClipContextMenu(const QPoint &globalPos, const TimelineClip *clip) {
  if (!clip)
    return;
  m_selectedId = clip->id;
  emit selectedClipChanged(m_selectedId);
  update();
  const bool locked = clipOrLinkLocked(clip->id);
  QMenu menu(this);
  auto *split = menu.addAction(QStringLiteral("Cortar en el cabezal"));
  split->setShortcut(Qt::Key_S);
  split->setEnabled(!locked);
  auto *del = menu.addAction(QStringLiteral("Borrar clip (ripple)"));
  del->setShortcut(QKeySequence::Delete);
  del->setEnabled(!locked);
  auto *unlink = menu.addAction(QStringLiteral("Desvincular audio"));
  unlink->setEnabled(!locked && !clip->linkedId.isEmpty());
  auto *link = menu.addAction(QStringLiteral("Vincular A/V"));
  link->setEnabled(!locked && clip->linkedId.isEmpty());
  menu.addSeparator();
  auto *mark = menu.addAction(QStringLiteral("Añadir marcador"));
  const QAction *chosen = menu.exec(globalPos);
  if (chosen == split)
    splitAtPlayhead();
  else if (chosen == del)
    rippleDeleteSelected();
  else if (chosen == unlink)
    unlinkSelected();
  else if (chosen == link)
    linkSelected();
  else if (chosen == mark)
    addMarker(m_playhead, QStringLiteral("M"));
}

void TimelineWidget::showGapContextMenu(const QPoint &globalPos) {
  QMenu menu(this);
  auto *addV = menu.addAction(QStringLiteral("Añadir pista de vídeo"));
  auto *addA = menu.addAction(QStringLiteral("Añadir pista de audio"));
  addV->setEnabled(trackCountOfType(QStringLiteral("video")) < kMaxTracksPerType);
  addA->setEnabled(trackCountOfType(QStringLiteral("audio")) < kMaxTracksPerType);
  menu.addSeparator();
  auto *mark = menu.addAction(QStringLiteral("Añadir marcador"));
  auto *add = menu.addAction(QStringLiteral("Añadir en el cabezal"));
  const QAction *chosen = menu.exec(globalPos);
  if (chosen == addV)
    addTrack(QStringLiteral("video"));
  else if (chosen == addA)
    addTrack(QStringLiteral("audio"));
  else if (chosen == mark)
    addMarker(m_playhead, QStringLiteral("M"));
  else if (chosen == add)
    emit addAtPlayheadRequested();
}

void TimelineWidget::showMarkerContextMenu(const QPoint &globalPos, int index) {
  if (index < 0 || index >= m_markers.size())
    return;
  QMenu menu(this);
  auto *rename = menu.addAction(QStringLiteral("Renombrar…"));
  auto *del = menu.addAction(QStringLiteral("Eliminar marcador"));
  const QAction *chosen = menu.exec(globalPos);
  if (chosen == del) {
    removeMarkerAt(index);
    return;
  }
  if (chosen == rename) {
    bool ok = false;
    const QString name = QInputDialog::getText(
        this, QStringLiteral("Marcador"), QStringLiteral("Nombre"), QLineEdit::Normal,
        m_markers[index].label, &ok);
    if (ok)
      renameMarkerAt(index, name.trimmed());
  }
}


