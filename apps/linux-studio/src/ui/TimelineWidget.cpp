#include "ui/TimelineWidget.h"
#include "ui/CompositionResolve.h"
#include "ui/TimelineDrop.h"
#include "ui/TimelineHit.h"
#include "ui/TimelineMath.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineMediaKeys.h"
#include "ui/TimelineSnap.h"
#include "ui/TimelineSpan.h"
#include "ui/Theme.h"
#include "ui/IconHelper.h"
#include "ui/StudioAsync.h"
#include "engine/EngineBridge.h"

#include <QContextMenuEvent>
#include <QElapsedTimer>
#include <QInputDialog>
#include <QKeyEvent>
#include <QLineEdit>
#include <QMenu>
#include <QMetaObject>
#include <QMouseEvent>
#include <QLinearGradient>
#include <QPainter>
#include <QPainterPath>
#include <QPointer>
#include <QPolygon>
#include <QWheelEvent>
#include <QEvent>
#include <QDragEnterEvent>
#include <QDragLeaveEvent>
#include <QDragMoveEvent>
#include <QDropEvent>
#include <QHash>
#include <QMimeData>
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
#include <QTimer>
#include <QToolTip>
#include <QCoreApplication>
#include <QDateTime>
#include <QDebug>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(minimumUsefulHeight());
  setMouseTracking(true);
  setFocusPolicy(Qt::StrongFocus);
  setAcceptDrops(true);
  setAccessibleName(QStringLiteral("Línea de tiempo"));
  setAccessibleDescription(
      QStringLiteral("Cabecera de pista: silencio (Mayús+M) y bloqueo (Ctrl+M). Más atajos en "
                     "Ayuda (?)."));
  m_tracks = {
      {0, QStringLiteral("video"), false, false},
      {2, QStringLiteral("audio"), false, false},
  };
  m_hScroll = new QScrollBar(Qt::Horizontal, this);
  m_hScroll->setAccessibleName(QStringLiteral("Tiempo"));
  connect(m_hScroll, &QScrollBar::valueChanged, this, [this](int v) {
    m_scroll = v;
    update();
    emit viewChanged();
  });
  m_vScroll = new QScrollBar(Qt::Vertical, this);
  m_vScroll->setAccessibleName(QStringLiteral("Pistas"));
  m_vScroll->hide();
  connect(m_vScroll, &QScrollBar::valueChanged, this, [this](int v) {
    m_vScrollPx = v;
    update();
  });
  m_media = new TimelineMediaCache(this);
  connect(m_media, &TimelineMediaCache::mediaReady, this, qOverload<>(&QWidget::update));
  connect(this, &TimelineWidget::viewChanged, this, &TimelineWidget::scheduleVisibleMedia);
  connect(this, &TimelineWidget::clipsChanged, this, &TimelineWidget::scheduleVisibleMedia);
  connect(this, &TimelineWidget::clipsChanged, this, [this] { invalidateSequenceTrackCache(); });
  connect(this, &TimelineWidget::tracksChanged, this, [this] { invalidateSequenceTrackCache(); });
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
  return vs::timeline::clipDecodePath(c.path, c.masterPath);
}

QString TimelineWidget::clipWaveformPath(const TimelineClip &c) {
  return vs::timeline::clipWaveformPath(c.path, c.masterPath);
}

void TimelineWidget::invalidateMediaForClip(const TimelineClip &c) {
  if (!m_media)
    return;
  const QString decode = clipDecodePath(c);
  const QString wave = clipWaveformPath(c);
  m_media->invalidateFilmstrip(decode, c.sourceIn, c.duration);
  m_media->invalidatePath(decode);
  if (wave != decode)
    m_media->invalidatePath(wave);
  if (decode != c.path) {
    m_media->invalidateFilmstrip(c.path, c.sourceIn, c.duration);
    m_media->invalidatePath(c.path);
  }
  if (!c.masterPath.isEmpty() && c.masterPath != decode && c.masterPath != wave)
    m_media->invalidatePath(c.masterPath);
}

void TimelineWidget::refreshVisibleMediaPreviews() {
  scheduleVisibleMedia();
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
    return timelineTrackOrderLess(a, b);
  });
  m_tracks = next;
  invalidateSequenceTrackCache();
  setMinimumHeight(minimumUsefulHeight());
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

