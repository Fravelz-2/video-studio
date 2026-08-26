#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QEnterEvent>
#include <QEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>
#include <QPalette>
#include <QResizeEvent>
#include <QShowEvent>
#include <QSizePolicy>
#include <QVBoxLayout>

StudioSplitter::StudioSplitter(Qt::Orientation orientation, QWidget *parent)
    : QSplitter(orientation, parent) {
  setHandleWidth(vs::theme::regionGap);
  setChildrenCollapsible(false);
  setOpaqueResize(true);
}

StudioSplitter::~StudioSplitter() { removeDragFilter(); }

QSplitterHandle *StudioSplitter::createHandle() {
  return new StudioSplitterHandle(orientation(), this);
}

int StudioSplitter::pick(const QPoint &p) const {
  return orientation() == Qt::Horizontal ? p.x() : p.y();
}

QPoint StudioSplitter::posFromMouseEvent(const QMouseEvent *event) const {
  if (!event)
    return {};
  if (QWidget *win = window())
    return mapFrom(win, event->scenePosition().toPoint());
  return event->position().toPoint();
}

void StudioSplitter::installDragFilter() {
  if (m_filterInstalled || !qApp)
    return;
  qApp->installEventFilter(this);
  m_filterInstalled = true;
}

void StudioSplitter::removeDragFilter() {
  if (!m_filterInstalled || !qApp)
    return;
  qApp->removeEventFilter(this);
  m_filterInstalled = false;
}

void StudioSplitter::beginLiveDrag(StudioSplitterHandle *handle, int grabOffset) {
  m_liveHandle = handle;
  m_grabOffset = grabOffset;
  m_dragging = true;
  m_haveLastPos = false;
  installDragFilter();
}

void StudioSplitter::liveDragTo(const QPoint &splitterLocal) {
  if (!m_dragging || !m_liveHandle)
    return;
  const int pos = pick(splitterLocal) - m_grabOffset;
  // Wayland can inject a one-frame jump of ~window size; ignore it and wait
  // for the next coherent sample instead of snapping 0%↔100%. Keep the cap
  // relative to the sash so a fast real drag is not dropped.
  const int extent = orientation() == Qt::Vertical ? height() : width();
  const int maxJump = qMax(240, extent * 3 / 4);
  if (m_haveLastPos && qAbs(pos - m_lastPos) > maxJump)
    return;
  m_lastPos = pos;
  m_haveLastPos = true;
  m_liveHandle->applyLivePos(pos);
}

void StudioSplitter::endLiveDrag(const QPoint &splitterLocal) {
  if (!m_dragging)
    return;
  liveDragTo(splitterLocal);
  m_dragging = false;
  if (m_liveHandle)
    m_liveHandle->setLiveDragging(false);
  m_liveHandle = nullptr;
  m_haveLastPos = false;
  removeDragFilter();
}

void StudioSplitter::mouseMoveEvent(QMouseEvent *event) {
  if (m_dragging) {
    liveDragTo(posFromMouseEvent(event));
    event->accept();
    return;
  }
  QSplitter::mouseMoveEvent(event);
}

void StudioSplitter::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_dragging) {
    endLiveDrag(posFromMouseEvent(event));
    event->accept();
    return;
  }
  QSplitter::mouseReleaseEvent(event);
}

bool StudioSplitter::eventFilter(QObject *watched, QEvent *event) {
  if (!m_dragging || !event)
    return QSplitter::eventFilter(watched, event);
  if (event->type() == QEvent::MouseMove) {
    liveDragTo(posFromMouseEvent(static_cast<QMouseEvent *>(event)));
    return false;
  }
  if (event->type() == QEvent::MouseButtonRelease) {
    auto *me = static_cast<QMouseEvent *>(event);
    if (me->button() == Qt::LeftButton) {
      endLiveDrag(posFromMouseEvent(me));
      return false;
    }
  }
  return QSplitter::eventFilter(watched, event);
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

void StudioSplitterHandle::applyLivePos(int pos) { moveSplitter(closestLegalPosition(pos)); }

void StudioSplitterHandle::setLiveDragging(bool on) {
  if (m_dragging == on)
    return;
  m_dragging = on;
  update();
}

void StudioSplitterHandle::paintEvent(QPaintEvent *) {
  QPainter p(this);
  QColor fill = vs::theme::background();
  if (m_dragging || m_hover)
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
    m_owner->liveDragTo(m_owner->posFromMouseEvent(event));
  event->accept();
}

void StudioSplitterHandle::mouseReleaseEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton && m_owner) {
    m_dragging = false;
    update();
    m_owner->endLiveDrag(m_owner->posFromMouseEvent(event));
    event->accept();
    return;
  }
  QSplitterHandle::mouseReleaseEvent(event);
}

