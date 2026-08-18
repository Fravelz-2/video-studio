#include "ui/TimelineWidget.h"
#include "ui/Theme.h"

#include <QKeyEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QPolygon>
#include <QWheelEvent>
#include <QEvent>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QHash>
#include <QMimeData>
#include <QSet>
#include <QtMath>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(120);
  setMouseTracking(true);
  setFocusPolicy(Qt::StrongFocus);
  setAcceptDrops(true);
  m_tracks = {
      {0, QStringLiteral("video"), false, false},
      {2, QStringLiteral("audio"), false, false},
  };
}

void TimelineWidget::setTracks(const QVector<TimelineTrack> &tracks) {
  Q_UNUSED(tracks);
  m_tracks = {
      {0, QStringLiteral("video"), false, false},
      {2, QStringLiteral("audio"), false, false},
  };
  update();
}

void TimelineWidget::setClips(const QVector<TimelineClip> &clips) {
  m_clips = clips;
  if (m_clips.isEmpty())
    m_playhead = 0;
  update();
  emit clipsChanged();
}

void TimelineWidget::setPlayhead(double seconds) {
  const int oldX = timeToX(m_playhead);
  m_playhead = seconds;
  if (oldX == timeToX(m_playhead))
    return;
  update();
}

void TimelineWidget::setPixelsPerSecond(double pps) {
  m_pps = qBound(5.0, pps, 400.0);
  update();
}

void TimelineWidget::addMarker(double t, const QString &label) {
  TimelineMarker m;
  m.time = t;
  m.label = label;
  m_markers.push_back(m);
  update();
}

void TimelineWidget::setWorkArea(double a, double b) {
  m_workA = a;
  m_workB = b;
  update();
}

void TimelineWidget::setEmptyHint(const QString &text) {
  m_emptyHint = text;
  update();
}

void TimelineWidget::applyRazor(double seconds, int track) {
  QString hitId;
  for (const TimelineClip &c : m_clips) {
    if (c.track == track && seconds > c.start && seconds < c.start + c.duration) {
      hitId = c.id;
      break;
    }
  }
  if (hitId.isEmpty())
    return;
  pushUndo();
  QString linkedId;
  for (const TimelineClip &c : m_clips) {
    if (c.id == hitId) {
      linkedId = c.linkedId;
      break;
    }
  }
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
    b.id = c.id + QStringLiteral("_b");
    a.duration = splitOffset;
    b.start = seconds;
    b.sourceIn = c.sourceIn + splitOffset;
    b.duration = c.start + c.duration - seconds;
    if (a.duration > 0.01)
      next.push_back(a);
    if (b.duration > 0.01)
      next.push_back(b);
  }
  QHash<QString, QString> linkedOf;
  for (const TimelineClip &c : next)
    linkedOf.insert(c.id, c.linkedId);
  for (TimelineClip &c : next) {
    if (!c.id.endsWith(QLatin1String("_b")))
      continue;
    const QString aId = c.id.chopped(2);
    const QString aLinked = linkedOf.value(aId);
    if (!aLinked.isEmpty())
      c.linkedId = aLinked + QStringLiteral("_b");
  }
  m_clips = next;
  update();
  emit clipsChanged();
}

void TimelineWidget::pushUndo() {
  m_undo.push_back(m_clips);
  if (m_undo.size() > 32)
    m_undo.removeFirst();
  m_redo.clear();
  emit editStateChanged();
}

void TimelineWidget::clearEditHistory() {
  m_undo.clear();
  m_redo.clear();
  emit editStateChanged();
}

void TimelineWidget::undo() {
  if (m_undo.isEmpty())
    return;
  m_redo.push_back(m_clips);
  m_clips = m_undo.takeLast();
  update();
  emit clipsChanged();
  emit editStateChanged();
}