int TimelineWidget::minimumUsefulHeight() const {
  return vs::theme::rulerH + 2 * vs::theme::trackRowH + 48;
}

QSize TimelineWidget::sizeHint() const { return QSize(400, preferredHeight()); }

QSize TimelineWidget::minimumSizeHint() const { return QSize(200, minimumUsefulHeight()); }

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

int TimelineWidget::firstUnlockedAudioTrackId() const {
  return firstUnlockedAudioTrack(trackRefs());
}

void TimelineWidget::ensureTracksVisible(int trackIdA, int trackIdB) {
  const int rowA = trackRow(trackIdA);
  const int rowB = trackIdB >= 0 ? trackRow(trackIdB) : rowA;
  if (rowA < 0 && rowB < 0)
    return;
  const int first = rowA >= 0 ? rowA : rowB;
  const int last = rowB >= 0 ? rowB : rowA;
  updateScrollRange();
  const int hBarH = m_hScroll ? qMax(12, m_hScroll->sizeHint().height()) : 14;
  const int viewH = qMax(1, height() - vs::theme::rulerH - hBarH - kAddTrackButtonsH);
  const int next = vs::scrollToShowRows(first, last, vs::theme::trackRowH, viewH, m_vScrollPx);
  if (m_vScroll)
    m_vScroll->setValue(next);
  else
    m_vScrollPx = next;
  update();
}

void TimelineWidget::addTrack(const QString &type) { addTrackInternal(type, true); }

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
  const LaneResolve r = resolveLane(incoming, intervalsExcept(clipBeforeResolve.id), trackRefs(),
                                    ty, requestedTrack, kMaxTracksPerType, nextTrackId());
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
  invalidateSequenceTrackCache();
  if (m_clips.isEmpty())
    m_playhead = 0;
  else
    m_playhead = clampToSpan(m_playhead);
  QSet<QString> keep;
  for (const TimelineClip &c : m_clips) {
    if (m_selectedIds.contains(c.id) || c.id == m_selectedId)
      keep.insert(c.id);
  }
  m_selectedIds = keep;
  if (!m_selectedIds.contains(m_selectedId))
    m_selectedId = m_selectedIds.isEmpty() ? QString() : *m_selectedIds.constBegin();
  updateScrollRange();
  queueVisibleMedia();
  update();
  emit clipsChanged();
}

void TimelineWidget::queueVisibleMedia() {
  scheduleVisibleMedia();
  if (m_mediaScheduleQueued)
    return;
  m_mediaScheduleQueued = true;
  QTimer::singleShot(0, this, [this] {
    m_mediaScheduleQueued = false;
    scheduleVisibleMedia();
  });
}

void TimelineWidget::scheduleVisibleMedia() {
  if (!m_media || m_dragMode != DragMode::None)
    return;
  const int labelW = vs::theme::trackLabelW;
  const int right = width() - vBarWidth();
  const double viewT0 = xToTime(labelW);
  const double viewT1 = xToTime(right);

  // La cola se vacía en serie, así que el orden de encolado es la prioridad:
  // lo que el usuario está mirando (bajo el cabezal) va primero.
  QVector<const TimelineClip *> visible;
  visible.reserve(m_clips.size());
  for (const TimelineClip &c : m_clips) {
    const int x = timeToX(c.start);
    const int xEnd = timeToX(c.start + c.duration);
    if (xEnd < labelW || x > right)
      continue;
    visible.push_back(&c);
  }
  const double playhead = m_playhead;
  std::sort(visible.begin(), visible.end(),
            [playhead](const TimelineClip *a, const TimelineClip *b) {
              const auto gap = [playhead](const TimelineClip *c) {
                if (playhead < c->start)
                  return c->start - playhead;
                const double end = c->start + c->duration;
                return playhead > end ? playhead - end : 0.0;
              };
              return gap(a) < gap(b);
            });

  for (const TimelineClip *c : visible) {
    const vs::timeline::PreviewWindow win = vs::timeline::clipPreviewWindow(
        c->start, c->duration, c->sourceIn, c->speed, viewT0, viewT1);
    if (!vs::timeline::previewWindowValid(win))
      continue;
    if (isVideoTrack(c->track))
      m_media->requestFilmstrip(clipDecodePath(*c), win.sourceIn, win.duration);
    else
      m_media->requestWaveform(clipWaveformPath(*c));
  }
}