class StudioStackSash : public QWidget {
public:
  explicit StudioStackSash(StudioStackSplit *owner) : QWidget(owner), m_owner(owner) {
    setObjectName(QStringLiteral("StudioStackSash"));
    setFixedHeight(vs::theme::regionGap);
    setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
    setCursor(Qt::SplitVCursor);
    setMouseTracking(true);
    setAttribute(Qt::WA_StyledBackground, true);
    setAttribute(Qt::WA_TranslucentBackground, false);
    setAutoFillBackground(true);
    QPalette pal = palette();
    pal.setColor(QPalette::Window, vs::theme::background());
    setPalette(pal);
    setAttribute(Qt::WA_OpaquePaintEvent, true);
  }

  void setLiveDragging(bool on) {
    if (m_dragging == on)
      return;
    m_dragging = on;
    update();
  }

protected:
  void paintEvent(QPaintEvent *) override {
    QPainter p(this);
    // Opaque fill (same as the window) so Wayland still hit-tests the sash.
    p.fillRect(rect(), vs::theme::background());
    if (!m_dragging && !m_hover)
      return;
    QColor line = m_dragging ? vs::theme::accent() : vs::theme::accentHover();
    const int y = (height() - 2) / 2;
    p.fillRect(0, y, width(), 2, line);
  }

  void enterEvent(QEnterEvent *event) override {
    QWidget::enterEvent(event);
    m_hover = true;
    update();
  }

  void leaveEvent(QEvent *event) override {
    QWidget::leaveEvent(event);
    m_hover = false;
    update();
  }

  void mousePressEvent(QMouseEvent *event) override {
    if (event->button() == Qt::LeftButton && m_owner) {
      m_dragging = true;
      update();
      m_owner->beginLiveDrag(event->position().toPoint().y());
      event->accept();
      return;
    }
    QWidget::mousePressEvent(event);
  }

  void mouseMoveEvent(QMouseEvent *event) override {
    if (m_dragging && m_owner) {
      m_owner->liveDragTo(m_owner->posFromMouseEvent(event));
      event->accept();
      return;
    }
    QWidget::mouseMoveEvent(event);
  }

  void mouseReleaseEvent(QMouseEvent *event) override {
    if (event->button() == Qt::LeftButton && m_owner) {
      m_dragging = false;
      update();
      m_owner->endLiveDrag(m_owner->posFromMouseEvent(event));
      event->accept();
      return;
    }
    QWidget::mouseReleaseEvent(event);
  }

private:
  StudioStackSplit *m_owner = nullptr;
  bool m_dragging = false;
  bool m_hover = false;
};

StudioStackSplit::StudioStackSplit(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
  lay->setSpacing(0);
  m_sash = new StudioStackSash(this);
  m_sash->hide();
}

StudioStackSplit::~StudioStackSplit() { removeDragFilter(); }

void StudioStackSplit::setPanes(QWidget *top, QWidget *bottom) {
  auto *lay = qobject_cast<QVBoxLayout *>(layout());
  if (!lay || !m_sash)
    return;
  if (m_top) {
    lay->removeWidget(m_top);
    m_top->setParent(nullptr);
  }
  if (m_bottom) {
    lay->removeWidget(m_bottom);
    m_bottom->setParent(nullptr);
  }
  m_top = top;
  m_bottom = bottom;
  if (m_top) {
    m_top->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Ignored);
    m_top->setMinimumHeight(m_topMin);
    lay->addWidget(m_top, 1);
  }
  lay->addWidget(m_sash);
  m_sash->show();
  if (m_bottom) {
    m_bottom->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
    m_bottom->setMinimumHeight(m_bottomMin);
    lay->addWidget(m_bottom, 0);
  }
  applyBottomHeight(m_bottomHeight, false);
}

