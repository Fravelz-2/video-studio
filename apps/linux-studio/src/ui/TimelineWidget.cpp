#include "ui/TimelineWidget.h"
#include "ui/Theme.h"

#include <QMouseEvent>
#include <QPainter>
#include <QPolygon>
#include <QWheelEvent>
#include <QEvent>

TimelineWidget::TimelineWidget(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(120);
  setMouseTracking(true);
  setFocusPolicy(Qt::StrongFocus);
}

void TimelineWidget::setClips(const QVector<TimelineClip> &clips) {
  m_clips = clips;
  if (m_clips.isEmpty())
    m_playhead = 0;
  update();
  emit clipsChanged();
}

void TimelineWidget::setPlayhead(double seconds) {
  m_playhead = seconds;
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
  pushUndo();
  QVector<TimelineClip> next;
  for (TimelineClip c : m_clips) {
    if (c.track != track || seconds <= c.start || seconds >= c.start + c.duration) {
      next.push_back(c);
      continue;
    }
    TimelineClip a = c;
    TimelineClip b = c;
    b.id = c.id + QStringLiteral("_b");
    a.duration = seconds - c.start;
    b.start = seconds;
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
}

void TimelineWidget::undo() {
  if (m_undo.isEmpty())
    return;
  m_redo.push_back(m_clips);
  m_clips = m_undo.takeLast();
  update();
  emit clipsChanged();
}

void TimelineWidget::redo() {
  if (m_redo.isEmpty())
    return;
  m_undo.push_back(m_clips);
  m_clips = m_redo.takeLast();
  update();
  emit clipsChanged();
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
  return qRound(t / grid) * grid;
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
  setCursor(Qt::ArrowCursor);
}

static QString trackName(int tr) {
  switch (tr) {
  case 0:
    return QStringLiteral("Video");
  case 1:
    return QStringLiteral("Overlay");
  case 2:
    return QStringLiteral("Audio");
  default:
    return QStringLiteral("Música");
  }
}

static QColor clipColor(int track) {
  if (track >= 2)
    return vs::theme::audioSoft();
  return vs::theme::accentSoft();
}

static QColor clipBorder(int track) {
  if (track >= 2)
    return vs::theme::audio();
  return vs::theme::accent();
}

void TimelineWidget::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.fillRect(rect(), vs::theme::panel());

  const int trackH = vs::theme::trackRowH;
  const int header = vs::theme::rulerH;
  const int tracks = 4;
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

  if (m_clips.isEmpty()) {
    p.setPen(vs::theme::muted());
    QFont hintFont = font();
    hintFont.setPointSize(10);
    p.setFont(hintFont);
    p.drawText(rect().adjusted(labelW + 16, header + trackH, -16, -8), Qt::AlignCenter, m_emptyHint);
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
    p.drawText(QRect(8, y, labelW - 12, trackH), Qt::AlignVCenter | Qt::AlignLeft, trackName(tr));
  }

  // Clips
  for (const TimelineClip &c : m_clips) {
    const int x = timeToX(c.start);
    const int w = qMax(4, int(c.duration * m_pps));
    if (x + w < labelW || x > width())
      continue;
    const int y = header + c.track * trackH + vs::theme::clipPadTop;
    const int h = vs::theme::clipBodyH;
    p.fillRect(x, y, w, h, clipColor(c.track));
    p.setPen(QPen(clipBorder(c.track), 1));
    p.drawRect(x, y, w, h);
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
    const int track =
        qBound((event->pos().y() - vs::theme::rulerH) / vs::theme::trackRowH, 0, 3);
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
  updateCursorFromPos(event->pos());
  if (!m_dragging || event->pos().x() < vs::theme::trackLabelW)
    return;
  m_playhead = snapTime(xToTime(event->pos().x()));
  emit playheadChanged(m_playhead);
  update();
}

void TimelineWidget::mouseReleaseEvent(QMouseEvent *) { m_dragging = false; }

void TimelineWidget::leaveEvent(QEvent *) { setCursor(Qt::ArrowCursor); }

void TimelineWidget::wheelEvent(QWheelEvent *event) {
  if (event->modifiers() & Qt::ControlModifier) {
    const double f = event->angleDelta().y() > 0 ? 1.15 : 1.0 / 1.15;
    setPixelsPerSecond(m_pps * f);
  } else {
    m_scroll = qMax(0.0, m_scroll - event->angleDelta().y());
    update();
  }
}
