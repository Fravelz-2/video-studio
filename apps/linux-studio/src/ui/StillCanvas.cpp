#include "ui/StillCanvas.h"

#include <QMouseEvent>
#include <QPainter>
#include <QPaintEvent>
#include <QResizeEvent>
#include <algorithm>

StillCanvas::StillCanvas(QWidget *parent) : QWidget(parent) {
  setMinimumSize(320, 180);
  setMouseTracking(true);
  setFocusPolicy(Qt::ClickFocus);
  setObjectName(QStringLiteral("StillCanvas"));
}

void StillCanvas::setBaseImage(const QImage &img) {
  m_base = img;
  rebuildPreview();
  update();
}

void StillCanvas::setCrop(const vs::StillCrop &crop) {
  m_crop = crop;
  rebuildPreview();
  update();
}

void StillCanvas::setLook(const vs::StillLook &look) {
  m_look = look;
  rebuildPreview();
  update();
}

void StillCanvas::setOverlays(const QVector<vs::StillOverlay> &overlays) {
  m_overlays = overlays;
  rebuildPreview();
  update();
}

void StillCanvas::setSelectedOverlay(const QString &id) {
  if (m_selected == id)
    return;
  m_selected = id;
  update();
  emit selectionChanged(id);
}

QImage StillCanvas::bake() const {
  return vs::stillBake(m_base, m_crop, m_look, m_overlays, 0);
}

void StillCanvas::rebuildPreview() {
  if (m_base.isNull()) {
    m_preview = {};
    return;
  }
  const int w = std::max(1, width() - 16);
  m_preview = vs::stillBake(m_base, m_crop, m_look, m_overlays, w);
}

QRectF StillCanvas::imageRect() const {
  if (m_preview.isNull())
    return {};
  const QSize avail = size() - QSize(16, 16);
  QSize scaled = m_preview.size();
  scaled.scale(avail, Qt::KeepAspectRatio);
  const qreal x = (width() - scaled.width()) * 0.5;
  const qreal y = (height() - scaled.height()) * 0.5;
  return QRectF(x, y, scaled.width(), scaled.height());
}

QPointF StillCanvas::toNorm(const QPoint &pos) const {
  const QRectF r = imageRect();
  if (r.isEmpty())
    return {};
  return QPointF((pos.x() - r.x()) / r.width(), (pos.y() - r.y()) / r.height());
}

QString StillCanvas::hitTest(const QPoint &pos) const {
  const QPointF n = toNorm(pos);
  for (int i = m_overlays.size() - 1; i >= 0; --i) {
    if (m_overlays[i].rect.contains(n))
      return m_overlays[i].id;
  }
  return {};
}

void StillCanvas::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.fillRect(rect(), QColor(QStringLiteral("#0a0a0c")));
  if (m_preview.isNull()) {
    p.setPen(QColor(QStringLiteral("#71717a")));
    p.drawText(rect(), Qt::AlignCenter,
               QStringLiteral("Captura un fotograma desde el panel Foto"));
    return;
  }
  const QRectF r = imageRect();
  p.drawImage(r, m_preview);
  if (!m_selected.isEmpty()) {
    for (const vs::StillOverlay &o : m_overlays) {
      if (o.id != m_selected)
        continue;
      QRectF box(r.x() + o.rect.x() * r.width(), r.y() + o.rect.y() * r.height(),
                 o.rect.width() * r.width(), o.rect.height() * r.height());
      p.setPen(QPen(QColor(QStringLiteral("#a78bfa")), 2, Qt::DashLine));
      p.setBrush(Qt::NoBrush);
      p.drawRect(box);
      break;
    }
  }
}

void StillCanvas::mousePressEvent(QMouseEvent *event) {
  if (event->button() != Qt::LeftButton)
    return;
  const QString id = hitTest(event->pos());
  setSelectedOverlay(id);
  if (id.isEmpty())
    return;
  for (const vs::StillOverlay &o : m_overlays) {
    if (o.id != id)
      continue;
    m_dragging = true;
    m_dragStartNorm = toNorm(event->pos());
    m_dragStartRect = o.rect;
    break;
  }
}

void StillCanvas::mouseMoveEvent(QMouseEvent *event) {
  if (!m_dragging || m_selected.isEmpty())
    return;
  const QPointF n = toNorm(event->pos());
  const QPointF d = n - m_dragStartNorm;
  QRectF r = m_dragStartRect.translated(d);
  r.moveLeft(std::clamp(r.x(), 0.0, 1.0 - r.width()));
  r.moveTop(std::clamp(r.y(), 0.0, 1.0 - r.height()));
  for (vs::StillOverlay &o : m_overlays) {
    if (o.id != m_selected)
      continue;
    o.rect = r;
    rebuildPreview();
    update();
    emit overlayMoved(o.id, o.rect);
    break;
  }
}

void StillCanvas::mouseReleaseEvent(QMouseEvent *) { m_dragging = false; }

void StillCanvas::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  rebuildPreview();
}