void StudioStackSplit::setTopMin(int px) {
  m_topMin = qMax(1, px);
  if (m_top)
    m_top->setMinimumHeight(m_topMin);
  applyBottomHeight(m_bottomHeight, false);
}

void StudioStackSplit::setBottomMin(int px) {
  m_bottomMin = qMax(1, px);
  if (m_bottom)
    m_bottom->setMinimumHeight(m_bottomMin);
  applyBottomHeight(m_bottomHeight, false);
}

void StudioStackSplit::setBottomHeight(int px) { applyBottomHeight(px, true); }

QWidget *StudioStackSplit::sash() const { return m_sash; }

bool StudioStackSplit::layoutSane() const {
  return m_bottom && m_bottomHeight >= m_bottomMin &&
         (!m_top || m_top->height() >= m_topMin || height() <= 0);
}

QPoint StudioStackSplit::posFromMouseEvent(const QMouseEvent *event) const {
  if (!event)
    return {};
  if (QWidget *win = window())
    return mapFrom(win, event->scenePosition().toPoint());
  return event->position().toPoint();
}

void StudioStackSplit::installDragFilter() {
  if (m_filterInstalled || !qApp)
    return;
  qApp->installEventFilter(this);
  m_filterInstalled = true;
}

void StudioStackSplit::removeDragFilter() {
  if (!m_filterInstalled || !qApp)
    return;
  qApp->removeEventFilter(this);
  m_filterInstalled = false;
}

int StudioStackSplit::maxBottomHeight() const {
  if (height() <= 0 || !m_sash)
    return 0;
  return qMax(m_bottomMin, height() - m_sash->height() - m_topMin);
}

void StudioStackSplit::applyBottomHeight(int px, bool notify) {
  int h = qMax(m_bottomMin, px);
  const int maxH = maxBottomHeight();
  if (maxH > 0)
    h = qMin(h, maxH);
  const bool changed = h != m_bottomHeight || (m_bottom && m_bottom->height() != h);
  m_bottomHeight = h;
  if (m_bottom)
    m_bottom->setFixedHeight(h);
  if (notify && changed)
    emit panesResized();
}

void StudioStackSplit::beginLiveDrag(int grabOffset) {
  m_grabOffset = grabOffset;
  m_dragging = true;
  m_haveLastY = false;
  installDragFilter();
}

void StudioStackSplit::liveDragTo(const QPoint &local) {
  if (!m_dragging || !m_sash)
    return;
  const int y = local.y();
  const int extent = height();
  const int maxJump = qMax(240, extent * 3 / 4);
  if (m_haveLastY && qAbs(y - m_lastY) > maxJump)
    return;
  m_lastY = y;
  m_haveLastY = true;
  const int sashTop = y - m_grabOffset;
  applyBottomHeight(height() - sashTop - m_sash->height(), true);
}

void StudioStackSplit::endLiveDrag(const QPoint &local) {
  if (!m_dragging)
    return;
  liveDragTo(local);
  m_dragging = false;
  if (m_sash)
    m_sash->setLiveDragging(false);
  m_haveLastY = false;
  removeDragFilter();
}

void StudioStackSplit::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  applyBottomHeight(m_bottomHeight, false);
}

bool StudioStackSplit::eventFilter(QObject *watched, QEvent *event) {
  if (!m_dragging || !event)
    return QWidget::eventFilter(watched, event);
  if (event->type() == QEvent::MouseMove) {
    liveDragTo(posFromMouseEvent(static_cast<QMouseEvent *>(event)));
    return false;
  }
  if (event->type() == QEvent::MouseButtonRelease) {
    auto *me = static_cast<QMouseEvent *>(event);
    if (me->button() == Qt::LeftButton) {
      endLiveDrag(posFromMouseEvent(me));
      return false;
    }
  }
  return QWidget::eventFilter(watched, event);
}
