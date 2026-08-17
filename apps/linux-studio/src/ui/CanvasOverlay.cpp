#include "ui/CanvasOverlay.h"
#include "ui/Theme.h"

#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>

namespace {

constexpr int kHandleSize = 8;
constexpr int kHandleHalf = kHandleSize / 2;

} // namespace

CanvasOverlay::CanvasOverlay(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, false);
  setMinimumSize(160, 90);
  setMouseTracking(true);
}

void CanvasOverlay::setElements(const QVector<CanvasElement> &els) {
  m_elements = els;
  update();
}

void CanvasOverlay::setSelected(const QString &id) {
  m_selected = id;
  update();
}

QRect CanvasOverlay::elementRect(const CanvasElement &el) const {
  const int w = qMax(1, width());
  const int h = qMax(1, height());
  return QRect(int(el.rect.x() * w), int(el.rect.y() * h),
               int(el.rect.width() * w), int(el.rect.height() * h));
}

CanvasOverlay::HitTarget CanvasOverlay::hitTest(const QPoint &pos) const {
  if (m_selected.isEmpty())
    return HitTarget::None;

  const CanvasElement *selected = nullptr;
  for (const CanvasElement &el : m_elements) {
    if (el.id == m_selected) {
      selected = &el;
      break;
    }
  }
  if (!selected)
    return HitTarget::None;

  const QRect r = elementRect(*selected);
  const auto handleRect = [&](const QPoint &hp) {
    return QRect(hp.x() - kHandleHalf, hp.y() - kHandleHalf, kHandleSize, kHandleSize);
  };

  if (handleRect(r.topLeft()).contains(pos))
    return HitTarget::HandleNW;
  if (handleRect(r.topRight()).contains(pos))
    return HitTarget::HandleNE;
  if (handleRect(r.bottomLeft()).contains(pos))
    return HitTarget::HandleSW;
  if (handleRect(r.bottomRight()).contains(pos))
    return HitTarget::HandleSE;

  for (int i = m_elements.size() - 1; i >= 0; --i) {
    const QRect er = elementRect(m_elements[i]);
    if (er.contains(pos))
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
  case HitTarget::HandleNW:
  case HitTarget::HandleSE:
    setCursor(Qt::SizeFDiagCursor);
    break;
  case HitTarget::HandleNE:
  case HitTarget::HandleSW:
    setCursor(Qt::SizeBDiagCursor);
    break;
  case HitTarget::Body:
    setCursor(Qt::PointingHandCursor);
    break;
  case HitTarget::None:
  default:
    setCursor(Qt::ArrowCursor);
    break;
  }
}

void CanvasOverlay::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);
  for (const CanvasElement &el : m_elements) {
    const QRect r = elementRect(el);
    if (el.kind == QLatin1String("text")) {
      p.setPen(Qt::white);
      p.drawText(r, Qt::AlignCenter, el.text.isEmpty() ? QStringLiteral("Texto") : el.text);
    } else if (el.kind == QLatin1String("mask")) {
      p.setPen(QPen(QColor(255, 200, 80), 2, Qt::DashLine));
      p.drawRect(r);
    } else {
      p.fillRect(r, QColor(80, 160, 220, int(180 * el.opacity)));
    }
    if (el.id == m_selected) {
      p.setPen(QPen(vs::theme::danger(), 2));
      p.drawRect(r);
      for (const QPoint &hp :
           {r.topLeft(), r.topRight(), r.bottomLeft(), r.bottomRight()}) {
        p.fillRect(QRect(hp.x() - kHandleHalf, hp.y() - kHandleHalf, kHandleSize, kHandleSize),
                   vs::theme::danger());
      }
    }
  }
}

void CanvasOverlay::mousePressEvent(QMouseEvent *e) {
  const HitTarget hit = hitTest(e->pos());
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  m_selected.clear();
  for (int i = m_elements.size() - 1; i >= 0; --i) {
    if (m_elements[i].rect.contains(n)) {
      m_selected = m_elements[i].id;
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
