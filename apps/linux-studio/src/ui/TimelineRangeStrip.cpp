#include "ui/TimelineRangeStrip.h"
#include "ui/TimelineWidget.h"
#include "ui/Theme.h"

#include <QMouseEvent>
#include <QPainter>

namespace {

QString formatTime(double sec) {
  sec = qMax(0.0, sec);
  return QStringLiteral("%1:%2")
      .arg(int(sec) / 60)
      .arg(int(sec) % 60, 2, 10, QChar('0'));
}

void drawHandle(QPainter &p, int cx, int cy, int half) {
  const QRect r(cx - half, cy - half, half * 2, half * 2);
  p.setPen(QPen(vs::theme::accent(), 1));
  p.setBrush(vs::theme::foreground());
  p.drawEllipse(r);
}

} // namespace

TimelineRangeStrip::TimelineRangeStrip(TimelineWidget *timeline, QWidget *parent)
    : QWidget(parent), m_timeline(timeline) {
  setFixedHeight(32);
  setMouseTracking(true);
  setCursor(Qt::ArrowCursor);
  if (m_timeline) {
    connect(m_timeline, &TimelineWidget::workAreaChanged, this, qOverload<>(&QWidget::update));
    connect(m_timeline, &TimelineWidget::viewChanged, this, qOverload<>(&QWidget::update));
  }
}

double TimelineRangeStrip::timeAtX(int x) const {
  if (!m_timeline)
    return 0.0;
  return m_timeline->timeAtWidgetX(x);
}

int TimelineRangeStrip::xForTime(double t) const {
  if (!m_timeline)
    return vs::theme::trackLabelW;
  return m_timeline->widgetXForTime(t);
}

TimelineRangeStrip::Hit TimelineRangeStrip::hitTest(int x) const {
  if (!m_timeline || !m_timeline->hasWorkArea() || x < vs::theme::trackLabelW)
    return Hit::None;

  const int x0 = xForTime(m_timeline->workAreaIn());
  const int x1 = xForTime(m_timeline->workAreaOut());
  if (x1 - x0 < 4)
    return Hit::None;

  if (qAbs(x - x0) <= kHandleHit)
    return Hit::LeftHandle;
  if (qAbs(x - x1) <= kHandleHit)
    return Hit::RightHandle;
  if (x > x0 + kHandleHit && x < x1 - kHandleHit)
    return Hit::Body;
  return Hit::None;
}

void TimelineRangeStrip::updateCursor(Hit hit) {
  switch (hit) {
  case Hit::LeftHandle:
  case Hit::RightHandle:
    setCursor(Qt::SizeHorCursor);
    break;
  case Hit::Body:
    setCursor(Qt::OpenHandCursor);
    break;
  case Hit::None:
    setCursor(Qt::ArrowCursor);
    break;
  }
}

void TimelineRangeStrip::applyMoveDrag(double seconds) {
  if (!m_timeline)
    return;
  const double dur = m_timeline->workAreaOut() - m_timeline->workAreaIn();
  double newIn = seconds - m_moveOffset;
  const double span = m_timeline->spanSeconds();
  if (newIn < 0)
    newIn = 0;
  if (newIn + dur > span)
    newIn = qMax(0.0, span - dur);
  m_timeline->previewWorkArea(newIn, newIn + dur);
}

void TimelineRangeStrip::applyResizeLeftDrag(double seconds) {
  if (!m_timeline)
    return;
  const double out = m_timeline->workAreaOut();
  const double newIn = qMin(seconds, out - 0.05);
  m_timeline->previewWorkArea(newIn, out);
}

void TimelineRangeStrip::applyResizeRightDrag(double seconds) {
  if (!m_timeline)
    return;
  const double in = m_timeline->workAreaIn();
  const double newOut = qMax(seconds, in + 0.05);
  m_timeline->previewWorkArea(in, newOut);
}

