#include "ui/TimelineWidget.h"

#include <QMouseEvent>
#include <QPainter>
#include <QWheelEvent>
#include <QtMath>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(160);
  setMouseTracking(true);
  setFocusPolicy(Qt::StrongFocus);
}

void TimelineWidget::setClips(const QVector<TimelineClip> &clips) {
  m_clips = clips;
  update();
}

void TimelineWidget::setPlayhead(double seconds) {
  m_playhead = seconds;
  update();
}

void TimelineWidget::setPixelsPerSecond(double pps) {
  m_pps = qBound(pps, 4.0, 400.0);
  update();
}

void TimelineWidget::addMarker(double t, const QString &label) {
  m_markers.push_back({t, label});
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
  m_undo.push_back(m_clips);
  m_redo.clear();
  QVector<TimelineClip> next;
  for (const TimelineClip &c : m_clips) {
    if (c.track != track || seconds <= c.start + 0.05 || seconds >= c.start + c.duration - 0.05) {
      next.push_back(c);
      continue;
    }
    TimelineClip left = c;
    left.duration = seconds - c.start;
    TimelineClip right = c;
    right.id = c.id + QStringLiteral("_r");
    right.start = seconds;
    right.duration = (c.start + c.duration) - seconds;
    next.push_back(left);
    next.push_back(right);
  }
  m_clips = next;
  emit clipsChanged();
  update();
}

void TimelineWidget::undo() {
  if (m_undo.isEmpty())
    return;
  m_redo.push_back(m_clips);
  m_clips = m_undo.takeLast();
  emit clipsChanged();
  update();
}

void TimelineWidget::redo() {
  if (m_redo.isEmpty())
    return;
  m_undo.push_back(m_clips);
  m_clips = m_redo.takeLast();
  emit clipsChanged();
  update();
}

double TimelineWidget::xToTime(int x) const {
  return (x + m_scroll) / m_pps;
}

int TimelineWidget::timeToX(double t) const {
  return int(t * m_pps - m_scroll);
}

double TimelineWidget::snapTime(double t) const {
  if (!m_snap)
    return t;
  const double grid = 0.1;
  return qRound(t / grid) * grid;
}

void TimelineWidget::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.fillRect(rect(), QColor(24, 24, 28));

  const int trackH = 36;
  const int header = 22;
  const int tracks = 4;

  if (m_clips.isEmpty()) {
    p.setPen(QColor(139, 139, 150));
    p.drawText(rect().adjusted(16, header + 8, -16, -8), Qt::AlignCenter,
               m_emptyHint);
  }

  // Ruler
  p.setPen(QColor(90, 90, 100));
  for (int x = 0; x < width(); x += int(m_pps)) {
    const double t = xToTime(x);
    p.drawLine(x, 0, x, header);
    p.drawText(x + 2, 14, QString::number(t, 'f', 1));
  }

  // Work area
  if (m_workB > m_workA) {
    p.fillRect(QRect(timeToX(m_workA), header, timeToX(m_workB) - timeToX(m_workA),
                      height() - header),
                QColor(60, 90, 140, 40));
  }

  // Tracks + cull offscreen clips
  for (int tr = 0; tr < tracks; ++tr) {
    const int y = header + tr * trackH;
    p.fillRect(0, y, width(), trackH - 2, QColor(32, 32, 38));
    p.setPen(QColor(50, 50, 58));
    p.drawLine(0, y + trackH - 2, width(), y + trackH - 2);
  }

  for (const TimelineClip &c : m_clips) {
    const int x = timeToX(c.start);
    const int w = qMax(4, int(c.duration * m_pps));
    if (x + w < 0 || x > width())
      continue; // cull
    const int y = header + c.track * trackH + 4;
    p.fillRect(x, y, w, trackH - 10, QColor(70, 120, 200));
    p.setPen(Qt::white);
    p.drawText(QRect(x + 4, y, w - 8, trackH - 10), Qt::AlignVCenter | Qt::AlignLeft,
               c.label);
  }

  // Markers
  p.setPen(QColor(220, 180, 60));
  for (const TimelineMarker &m : m_markers) {
    const int x = timeToX(m.time);
    if (x < 0 || x > width())
      continue;
    p.drawLine(x, header, x, height());
  }

  // Playhead
  const int px = timeToX(m_playhead);
  p.setPen(QPen(QColor(240, 80, 80), 2));
  p.drawLine(px, 0, px, height());
}

void TimelineWidget::mousePressEvent(QMouseEvent *event) {
  const double t = snapTime(xToTime(event->pos().x()));
  if (m_tool == Razor) {
    const int track = qBound((event->pos().y() - 22) / 36, 0, 3);
    applyRazor(t, track);
    emit razorAt(t, track);
    return;
  }
  m_dragging = true;
  m_playhead = t;
  emit playheadChanged(m_playhead);
  update();
}

void TimelineWidget::mouseMoveEvent(QMouseEvent *event) {
  if (!m_dragging)
    return;
  m_playhead = snapTime(xToTime(event->pos().x()));
  emit playheadChanged(m_playhead);
  update();
}

void TimelineWidget::mouseReleaseEvent(QMouseEvent *) { m_dragging = false; }

void TimelineWidget::wheelEvent(QWheelEvent *event) {
  if (event->modifiers() & Qt::ControlModifier) {
    const double f = event->angleDelta().y() > 0 ? 1.15 : 1.0 / 1.15;
    setPixelsPerSecond(m_pps * f);
  } else {
    m_scroll = qMax(0.0, m_scroll - event->angleDelta().y());
    update();
  }
}
