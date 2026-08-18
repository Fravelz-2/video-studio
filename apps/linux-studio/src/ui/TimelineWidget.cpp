#include "ui/TimelineWidget.h"
#include "ui/Theme.h"

#include <QKeyEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QPainterPath>
#include <QPolygon>
#include <QWheelEvent>
#include <QEvent>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QHash>
#include <QMimeData>
#include <QSet>
#include <QtMath>
#include <algorithm>
#include <cmath>
#include <QUuid>
#include <QScrollBar>
#include <QResizeEvent>
#include <QSignalBlocker>
#include <QStyleOption>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(vs::theme::timelineMin);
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
  });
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
  return vs::theme::videoClip();
}

static QColor clipBorder(int track) {
  if (track != 0)
    return vs::theme::audio();
  return vs::theme::videoClipBorder();
}

void TimelineWidget::paintEvent(QPaintEvent *) {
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
  const int minLabelPx = 48;
  const int tickStep = qMax(1, int(std::ceil(minLabelPx / qMax(1.0, m_pps))));
  for (int x = labelW; x < width(); x += int(qMax(1.0, m_pps))) {
    const double t = xToTime(x);
    p.setPen(vs::theme::rulerTick());
    p.drawLine(x, 0, x, header);
    if (int(t + 0.001) % tickStep == 0)
      p.drawText(x + 2, 14, QString::number(int(t)) + QStringLiteral("s"));
  }

  for (int tr = 0; tr < tracks; ++tr) {
    const int y = header + tr * trackH;
    p.fillRect(labelW, y, width() - labelW, trackH - 2, vs::theme::trackBg());
    p.setPen(vs::theme::border());
    p.drawLine(labelW, y + trackH - 2, width(), y + trackH - 2);
    p.setPen(vs::theme::muted());
    QFont lf = font();
    lf.setPixelSize(11);
    p.setFont(lf);
    p.drawText(QRect(8, y, labelW - 12, trackH), Qt::AlignVCenter | Qt::AlignLeft,
               trackName(tr, m_tracks));
  }

  if (m_clips.isEmpty()) {
    p.setPen(vs::theme::muted());
    p.drawText(rect().adjusted(labelW + 16, header, -16, -8 - scrollH), Qt::AlignCenter,
               m_emptyHint);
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
        p.setPen(vs::theme::muted());
        p.drawText(QRect(x0 + 4, y, qMax(0, x1 - x0 - 8), h), Qt::AlignVCenter,
                   QStringLiteral("no se exporta"));
      }
      cursor = qMax(cursor, c.start + c.duration);
    }
  }

  p.setClipRect(labelW, 0, width() - labelW, height());
  for (const TimelineClip &c : m_clips) {
    const int row = trackRow(c.track);
    if (row < 0)
      continue;
    const int x = qMax(labelW, timeToX(c.start));
    const int xEnd = timeToX(c.start + c.duration);
    const int w = qMax(4, xEnd - x);
    if (xEnd < labelW || x > width())
      continue;
    const int y = header + row * trackH + vs::theme::clipPadTop;
    const int h = vs::theme::clipBodyH;
    const bool selected = c.id == m_selectedId;
    p.fillRect(x, y, w, h, clipColor(c.track));
    if (c.track == 0) {
      const QPixmap thumb = m_thumbs.value(c.path);
      if (!thumb.isNull() && w > 24)
        p.drawPixmap(QRect(x + 1, y + 1, qMin(w - 2, thumb.width()), h - 2), thumb);
    }
    p.setPen(QPen(selected ? vs::theme::foreground() : clipBorder(c.track), selected ? 2 : 1));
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
    p.setPen(vs::theme::foreground());
    p.drawText(QRect(x + 8, y, w - 16, h), Qt::AlignVCenter | Qt::AlignLeft,
               p.fontMetrics().elidedText(c.label, Qt::ElideRight, w - 16));
  }
  p.setClipping(false);

  p.setPen(QColor(220, 180, 60));
  for (const TimelineMarker &m : m_markers) {
    const int x = timeToX(m.time);
    if (x < labelW || x > width())
      continue;
    p.drawLine(x, header, x, height() - scrollH);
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
    m_dragMoved = false;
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
    m_playhead = t;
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
    emit clipsChanged();
    update();
    return;
  }
  if (m_dragMode == DragMode::TrimRight) {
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
    emit clipsChanged();
    update();
  }
}

void TimelineWidget::mouseReleaseEvent(QMouseEvent *) {
  m_dragMode = DragMode::None;
  m_dragId.clear();
  m_snapGuide = -1;
  m_dragMoved = false;
  update();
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
  emit assetDropped(QString::fromUtf8(id), dropTimeAt(event->position().toPoint()));
  event->acceptProposedAction();
}

void TimelineWidget::wheelEvent(QWheelEvent *event) {
  if (event->modifiers() & Qt::ControlModifier) {
    const double f = event->angleDelta().y() > 0 ? 1.15 : 1.0 / 1.15;
    const double t = xToTime(int(event->position().x()));
    setPixelsPerSecond(m_pps * f);
    m_scroll = qMax(0.0, t * m_pps - (event->position().x() - vs::theme::trackLabelW));
    if (m_hScroll)
      m_hScroll->setValue(int(m_scroll));
    update();
  } else {
    m_scroll = qMax(0.0, m_scroll - event->angleDelta().y());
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
    if (t + 1e-4 >= c.start && t < c.start + c.duration) {
      if (!best || c.start < best->start)
        best = &c;
    }
  }
  return best;
}

bool TimelineWidget::playheadInGap(double t, int trackId) const {
  if (m_clips.isEmpty())
    return true;
  return clipAtTime(t, trackId) == nullptr;
}

double TimelineWidget::mappedSourceTime(double t, int trackId) const {
  const TimelineClip *c = clipAtTime(t, trackId);
  if (!c)
    return 0;
  return qMax(0.0, c->sourceIn + (t - c->start));
}

double TimelineWidget::concatDuration() const {
  double sum = 0;
  for (const TimelineClip &c : m_clips) {
    if (c.track == 0)
      sum += qMax(0.0, c.duration);
  }
  return sum;
}

double TimelineWidget::concatTimeAt(double t) const {
  QVector<TimelineClip> video;
  for (const TimelineClip &c : m_clips)
    if (c.track == 0)
      video.push_back(c);
  std::sort(video.begin(), video.end(),
            [](const TimelineClip &a, const TimelineClip &b) { return a.start < b.start; });
  double acc = 0;
  for (const TimelineClip &c : video) {
    if (t < c.start)
      return acc;
    if (t < c.start + c.duration)
      return acc + (t - c.start);
    acc += c.duration;
  }
  return acc;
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
  return snapTime(qMax(0.0, xToTime(pos.x())));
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
  double maxT = 8;
  for (const TimelineClip &c : m_clips)
    maxT = qMax(maxT, c.start + c.duration);
  const int maxScroll = qMax(0, int(maxT * m_pps) - (width() - vs::theme::trackLabelW));
  m_hScroll->setRange(0, maxScroll);
  m_hScroll->setPageStep(qMax(1, width() - vs::theme::trackLabelW));
}

