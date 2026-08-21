#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>
#include <QPalette>
#include <QShowEvent>

StudioSplitter::StudioSplitter(Qt::Orientation orientation, QWidget *parent)
    : QSplitter(orientation, parent) {
  setHandleWidth(vs::theme::regionGap);
  setChildrenCollapsible(false);
  setOpaqueResize(true);
}

QSplitterHandle *StudioSplitter::createHandle() {
  return new StudioSplitterHandle(orientation(), this);
}

StudioSplitterHandle::StudioSplitterHandle(Qt::Orientation orientation, QSplitter *parent)
    : QSplitterHandle(orientation, parent) {
  setAttribute(Qt::WA_Hover);
  setMouseTracking(true);
  setCursor(orientation == Qt::Horizontal ? Qt::SplitHCursor : Qt::SplitVCursor);
  applyOpaqueHitTarget();
}

void StudioSplitterHandle::applyOpaqueHitTarget() {
  setAttribute(Qt::WA_StyledBackground, true);
  setAttribute(Qt::WA_TranslucentBackground, false);
  setAutoFillBackground(true);
  QPalette pal = palette();
  pal.setColor(QPalette::Window, vs::theme::background());
  setPalette(pal);
  // After stylesheet polish, which otherwise clears this.
  setAttribute(Qt::WA_OpaquePaintEvent, true);
}

QSize StudioSplitterHandle::sizeHint() const {
  const int t = vs::theme::regionGap;
  return QSize(t, t);
}

void StudioSplitterHandle::paintEvent(QPaintEvent *event) {
  Q_UNUSED(event);
  QPainter p(this);
  const bool hover = underMouse();
  p.fillRect(rect(), hover ? vs::theme::border() : vs::theme::background());
  const QColor grip = hover ? vs::theme::muted() : vs::theme::border();
  p.setPen(Qt::NoPen);
  p.setBrush(grip);
  p.setRenderHint(QPainter::Antialiasing, true);
  if (orientation() == Qt::Horizontal) {
    const int gh = 28;
    const int gw = 3;
    const QRect r((width() - gw) / 2, (height() - gh) / 2, gw, gh);
    p.drawRoundedRect(r, 1.5, 1.5);
  } else {
    const int gw = 28;
    const int gh = 3;
    const QRect r((width() - gw) / 2, (height() - gh) / 2, gw, gh);
    p.drawRoundedRect(r, 1.5, 1.5);
  }
}

void StudioSplitterHandle::showEvent(QShowEvent *event) {
  QSplitterHandle::showEvent(event);
  applyOpaqueHitTarget();
}

void StudioSplitterHandle::changeEvent(QEvent *event) {
  QSplitterHandle::changeEvent(event);
  if (event->type() == QEvent::StyleChange)
    applyOpaqueHitTarget();
}

void StudioSplitterHandle::enterEvent(QEnterEvent *event) {
  QSplitterHandle::enterEvent(event);
  update();
}

void StudioSplitterHandle::leaveEvent(QEvent *event) {
  QSplitterHandle::leaveEvent(event);
  update();
}

int StudioSplitterHandle::pick(const QPoint &p) const {
  return orientation() == Qt::Horizontal ? p.x() : p.y();
}

void StudioSplitterHandle::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton) {
    m_dragging = true;
    m_mouseOffset = pick(event->position().toPoint());
    event->accept();
    update();
    return;
  }
  QSplitterHandle::mousePressEvent(event);
}

void StudioSplitterHandle::mouseMoveEvent(QMouseEvent *event) {
  if (!m_dragging) {
    QSplitterHandle::mouseMoveEvent(event);
    return;
  }
  const int pos = pick(mapToParent(event->position().toPoint())) - m_mouseOffset;
  moveSplitter(closestLegalPosition(pos));
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    m_dragging = false;
    event->accept();
    update();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}
