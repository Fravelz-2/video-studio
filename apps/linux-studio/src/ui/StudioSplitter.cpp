#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QEvent>
#include <QMouseEvent>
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
  setAttribute(Qt::WA_OpaquePaintEvent, true);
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

int StudioSplitterHandle::pick(const QPoint &p) const {
  return orientation() == Qt::Horizontal ? p.x() : p.y();
}

void StudioSplitterHandle::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton) {
    m_dragging = true;
    m_mouseOffset = pick(event->position().toPoint());
    event->accept();
    return;
  }
  QSplitterHandle::mousePressEvent(event);
}

void StudioSplitterHandle::mouseMoveEvent(QMouseEvent *event) {
  if (!m_dragging || !(event->buttons() & Qt::LeftButton)) {
    QSplitterHandle::mouseMoveEvent(event);
    return;
  }
  // Same as QSplitterHandle, but mapToParent(local) instead of mapFromGlobal:
  // on Wayland globalPosition/QCursor::pos are often stuck or jump on the
  // vertical axis, which made the sash snap 0%↔100%.
  const int pos = pick(mapToParent(event->position().toPoint())) - m_mouseOffset;
  moveSplitter(closestLegalPosition(pos));
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    m_dragging = false;
    event->accept();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}
