#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QEnterEvent>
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

int StudioSplitter::pick(const QPoint &p) const {
  return orientation() == Qt::Horizontal ? p.x() : p.y();
}

void StudioSplitter::beginLiveDrag(StudioSplitterHandle *handle, int grabOffset) {
  m_liveHandle = handle;
  m_grabOffset = grabOffset;
  m_dragging = true;
}

void StudioSplitter::liveDragTo(const QPoint &splitterLocal) {
  if (!m_dragging || !m_liveHandle)
    return;
  m_liveHandle->applyLivePos(pick(splitterLocal) - m_grabOffset);
}

void StudioSplitter::endLiveDrag(const QPoint &splitterLocal) {
  liveDragTo(splitterLocal);
  m_dragging = false;
  m_liveHandle = nullptr;
  if (mouseGrabber() == this)
    releaseMouse();
}

void StudioSplitter::mouseMoveEvent(QMouseEvent *event) {
  if (m_dragging) {
    liveDragTo(event->position().toPoint());
    event->accept();
    return;
  }
  QSplitter::mouseMoveEvent(event);
}

void StudioSplitter::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    endLiveDrag(event->position().toPoint());
    event->accept();
    return;
  }
  QSplitter::mouseReleaseEvent(event);
}

StudioSplitterHandle::StudioSplitterHandle(Qt::Orientation orientation, StudioSplitter *parent)
    : QSplitterHandle(orientation, parent), m_owner(parent) {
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

void StudioSplitterHandle::applyLivePos(int pos) {
  moveSplitter(closestLegalPosition(pos));
}

void StudioSplitterHandle::paintEvent(QPaintEvent *) {
  QPainter p(this);
  QColor fill = vs::theme::background();
  if (m_dragging)
    fill = vs::theme::accent();
  else if (m_hover)
    fill = vs::theme::border();
  p.fillRect(rect(), fill);
}

void StudioSplitterHandle::enterEvent(QEnterEvent *event) {
  QSplitterHandle::enterEvent(event);
  m_hover = true;
  update();
}

void StudioSplitterHandle::leaveEvent(QEvent *event) {
  QSplitterHandle::leaveEvent(event);
  m_hover = false;
  update();
}

void StudioSplitterHandle::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_owner) {
    m_dragging = true;
    update();
    m_owner->beginLiveDrag(this, pick(event->position().toPoint()));
    m_owner->grabMouse();
    event->accept();
    return;
  }
  QSplitterHandle::mousePressEvent(event);
}

void StudioSplitterHandle::mouseMoveEvent(QMouseEvent *event) {
  if (!m_dragging) {
    QSplitterHandle::mouseMoveEvent(event);
    return;
  }
  // Wayland often reports empty buttons() mid-drag; keep going while m_dragging.
  // Do not call QSplitterHandle::mouseMoveEvent — it uses globalPosition().
  if (m_owner)
    m_owner->liveDragTo(mapToParent(event->position().toPoint()));
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    m_dragging = false;
    update();
    if (m_owner)
      m_owner->endLiveDrag(mapToParent(event->position().toPoint()));
    event->accept();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}