void TimelineWidget::redo() {
  if (m_redo.isEmpty())
    return;
  m_undo.push_back(m_clips);
  m_clips = m_redo.takeLast();
  update();
  emit clipsChanged();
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
  const double grid = 0.1;
  double best = qRound(t / grid) * grid;
  double bestDist = qAbs(t - best);
  const double playDist = qAbs(t - m_playhead);
  if (playDist < 0.05 && playDist < bestDist) {
    best = m_playhead;
    bestDist = playDist;
  }
  for (const TimelineClip &c : m_clips) {
    for (double edge : {c.start, c.start + c.duration}) {
      const double d = qAbs(t - edge);
      if (d < 0.05 && d < bestDist) {
        best = edge;
        bestDist = d;
      }
    }
  }
  for (const TimelineMarker &m : m_markers) {
    const double d = qAbs(t - m.time);
    if (d < 0.05 && d < bestDist) {
      best = m.time;
      bestDist = d;
    }
  }
  return best;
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

void TimelineWidget::unlinkSelected() {
  if (m_selectedId.isEmpty())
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
  QWidget::keyPressEvent(event);
}

void TimelineWidget::updateCursorFromPos(const QPoint &pos) {
  if (pos.x() < vs::theme::trackLabelW) {
    setCursor(Qt::ArrowCursor);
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
  if (tr >= 0 && tr < tracks.size()) {
    const QString &t = tracks[tr].type;
    if (t == QLatin1String("video"))
      return QStringLiteral("Vídeo");
    if (t == QLatin1String("audio"))
      return QStringLiteral("Audio");
  }
  return tr == 0 ? QStringLiteral("Vídeo") : QStringLiteral("Audio");
}

static QColor clipColor(int track) {
  if (track != 0)
    return vs::theme::audioSoft();
  return vs::theme::accentSoft();
}

static QColor clipBorder(int track) {
  if (track != 0)
    return vs::theme::audio();
  return vs::theme::accent();
}

void TimelineWidget::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.fillRect(rect(), vs::theme::panel());

  const int trackH = vs::theme::trackRowH;
  const int header = vs::theme::rulerH;
  const int tracks = qMax(1, m_tracks.size());
  const int labelW = vs::theme::trackLabelW;

  // Label column background
  p.fillRect(0, 0, labelW, height(), vs::theme::panelElevated());
  p.setPen(vs::theme::border());
  p.drawLine(labelW, 0, labelW, height());

  // Ruler labels corner
  p.setPen(vs::theme::muted());
  p.drawText(QRect(8, 0, labelW - 8, header), Qt::AlignVCenter | Qt::AlignLeft,
             QStringLiteral("Tiempo"));

  // Ruler ticks
  p.setPen(vs::theme::rulerTick());
  QFont mono = font();
  mono.setFamily(QStringLiteral("JetBrains Mono"));
  mono.setPointSize(9);
  p.setFont(mono);
  for (int x = labelW; x < width(); x += int(m_pps)) {
    const double t = xToTime(x);
    p.drawLine(x, 0, x, header);
    if (int(t * 10) % 10 == 0)
      p.drawText(x + 2, 14, QString::number(t, 'f', 0) + QStringLiteral("s"));
  }

  // Work area
  if (m_workB > m_workA) {
    QColor wa = vs::theme::accent();
    wa.setAlpha(38);
    p.fillRect(QRect(timeToX(m_workA), header, timeToX(m_workB) - timeToX(m_workA),
                      height() - header),
                wa);
  }

  // Tracks + labels
  for (int tr = 0; tr < tracks; ++tr) {
    const int y = header + tr * trackH;
    p.fillRect(labelW, y, width() - labelW, trackH - 2, vs::theme::trackBg());
    p.setPen(vs::theme::border());
    p.drawLine(labelW, y + trackH - 2, width(), y + trackH - 2);
    p.setPen(vs::theme::muted());
    QFont lf = font();
    lf.setPointSize(10);
    p.setFont(lf);
    p.drawText(QRect(8, y, labelW - 12, trackH), Qt::AlignVCenter | Qt::AlignLeft,
               trackName(tr, m_tracks));
  }

  if (m_clips.isEmpty()) {
    p.setPen(vs::theme::muted());
    QFont hintFont = font();
    hintFont.setPointSize(10);
    p.setFont(hintFont);
    p.drawText(rect().adjusted(labelW + 16, header, -16, -8), Qt::AlignCenter, m_emptyHint);
  }

  // Clips
  for (const TimelineClip &c : m_clips) {
    const int row = trackRow(c.track);
    if (row < 0)
      continue;
    const int x = timeToX(c.start);
    const int w = qMax(4, int(c.duration * m_pps));
    if (x + w < labelW || x > width())
      continue;
    const int y = header + row * trackH + vs::theme::clipPadTop;
    const int h = vs::theme::clipBodyH;
    const bool selected = c.id == m_selectedId;
    p.fillRect(x, y, w, h, clipColor(c.track));
    p.setPen(QPen(selected ? vs::theme::foreground() : clipBorder(c.track),
                    selected ? 2 : 1));
    p.drawRect(x, y, w, h);
    if (!c.linkedId.isEmpty()) {
      p.setPen(vs::theme::accent());
      p.drawLine(x + 3, y + 3, x + 10, y + 3);
    }
    p.setPen(vs::theme::foreground());
    p.drawText(QRect(x + 6, y, w - 12, h), Qt::AlignVCenter | Qt::AlignLeft, c.label);
  }

  // Markers
  p.setPen(QColor(220, 180, 60));
  for (const TimelineMarker &m : m_markers) {
    const int x = timeToX(m.time);
    if (x < labelW || x > width())
      continue;
    p.drawLine(x, header, x, height());
  }

  // Playhead (hidden when empty)
  if (!m_clips.isEmpty()) {
    const int px = timeToX(m_playhead);
    p.setPen(QPen(vs::theme::accent(), 2));
    p.drawLine(px, 0, px, height());
    const int d = 6;
    QPolygon diamond;
    diamond << QPoint(px, header - d) << QPoint(px + d, header)
            << QPoint(px, header + d) << QPoint(px - d, header);
    p.setBrush(vs::theme::accent());
    p.drawPolygon(diamond);
  }
}

void TimelineWidget::mousePressEvent(QMouseEvent *event) {
  if (event->pos().x() < vs::theme::trackLabelW)
    return;
  const double t = snapTime(xToTime(event->pos().x()));
  if (m_tool == Razor) {
    const int track = trackAtY(event->pos().y());
    applyRazor(t, track);
    emit razorAt(t, track);
    return;
  }
  TimelineClip *hit = nullptr;
  const HitTarget edge = hitTestDetailed(event->pos(), &hit);
  if (edge == HitTarget::LeftEdge && hit) {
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
    m_dragMode = DragMode::ClipMove;
    m_dragId = hit->id;
    m_dragOrigin = t;
    m_dragClipStart = hit->start;
    pushUndo();
    update();
    return;
  }
  m_selectedId.clear();
  emit selectedClipChanged(m_selectedId);
  m_dragMode = DragMode::Playhead;
  m_playhead = t;
  emit playheadChanged(m_playhead);
  update();
}

void TimelineWidget::mouseMoveEvent(QMouseEvent *event) {
  updateCursorFromPos(event->pos());
  if (m_dragMode == DragMode::None || event->pos().x() < vs::theme::trackLabelW)
    return;
  const double t = snapTime(xToTime(event->pos().x()));
  if (m_dragMode == DragMode::Playhead) {
    m_playhead = t;
    emit playheadChanged(m_playhead);
    update();
    return;
  }
  if (m_dragMode == DragMode::ClipMove) {
    const double newStart = qMax(0.0, m_dragClipStart + (t - m_dragOrigin));
    QString linked;
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId) {
        linked = c.linkedId;
        c.start = newStart;
        break;
      }
    }
    if (!linked.isEmpty()) {
      for (TimelineClip &o : m_clips) {
        if (o.id == linked)
          o.start = newStart;
      }
    }
    emit clipsChanged();
    update();
    return;
  }
  if (m_dragMode == DragMode::TrimLeft) {
    const double end = m_trimOrigStart + m_trimOrigDuration;
    const double delta = t - m_dragOrigin;
    const double ns = qMin(m_trimOrigStart + delta, end - 0.05);
    const double start = qMax(0.0, ns);
    const double sourceIn = qMax(0.0, m_trimOrigSourceIn + delta);
    const double duration = qMax(0.05, end - start);
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId || (!m_trimLinkedId.isEmpty() && c.id == m_trimLinkedId)) {
        c.start = start;
        c.sourceIn = sourceIn;
        c.duration = duration;
      }
    }
    emit clipsChanged();
    update();
    return;
  }
  if (m_dragMode == DragMode::TrimRight) {
    const double duration = qMax(0.05, t - m_trimOrigStart);
    for (TimelineClip &c : m_clips) {
      if (c.id == m_dragId || (!m_trimLinkedId.isEmpty() && c.id == m_trimLinkedId)) {
        c.duration = duration;
      }
    }
    emit clipsChanged();
    update();
  }
}

void TimelineWidget::mouseReleaseEvent(QMouseEvent *) {
  m_dragMode = DragMode::None;
  m_dragId.clear();
}

void TimelineWidget::leaveEvent(QEvent *) { setCursor(Qt::ArrowCursor); }

void TimelineWidget::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasFormat(QStringLiteral("application/x-studio-asset")))
    event->acceptProposedAction();
}

void TimelineWidget::dropEvent(QDropEvent *event) {
  const QByteArray id = event->mimeData()->data(QStringLiteral("application/x-studio-asset"));
  if (id.isEmpty())
    return;
  emit assetDropped(QString::fromUtf8(id));
  event->acceptProposedAction();
}

void TimelineWidget::wheelEvent(QWheelEvent *event) {
  if (event->modifiers() & Qt::ControlModifier) {
    const double f = event->angleDelta().y() > 0 ? 1.15 : 1.0 / 1.15;
    setPixelsPerSecond(m_pps * f);
  } else {
    m_scroll = qMax(0.0, m_scroll - event->angleDelta().y());
    update();
  }
}
