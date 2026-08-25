#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QEvent>
#include <QMouseEvent>
#include <QPalette>
#include <QRubberBand>
#include <QShowEvent>

StudioSplitter::StudioSplitter(Qt::Orientation orientation, QWidget *parent)
    : QSplitter(orientation, parent) {
  setHandleWidth(vs::theme::regionGap);
  setChildrenCollapsible(false);
  setOpaqueResize(false);
}

QSplitterHandle *StudioSplitter::createHandle() {
  return new StudioSplitterHandle(orientation(), this);
}

/// Qt's own rubber band: a plain child QWidget would be adopted as a third pane
/// by QSplitter::childEvent and relayout the very panes the drag must not touch.
void StudioSplitter::showDragGhost(int pos) {
  setRubberBand(pos);
  m_ghostPos = pos;
  if (QRubberBand *band = findChild<QRubberBand *>(QStringLiteral("qt_rubberband"))) {
    QPalette pal = band->palette();
    pal.setColor(QPalette::Highlight, vs::theme::accent());
    band->setPalette(pal);
  }
}

void StudioSplitter::hideDragGhost() {
  if (QRubberBand *band = findChild<QRubberBand *>(QStringLiteral("qt_rubberband")))
    band->hide();
  setRubberBand(-1);
  m_ghostPos = -1;
}

bool StudioSplitter::dragGhostVisible() const {
  const QRubberBand *band = findChild<const QRubberBand *>(QStringLiteral("qt_rubberband"));
  return band && band->isVisible();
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

/// Absolute position of the sash if the pointer were released here. The handle
/// does not move during the drag, so its local coordinates stay meaningful.
int StudioSplitterHandle::targetFor(const QPoint &local) {
  return closestLegalPosition(pick(mapToParent(local)) - m_grabOffset);
}

void StudioSplitterHandle::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton) {
    m_dragging = true;
    m_grabOffset = pick(event->position().toPoint());
    m_target = pick(pos());
    if (m_owner)
      m_owner->showDragGhost(m_target);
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
  m_target = targetFor(event->position().toPoint());
  if (m_owner)
    m_owner->showDragGhost(m_target);
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    m_dragging = false;
    m_target = targetFor(event->position().toPoint());
    if (m_owner)
      m_owner->hideDragGhost();
    moveSplitter(m_target);
    event->accept();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}
