#include "ui/CanvasOverlay.h"
#include "ui/Theme.h"

#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>

CanvasOverlay::CanvasOverlay(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, true);
  setMinimumSize(160, 90);
  setMouseTracking(true);
}

void CanvasOverlay::setElements(const QVector<CanvasElement> &els) {
  m_elements = els;
  setAttribute(Qt::WA_TransparentForMouseEvents, m_elements.isEmpty());
  update();
}

void CanvasOverlay::beginEdit() {
  m_undo.push_back(m_elements);
  if (m_undo.size() > 32)
    m_undo.removeFirst();
}

void CanvasOverlay::undo() {
  if (m_undo.isEmpty())
    return;
  m_elements = m_undo.takeLast();
  setAttribute(Qt::WA_TransparentForMouseEvents, m_elements.isEmpty());
  update();
}

QRect CanvasOverlay::elementRect(const CanvasElement &el) const {
  const int w = qMax(1, width());
  const int h = qMax(1, height());
  return QRect(int(el.rect.x() * w), int(el.rect.y() * h),
               int(el.rect.width() * w), int(el.rect.height() * h));
}

CanvasOverlay::HitTarget CanvasOverlay::hitTest(const QPoint &pos) const {
  for (int i = m_elements.size() - 1; i >= 0; --i) {
    if (elementRect(m_elements[i]).contains(pos))
      return HitTarget::Body;
  }
  return HitTarget::None;
}

void CanvasOverlay::updateCursorFromHit(HitTarget hit) {
  if (m_dragging) {
    setCursor(Qt::ClosedHandCursor);
    return;
  }
  switch (hit) {
  case HitTarget::Body:
    setCursor(Qt::PointingHandCursor);
    break;
  default:
    setCursor(Qt::ArrowCursor);
    break;
  }
}

void CanvasOverlay::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);
  for (const CanvasElement &el : m_elements) {
    if (el.kind != QLatin1String("text") && el.kind != QLatin1String("title"))
      continue;
    const QRect r = elementRect(el);
    p.setPen(Qt::white);
    p.drawText(r, Qt::AlignCenter, el.text.isEmpty() ? QStringLiteral("Texto") : el.text);
    if (el.id == m_selected) {
      p.setPen(QPen(vs::theme::danger(), 1, Qt::DashLine));
      p.drawRect(r);
    }
  }
}

void CanvasOverlay::mousePressEvent(QMouseEvent *e) {
  const HitTarget hit = hitTest(e->pos());
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  m_selected.clear();
  for (int i = m_elements.size() - 1; i >= 0; --i) {
    if (m_elements[i].kind != QLatin1String("text") &&
        m_elements[i].kind != QLatin1String("title"))
      continue;
    if (m_elements[i].rect.contains(n)) {
      m_selected = m_elements[i].id;
      if (hit == HitTarget::Body)
        beginEdit();
      m_dragging = hit == HitTarget::Body;
      m_last = n;
      emit selectionChanged(m_selected);
      update();
      updateCursorFromHit(hit);
      return;
    }
  }
  emit selectionChanged({});
  update();
  updateCursorFromHit(HitTarget::None);
}

void CanvasOverlay::mouseMoveEvent(QMouseEvent *e) {
  const HitTarget hit = hitTest(e->pos());
  updateCursorFromHit(hit);
  if (!m_dragging || m_selected.isEmpty())
    return;
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  const QPointF d = n - m_last;
  m_last = n;
  for (CanvasElement &el : m_elements) {
    if (el.id == m_selected) {
      el.rect.translate(d);
      emit elementMoved(el.id, el.rect);
      break;
    }
  }
  update();
}

void CanvasOverlay::mouseReleaseEvent(QMouseEvent *e) {
  m_dragging = false;
  updateCursorFromHit(hitTest(e->pos()));
}

void CanvasOverlay::leaveEvent(QEvent *) { setCursor(Qt::ArrowCursor); }