void TimelineRangeStrip::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing, true);
  p.fillRect(rect(), vs::theme::panelElevated());
  p.setPen(vs::theme::border());
  p.drawLine(0, height() - 1, width(), height() - 1);

  const int labelW = vs::theme::trackLabelW;
  p.fillRect(0, 0, labelW, height(), vs::theme::panel());
  p.setPen(vs::theme::border());
  p.drawLine(labelW, 0, labelW, height());
  p.setPen(vs::theme::muted());
  QFont labelFont = font();
  labelFont.setPixelSize(11);
  p.setFont(labelFont);
  p.drawText(QRect(8, 0, labelW - 8, height()), Qt::AlignVCenter | Qt::AlignLeft,
             QStringLiteral("Rango"));

  if (m_timeline && m_timeline->hasWorkArea()) {
    const int x0 = qMax(labelW, xForTime(m_timeline->workAreaIn()));
    const int x1 = xForTime(m_timeline->workAreaOut());
    const int boxW = qMax(0, x1 - x0);
    const int boxY = 4;
    const int boxH = height() - 8;
    const int midY = boxY + boxH / 2;

    QColor fill = vs::theme::accent();
    fill.setAlpha(70);
    p.setPen(QPen(vs::theme::accent(), 1.5));
    p.setBrush(fill);
    p.drawRoundedRect(QRect(x0, boxY, boxW, boxH), 4, 4);

    if (boxW >= 12) {
      drawHandle(p, x0, midY, kHandleDraw);
      drawHandle(p, x1, midY, kHandleDraw);
    }

    p.setPen(vs::theme::foreground());
    QFont capFont = font();
    capFont.setPixelSize(10);
    p.setFont(capFont);
    const double a = m_timeline->workAreaIn();
    const double b = m_timeline->workAreaOut();
    const QString cap =
        QStringLiteral("%1 – %2  (%3 s)").arg(formatTime(a), formatTime(b)).arg(int(b - a + 0.5));
    if (boxW > 80)
      p.drawText(QRect(x0 + 10, boxY, boxW - 20, boxH), Qt::AlignVCenter | Qt::AlignLeft, cap);
  } else {
    p.setPen(vs::theme::muted());
    p.drawText(QRect(labelW + 10, 0, width() - labelW - 16, height()), Qt::AlignVCenter | Qt::AlignLeft,
               QStringLiteral("Pulsa «Crear rango» y arrastra los extremos o la caja"));
  }
}

void TimelineRangeStrip::mousePressEvent(QMouseEvent *event) {
  if (event->button() != Qt::LeftButton || !m_timeline ||
      event->pos().x() < vs::theme::trackLabelW) {
    QWidget::mousePressEvent(event);
    return;
  }

  const Hit hit = hitTest(event->pos().x());
  if (hit == Hit::None) {
    QWidget::mousePressEvent(event);
    return;
  }

  const double t = timeAtX(event->pos().x());
  grabMouse();
  if (hit == Hit::LeftHandle) {
    m_dragMode = DragMode::ResizeLeft;
    setCursor(Qt::SizeHorCursor);
  } else if (hit == Hit::RightHandle) {
    m_dragMode = DragMode::ResizeRight;
    setCursor(Qt::SizeHorCursor);
  } else {
    m_dragMode = DragMode::Move;
    m_moveOffset = t - m_timeline->workAreaIn();
    setCursor(Qt::ClosedHandCursor);
  }
  update();
}

void TimelineRangeStrip::mouseMoveEvent(QMouseEvent *event) {
  const double t = timeAtX(event->pos().x());

  if (m_dragMode != DragMode::None) {
    switch (m_dragMode) {
    case DragMode::Move:
      applyMoveDrag(t);
      break;
    case DragMode::ResizeLeft:
      applyResizeLeftDrag(t);
      break;
    case DragMode::ResizeRight:
      applyResizeRightDrag(t);
      break;
    default:
      break;
    }
    update();
    return;
  }

  if (event->pos().x() < vs::theme::trackLabelW || !m_timeline || !m_timeline->hasWorkArea())
    setCursor(Qt::ArrowCursor);
  else
    updateCursor(hitTest(event->pos().x()));
  QWidget::mouseMoveEvent(event);
}

void TimelineRangeStrip::mouseReleaseEvent(QMouseEvent *event) {
  if (m_dragMode == DragMode::None) {
    QWidget::mouseReleaseEvent(event);
    return;
  }

  m_timeline->commitWorkArea();
  m_dragMode = DragMode::None;
  releaseMouse();
  update();
}

void TimelineRangeStrip::leaveEvent(QEvent *event) {
  if (m_dragMode == DragMode::None)
    setCursor(Qt::ArrowCursor);
  QWidget::leaveEvent(event);
}
