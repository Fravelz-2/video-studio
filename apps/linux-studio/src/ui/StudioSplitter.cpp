#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QCursor>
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

int StudioSplitterHandle::handleSplitPos() const {
  auto *split = qobject_cast<QSplitter *>(parentWidget());
  if (!split)
    return 0;
  // QSplitter::handle(0) is unused; handle(i) sits after widget(i-1).
  // Position for moveSplitter is the sum of sizes of widgets before this handle.
  int handleIdx = -1;
  for (int i = 1; i < split->count(); ++i) {
    if (split->handle(i) == this) {
      handleIdx = i;
      break;
    }
  }
  if (handleIdx <= 0)
    return 0;
  const QList<int> sizes = split->sizes();
  int pos = 0;
  // handleIdx==1 → sizes[0]; handleIdx==2 → sizes[0]+sizes[1]; …
  for (int i = 0; i < handleIdx && i < sizes.size(); ++i)
    pos += sizes[i];
  return pos;
}

int StudioSplitterHandle::dragDeltaFromPress(const QMouseEvent *event) const {
  const QPoint cursor = QCursor::pos();
  const int screenDelta = pick(cursor) - m_pressScreenAxis;
  if (screenDelta != 0)
    return screenDelta;

  const int eventDelta = pick(event->globalPosition().toPoint()) - m_pressEventAxis;
  if (eventDelta != 0)
    return eventDelta;

  // Offscreen / stuck-global tests: local position still moves.
  return pick(event->position().toPoint()) - m_pressLocalPick;
}

void StudioSplitterHandle::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton) {
    m_dragging = true;
    m_startSplitPos = handleSplitPos();
    m_pressScreenAxis = pick(QCursor::pos());
    m_pressEventAxis = pick(event->globalPosition().toPoint());
    m_pressLocalPick = pick(event->position().toPoint());
    grabMouse();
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
  const int pos = closestLegalPosition(m_startSplitPos + dragDeltaFromPress(event));
  moveSplitter(pos);
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    m_dragging = false;
    if (mouseGrabber() == this)
      releaseMouse();
    event->accept();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}
