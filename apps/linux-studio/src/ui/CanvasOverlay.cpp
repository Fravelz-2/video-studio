#include "ui/CanvasOverlay.h"

#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>

CanvasOverlay::CanvasOverlay(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, false);
  setMinimumSize(160, 90);
}

void CanvasOverlay::setElements(const QVector<CanvasElement> &els) {
  m_elements = els;
  update();
}

void CanvasOverlay::setSelected(const QString &id) {
  m_selected = id;
  update();
}

void CanvasOverlay::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);
  for (const CanvasElement &el : m_elements) {
    const QRect r(int(el.rect.x() * width()), int(el.rect.y() * height()),
                  int(el.rect.width() * width()), int(el.rect.height() * height()));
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
      p.setPen(QPen(QColor(255, 80, 80), 2));
      p.drawRect(r);
      for (const QPoint &hp :
           {r.topLeft(), r.topRight(), r.bottomLeft(), r.bottomRight()}) {
        p.fillRect(QRect(hp.x() - 4, hp.y() - 4, 8, 8), QColor(255, 80, 80));
      }
    }
  }
}

void CanvasOverlay::mousePressEvent(QMouseEvent *e) {
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  m_selected.clear();
  for (int i = m_elements.size() - 1; i >= 0; --i) {
    if (m_elements[i].rect.contains(n)) {
      m_selected = m_elements[i].id;
      m_dragging = true;
      m_last = n;
      emit selectionChanged(m_selected);
      update();
      return;
    }
  }
  emit selectionChanged({});
  update();
}

void CanvasOverlay::mouseMoveEvent(QMouseEvent *e) {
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

void CanvasOverlay::mouseReleaseEvent(QMouseEvent *) { m_dragging = false; }