void TimelineWidget::setPlayhead(double seconds) {
  const int oldX = timeToX(m_playhead);
  m_playhead = clampToSpan(seconds);
  const int newX = timeToX(m_playhead);
  if (oldX == newX)
    return;
  if (m_dragMode != DragMode::None) {
    update();
    return;
  }
  const int scrollH = m_hScroll ? m_hScroll->height() : 0;
  const int margin = 8;
  const int left = qMax(0, qMin(oldX, newX) - margin);
  const int right = qMin(width(), qMax(oldX, newX) + margin);
  update(QRect(left, 0, qMax(1, right - left), qMax(1, height() - scrollH)));
}

void TimelineWidget::setPixelsPerSecond(double pps) {
  m_pps = qBound(5.0, pps, 400.0);
  updateScrollRange();
  update();
  emit viewChanged();
}

void TimelineWidget::setFilmstripRepeat(bool on) {
  if (m_filmstripRepeat == on)
    return;
  m_filmstripRepeat = on;
  update();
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
  const int y = trackLaneY(row);
  const int btn = vs::theme::trackHeaderBtn;
  const int x = vs::theme::trackLabelW - 8 - btn - 4 - btn;
  return QRect(x, y + (vs::theme::trackRowH - btn) / 2, btn, btn);
}

QRect TimelineWidget::lockBtnRect(int row) const {
  const int y = trackLaneY(row);
  const int btn = vs::theme::trackHeaderBtn;
  const int x = vs::theme::trackLabelW - 8 - btn;
  return QRect(x, y + (vs::theme::trackRowH - btn) / 2, btn, btn);
}

int TimelineWidget::addButtonsY() const {
  const int scrollH = m_hScroll ? qMax(12, m_hScroll->sizeHint().height()) : 14;
  int y = trackLaneY(m_tracks.size()) + 4;
  const int maxY = height() - scrollH - kAddTrackButtonsH;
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
  if (y < vs::theme::rulerH || y >= addButtonsY())
    return -1;
  return vs::trackRowAtY(vs::theme::rulerH, vs::theme::trackRowH, m_vScrollPx, m_tracks.size(), y);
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

double TimelineWidget::timeAtWidgetX(int x) const { return clampToSpan(snapTime(xToTime(x))); }

double TimelineWidget::rawTimeAtWidgetX(int x) const { return clampToSpan(xToTime(x)); }

int TimelineWidget::widgetXForTime(double t) const { return timeToX(t); }

void TimelineWidget::setEmptyHint(const QString &text) {
  m_emptyHint = text;
  update();
}

vs::TimelineView TimelineWidget::view() const { return {m_pps, m_scroll, vs::theme::trackLabelW}; }

double TimelineWidget::xToTime(int x) const { return vs::xToTime(view(), x); }

int TimelineWidget::timeToX(double t) const { return vs::timeToX(view(), t); }

double TimelineWidget::snapTime(double t) const {
  if (!m_snap)
    return t;
  vs::SnapResolver snap(t, vs::snapThresholdSec(vs::theme::snapPx, m_pps));
  snap.offer(m_playhead);
  for (const TimelineClip &c : m_clips) {
    snap.offer(c.start);
    snap.offer(c.start + c.duration);
  }
  for (const TimelineMarker &m : m_markers)
    snap.offer(m.time);
  return snap.result();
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

double TimelineWidget::clampToSpan(double t) const { return qBound(0.0, t, spanSeconds()); }

void TimelineWidget::updateScrollRange() {
  if (!m_hScroll)
    return;
  const int hBarH = qMax(12, m_hScroll->sizeHint().height());
  const int viewH = qMax(1, height() - vs::theme::rulerH - hBarH - kAddTrackButtonsH);
  const int contentH = vs::tracksContentHeight(m_tracks.size(), vs::theme::trackRowH);
  const int maxV = vs::maxVerticalScroll(contentH, viewH);
  if (m_vScroll) {
    QSignalBlocker bv(m_vScroll);
    m_vScroll->setRange(0, maxV);
    m_vScroll->setPageStep(viewH);
    m_vScroll->setSingleStep(vs::theme::trackRowH);
    if (m_vScrollPx > maxV)
      m_vScrollPx = maxV;
    m_vScroll->setValue(m_vScrollPx);
    m_vScroll->setVisible(maxV > 0);
  }
  layoutScrollBars();
  const int viewW = qMax(1, width() - vs::theme::trackLabelW - vBarWidth());
  const int maxScroll = qMax(0, int(std::ceil(spanSeconds() * m_pps)) - viewW);
  QSignalBlocker b(m_hScroll);
  m_hScroll->setRange(0, maxScroll);
  m_hScroll->setPageStep(viewW);
  if (m_scroll > maxScroll)
    m_scroll = maxScroll;
  m_hScroll->setValue(int(m_scroll));
  // `paintEvent` llama aquí en cada repintado. Emitir sin condición encadenaba
  // `viewChanged` -> `scheduleVisibleMedia`, reencolando ffmpeg por frame.
  const bool viewportMoved = maxScroll != m_lastMaxScroll || viewW != m_lastViewW ||
                             !qFuzzyCompare(m_scroll + 1.0, m_lastViewScroll + 1.0);
  if (!viewportMoved)
    return;
  m_lastMaxScroll = maxScroll;
  m_lastViewW = viewW;
  m_lastViewScroll = m_scroll;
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
  const int row = headerRowAtY(y);
  if (row < 0)
    return -1;
  return m_tracks[row].id;
}

int TimelineWidget::trackLaneY(int row) const {
  return vs::trackRowY(vs::theme::rulerH, vs::theme::trackRowH, m_vScrollPx, row);
}

int TimelineWidget::vBarWidth() const {
  return (m_vScroll && m_vScroll->isVisible()) ? m_vScroll->sizeHint().width() : 0;
}

void TimelineWidget::layoutScrollBars() {
  if (!m_hScroll)
    return;
  const int h = qMax(12, m_hScroll->sizeHint().height());
  const int vW = vBarWidth();
  m_hScroll->setGeometry(vs::theme::trackLabelW, height() - h,
                         qMax(1, width() - vs::theme::trackLabelW - vW), h);
  if (m_vScroll && m_vScroll->isVisible())
    m_vScroll->setGeometry(width() - vW, vs::theme::rulerH, vW,
                           qMax(1, height() - vs::theme::rulerH - h));
}

QVector<TimelineInterval> TimelineWidget::clipIntervals() const {
  QVector<TimelineInterval> out;
  out.reserve(m_clips.size());
  for (const TimelineClip &c : m_clips)
    out.push_back({c.id, c.track, c.start, c.duration});
  return out;
}

void TimelineWidget::clearDropPlan() {
  m_dropPlanActive = false;
  m_dropPlan = {};
  m_dropPreviewDuration = 3.0;
  m_ghostFromLibrary = false;
  m_titleDropHover = false;
  m_snapGuide = -1;
}

bool TimelineWidget::mimeIsAsset(const QMimeData *mime) {
  return mime && mime->hasFormat(QStringLiteral("application/x-studio-asset"));
}

bool TimelineWidget::mimeIsTitle(const QMimeData *mime) {
  return mime && mime->hasFormat(QStringLiteral("application/x-studio-text-preset"));
}

void TimelineWidget::setMoveGhost(double start, int destTrack) {
  const TimelineClip *clip = nullptr;
  for (const TimelineClip &c : m_clips) {
    if (c.id == m_dragId) {
      clip = &c;
      break;
    }
  }
  if (!clip) {
    clearDropPlan();
    return;
  }
  const QString ty = trackType(clip->track);
  int aim = destTrack;
  if (aim < 0 || trackType(aim) != ty)
    aim = clip->track;
  TimelineInterval incoming{clip->id, clip->track, qMax(0.0, start), clip->duration};
  m_dropPlan = vs::planDrop(incoming, intervalsExcept(clip->id), trackRefs(), ty, aim,
                            kMaxTracksPerType, nextTrackId());
  m_dropPlanActive = true;
  m_ghostFromLibrary = false;
  m_ghostType = ty;
  m_dropPreviewDuration = clip->duration;
  m_snapGuide = m_dropPlan.start;
}

void TimelineWidget::setLibraryGhost(const QPoint &pos, const QMimeData *mime) {
  int aim = trackAtY(pos.y());
  if (aim < 0)
    aim = 0;
  m_dropPreviewDuration = dropPreviewDuration(mime);
  const QString ty = trackType(aim);
  TimelineInterval incoming{{}, aim, dropTimeAt(pos), m_dropPreviewDuration};
  m_dropPlan = vs::planDrop(incoming, clipIntervals(), trackRefs(), ty, aim, kMaxTracksPerType,
                            nextTrackId());
  m_dropPlanActive = true;
  m_ghostFromLibrary = true;
  m_ghostType = ty;
  m_titleDropHover = false;
  m_snapGuide = m_dropPlan.start;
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
  const vs::TimelineHit hit =
      vs::hitTestTimeline(pos.x(), trackAtY(pos.y()), timeToX(m_playhead), clipIntervals(), view(),
                          vs::theme::trimHandlePx, vs::theme::playheadHitPx);
  if (outClip && hit.clipIndex >= 0 && hit.clipIndex < m_clips.size())
    *outClip = const_cast<TimelineClip *>(&m_clips[hit.clipIndex]);
  return hit.kind;
}

void TimelineWidget::selectClipAt(const QPoint &pos) {
  TimelineClip *c = nullptr;
  const HitTarget hit = hitTestDetailed(pos, &c);
  if ((hit == HitTarget::Body || hit == HitTarget::TrimLeft || hit == HitTarget::TrimRight) && c)
    selectClip(c->id);
  else
    clearSelection();
}

void TimelineWidget::keyPressEvent(QKeyEvent *event) {
  if (event->key() == Qt::Key_Delete || event->key() == Qt::Key_Backspace) {
    if (event->modifiers() & Qt::ShiftModifier)
      liftDeleteSelected();
    else
      rippleDeleteSelected();
    event->accept();
    return;
  }
  if ((event->key() == Qt::Key_S || event->key() == Qt::Key_B) && m_tool == Select) {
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
  if (m_dragMode == DragMode::ClipMove) {
    setCursor(m_dropPlanActive && m_dropPlan.kind == vs::DropKind::Blocked ? Qt::ForbiddenCursor
                                                                           : Qt::ClosedHandCursor);
    return;
  }
  if (m_dragMode == DragMode::Playhead || m_dragMode == DragMode::TrimLeft ||
      m_dragMode == DragMode::TrimRight) {
    setCursor(m_dragMode == DragMode::Playhead ? Qt::SplitHCursor : Qt::SizeHorCursor);
    return;
  }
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
  if (hit == HitTarget::TrimLeft || hit == HitTarget::TrimRight)
    setCursor(Qt::SizeHorCursor);
  else if (hit == HitTarget::Playhead)
    setCursor(Qt::SplitHCursor);
  else if (hit == HitTarget::Body && m_tool == Select)
    setCursor(Qt::OpenHandCursor);
  else
    setCursor(Qt::ArrowCursor);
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
  const double t = snapTime(xToTime(int(event->position().x())));
  if (m_tool == Razor) {
    const int track = trackAtY(event->pos().y());
    const double cut = clampToSpan(t);
    applyRazor(cut, track);
    emit razorAt(cut, track);
    return;
  }
  TimelineClip *hit = nullptr;
  const HitTarget edge = hitTestDetailed(event->pos(), &hit);
  auto seekHeadToClick = [this, t] {
    m_playhead = clampToSpan(t);
    emit playheadChanged(m_playhead);
  };
  if (edge == HitTarget::TrimLeft && hit) {
    if (clipOrLinkLocked(hit->id))
      return;
    seekHeadToClick();
    selectClip(hit->id);
    m_dragMode = DragMode::TrimLeft;
    m_dragId = hit->id;
    m_dragOrigin = t;
    m_trimOrigStart = hit->start;
    m_trimOrigSourceIn = hit->sourceIn;
    m_trimOrigDuration = hit->duration;
    m_trimLinkedId = hit->linkedId;
    pushUndo();
    update();
    grabMouse();
    event->accept();
    return;
  }
  if (edge == HitTarget::TrimRight && hit) {
    if (clipOrLinkLocked(hit->id))
      return;
    seekHeadToClick();
    selectClip(hit->id);
    m_dragMode = DragMode::TrimRight;
    m_dragId = hit->id;
    m_dragOrigin = t;
    m_trimOrigStart = hit->start;
    m_trimOrigSourceIn = hit->sourceIn;
    m_trimOrigDuration = hit->duration;
    m_trimLinkedId = hit->linkedId;
    pushUndo();
    update();
    grabMouse();
    event->accept();
    return;
  }
  if (edge == HitTarget::Body && hit) {
    seekHeadToClick();
    selectClip(hit->id, event->modifiers());
    if (!(event->modifiers() & (Qt::ControlModifier | Qt::ShiftModifier)) &&
        !clipOrLinkLocked(hit->id)) {
      m_dragMode = DragMode::ClipMove;
      m_dragId = hit->id;
      m_dragOrigin = t;
      m_dragClipStart = hit->start;
      m_dragMoved = false;
      grabMouse();
    }
    update();
    event->accept();
    return;
  }
  if (edge == HitTarget::Playhead) {
    m_dragMode = DragMode::Playhead;
    m_playhead = clampToSpan(t);
    emit playheadChanged(m_playhead);
    grabMouse();
    event->accept();
    update();
    return;
  }
  clearSelection();
  m_dragMode = DragMode::Playhead;
  m_playhead = clampToSpan(t);
  emit playheadChanged(m_playhead);
  grabMouse();
  event->accept();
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
                  ? (m_tracks[row].muted
                         ? (m_tracks[row].id == 0
                                ? QStringLiteral("Activar audio de esta pista de vídeo")
                                : QStringLiteral("Incluir esta pista de vídeo en el export"))
                         : (m_tracks[row].id == 0
                                ? QStringLiteral(
                                      "Silencia el audio de esta pista; el vídeo se exporta igual.")
                                : QStringLiteral("No superpone esta pista de vídeo en el export.")))
                  : (m_tracks[row].muted
                         ? QStringLiteral("Activar mezcla de audio extra")
                         : QStringLiteral("No mezclar extras de audio en preview ni export."));
      } else if (lockBtnRect(row).contains(event->pos())) {
        tipKey = QStringLiteral("l%1").arg(row);
        tip = m_tracks[row].locked ? QStringLiteral("Desbloquear pista")
                                   : QStringLiteral("Bloquear pista (no recorta ni mueve)");
      }
    } else if (addVideoTrackRect().contains(event->pos())) {
      tipKey = QStringLiteral("addv");
      tip =
          QStringLiteral("Añadir pista de vídeo (se superpone en la vista previa y en el export)");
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
  hitTestDetailed(event->position().toPoint(), &hover);
  m_hoverId = hover ? hover->id : QString();
  if (m_dragMode == DragMode::None) {
    update();
    return;
  }
  event->accept();
  int x = int(event->position().x());
  if (x < vs::theme::trackLabelW)
    x = vs::theme::trackLabelW;
  const double t = snapTime(xToTime(x));
  m_snapGuide = t;
  if (m_dragMode == DragMode::Playhead) {
    m_playhead = clampToSpan(t);
    emit playheadChanged(m_playhead);
    update();
    return;
  }
  if (m_dragMode == DragMode::ClipMove) {
    m_dragMoved = true;
    const double newStart = qMax(0.0, m_dragClipStart + (t - m_dragOrigin));
    setMoveGhost(newStart, trackAtY(int(event->position().y())));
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

void TimelineWidget::mouseReleaseEvent(QMouseEvent *event) {
  if (mouseGrabber() == this)
    releaseMouse();
  if (event)
    event->accept();
  const bool trimCommit =
      m_dragMoved && (m_dragMode == DragMode::TrimLeft || m_dragMode == DragMode::TrimRight);
  if (m_dragMoved && m_dragMode == DragMode::ClipMove && !m_dragId.isEmpty() && m_dropPlanActive &&
      m_dropPlan.kind != vs::DropKind::Blocked) {
    pushUndo();
    applyLaneResolve(m_dragId, m_dropPlan.aimTrack, m_dropPlan.start);
  }
  if (trimCommit) {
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
  m_dragMoved = false;
  clearDropPlan();
  if (trimCommit)
    emit clipsChanged();
  scheduleVisibleMedia();
  update();
}

void TimelineWidget::leaveEvent(QEvent *) {
  m_headerTipKey.clear();
  QToolTip::hideText();
  setCursor(Qt::ArrowCursor);
}

void TimelineWidget::dragEnterEvent(QDragEnterEvent *event) {
  if (mimeIsAsset(event->mimeData())) {
    event->acceptProposedAction();
    setLibraryGhost(event->position().toPoint(), event->mimeData());
    update();
    return;
  }
  if (mimeIsTitle(event->mimeData())) {
    event->acceptProposedAction();
    m_titleDropHover = true;
    update();
  }
}

void TimelineWidget::dragMoveEvent(QDragMoveEvent *event) {
  if (mimeIsAsset(event->mimeData())) {
    event->acceptProposedAction();
    setLibraryGhost(event->position().toPoint(), event->mimeData());
    update();
    return;
  }
  if (mimeIsTitle(event->mimeData())) {
    event->acceptProposedAction();
    m_titleDropHover = true;
    update();
    return;
  }
  event->ignore();
}

void TimelineWidget::dragLeaveEvent(QDragLeaveEvent *) {
  clearDropPlan();
  update();
}

void TimelineWidget::dropEvent(QDropEvent *event) {
  if (mimeIsTitle(event->mimeData())) {
    clearDropPlan();
    emit textPresetDropped();
    event->acceptProposedAction();
    update();
    return;
  }
  if (!mimeIsAsset(event->mimeData())) {
    clearDropPlan();
    update();
    return;
  }
  setLibraryGhost(event->position().toPoint(), event->mimeData());
  const vs::DropPlan plan = m_dropPlan;
  const QByteArray id = event->mimeData()->data(QStringLiteral("application/x-studio-asset"));
  clearDropPlan();
  if (plan.kind == vs::DropKind::Blocked || id.isEmpty()) {
    event->ignore();
    update();
    return;
  }
  emit assetDropped(QString::fromUtf8(id), plan.start, plan.aimTrack);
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
    event->accept();
    return;
  }

  const QPoint pixel = event->pixelDelta();
  const QPoint angle = event->angleDelta();
  const int dx = !pixel.isNull() ? pixel.x() : angle.x();
  const int dy = !pixel.isNull() ? pixel.y() : angle.y();
  const bool overLabels = event->position().x() < vs::theme::trackLabelW;
  const bool shift = event->modifiers() & Qt::ShiftModifier;

  auto applyH = [this](int delta) {
    m_scroll = qMax(0.0, m_scroll - delta);
    updateScrollRange();
    if (m_hScroll)
      m_hScroll->setValue(int(m_scroll));
  };
  auto applyV = [this](int delta) {
    if (m_vScroll)
      m_vScroll->setValue(m_vScroll->value() - delta);
  };

  if (shift || overLabels) {
    applyV(dy != 0 ? dy : dx);
  } else if (dx != 0) {
    applyH(dx);
    if (dy != 0)
      applyV(dy);
  } else {
    applyH(dy);
  }
  update();
  event->accept();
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
  return programClipAt(t);
}

const TimelineClip *TimelineWidget::programClipAt(double t) const {
  const QString id = vs::previewProgramClipId(t, m_clips, m_tracks);
  if (id.isEmpty())
    return nullptr;
  for (const TimelineClip &c : m_clips) {
    if (c.id == id)
      return &c;
  }
  return nullptr;
}

int TimelineWidget::sequenceTrackId() const {
  if (!m_sequenceTrackDirty)
    return m_sequenceTrackCached;
  QVector<TimelineInterval> intervals;
  intervals.reserve(m_clips.size());
  for (const TimelineClip &c : m_clips)
    intervals.push_back({c.id, c.track, c.start, c.duration});
  m_sequenceTrackCached = ::sequenceTrackId(intervals, trackRefs());
  m_sequenceTrackDirty = false;
  return m_sequenceTrackCached;
}

bool TimelineWidget::playheadInGap(double t) const {
  return vs::previewHasVideoGap(t, m_clips, m_tracks);
}

bool TimelineWidget::playheadInGap(double t, int trackId) const {
  if (m_clips.isEmpty())
    return true;
  return clipAtTime(t, trackId) == nullptr;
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
  startAsyncDurationProbe(assetId);
  return 3.0;
}

void TimelineWidget::startAsyncDurationProbe(const QString &assetId) const {
  if (assetId.isEmpty())
    return;
  if (m_dropProbePending.contains(assetId) || m_dropDurationByAsset.contains(assetId))
    return;
  m_dropProbePending.insert(assetId);
  QPointer<TimelineWidget> self(const_cast<TimelineWidget *>(this));
  runIo([self, assetId] {
    const double dur = EngineBridge::assetDuration(assetId);
    QMetaObject::invokeMethod(
        qApp,
        [self, assetId, dur] {
          if (!self)
            return;
          self->m_dropProbePending.remove(assetId);
          if (dur > 0.01)
            self->m_dropDurationByAsset.insert(assetId, dur);
          if (self->m_dropPlanActive && self->m_ghostFromLibrary) {
            if (dur > 0.01)
              self->m_dropPreviewDuration = dur;
            self->update();
          }
        },
        Qt::QueuedConnection);
  });
}

double TimelineWidget::mappedSourceTime(double t, int trackId) const {
  const TimelineClip *c = clipAtTime(t, trackId);
  if (!c)
    return 0;
  return qMax(0.0, vs::sourceFromTimeline(c->start, c->sourceIn, t, c->speed));
}

double TimelineWidget::concatDuration() const {
  // Corte clock / title anim: timeline time including empty spans (background).
  return spanSeconds();
}

double TimelineWidget::concatTimeAt(double t) const { return qBound(0.0, t, concatDuration()); }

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
  const int right = width() - vBarWidth() - 24;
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
  updateScrollRange();
  layoutScrollBars();
  queueVisibleMedia();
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
  if (!isClipSelected(clip->id))
    selectClip(clip->id);
  else {
    m_selectedId = clip->id;
    emitSelectionChanged();
  }
  const bool locked = clipOrLinkLocked(clip->id);
  QMenu menu(this);
  auto *split = menu.addAction(QStringLiteral("Cortar en el cabezal"));
  split->setShortcut(QKeySequence(Qt::Key_B));
  split->setEnabled(!locked);
  auto *copy = menu.addAction(QStringLiteral("Copiar"));
  copy->setShortcut(QKeySequence::Copy);
  auto *dup = menu.addAction(QStringLiteral("Duplicar"));
  dup->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_D));
  dup->setEnabled(!locked);
  auto *del = menu.addAction(QStringLiteral("Borrar clip (ripple · Supr)"));
  del->setToolTip(QStringLiteral("Elimina el clip y acerca los siguientes en el tiempo"));
  del->setShortcut(QKeySequence::Delete);
  del->setEnabled(!locked);
  auto *lift = menu.addAction(QStringLiteral("Quitar clip (dejar hueco · Mayús+Supr)"));
  lift->setToolTip(QStringLiteral("Elimina el clip y deja el hueco (fondo)"));
  lift->setShortcut(QKeySequence(Qt::SHIFT | Qt::Key_Delete));
  lift->setEnabled(!locked);
  auto *unlink = menu.addAction(QStringLiteral("Desvincular audio"));
  unlink->setEnabled(!locked && !clip->linkedId.isEmpty());
  auto *link = menu.addAction(QStringLiteral("Vincular A/V"));
  link->setEnabled(!locked && clip->linkedId.isEmpty());
  menu.addSeparator();
  auto *mark = menu.addAction(QStringLiteral("Añadir marcador"));
  const QAction *chosen = menu.exec(globalPos);
  if (chosen == split)
    splitAtPlayhead();
  else if (chosen == copy)
    copySelected();
  else if (chosen == dup)
    duplicateSelected();
  else if (chosen == del)
    rippleDeleteSelected();
  else if (chosen == lift)
    liftDeleteSelected();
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
    const QString name =
        QInputDialog::getText(this, QStringLiteral("Marcador"), QStringLiteral("Nombre"),
                              QLineEdit::Normal, m_markers[index].label, &ok);
    if (ok)
      renameMarkerAt(index, name.trimmed());
  }
}
