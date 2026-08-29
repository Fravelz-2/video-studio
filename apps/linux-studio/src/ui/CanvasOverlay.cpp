#include "ui/CanvasOverlay.h"
#include "ui/PreviewEffects.h"
#include "ui/Theme.h"

#include <QLinearGradient>
#include <QMouseEvent>
#include <QPainter>
#include <QPainterPath>
#include <QPaintEvent>
#include <QPixmap>
#include <QWheelEvent>
#include <QtMath>

CanvasOverlay::CanvasOverlay(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, true);
  setMinimumSize(160, 90);
  setMouseTracking(true);
}

bool CanvasOverlay::acceptMouse() const {
  return !m_elements.isEmpty() || m_mask.enabled || m_sphericalEdit || m_clipEdit;
}

void CanvasOverlay::setElements(const QVector<CanvasElement> &els) {
  m_elements = els;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

void CanvasOverlay::setSelected(const QString &id) {
  m_selected = id;
  update();
}

void CanvasOverlay::setMaskEdit(const ClipMask &mask) {
  m_mask = mask;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

void CanvasOverlay::setTitleAnim(double t, double totalDur, bool animIn, bool animOut) {
  const double next = vs::titleAnimAlpha(t, totalDur, animIn, animOut);
  if (qAbs(next - m_titleOpacity) < 0.01)
    return;
  m_titleOpacity = next;
  update();
}

void CanvasOverlay::setSphericalEdit(bool on) {
  m_sphericalEdit = on;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

void CanvasOverlay::setTransitionHint(const QString &id) {
  if (m_transitionHint == id)
    return;
  m_transitionHint = id;
  update();
}

void CanvasOverlay::setPipRects(const QVector<QRectF> &rects) {
  m_pipRects = rects;
  update();
}

void CanvasOverlay::setClipTransformEdit(bool on, const ClipTransform &xf) {
  m_clipEdit = on;
  if (!m_dragging || (m_dragTarget != HitTarget::ClipBody && m_dragTarget != HitTarget::ClipNW &&
                      m_dragTarget != HitTarget::ClipNE && m_dragTarget != HitTarget::ClipSW &&
                      m_dragTarget != HitTarget::ClipSE))
    m_clipXf = xf;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

void CanvasOverlay::beginEdit() { m_history.push(m_elements); }

void CanvasOverlay::undo() {
  if (!m_history.undo(m_elements))
    return;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

void CanvasOverlay::redo() {
  if (!m_history.redo(m_elements))
    return;
  setAttribute(Qt::WA_TransparentForMouseEvents, !acceptMouse());
  update();
}

QRect CanvasOverlay::elementRect(const CanvasElement &el) const {
  const int w = qMax(1, width());
  const int h = qMax(1, height());
  return QRect(int(el.rect.x() * w), int(el.rect.y() * h), int(el.rect.width() * w),
               int(el.rect.height() * h));
}

QRect CanvasOverlay::maskPixelRect() const {
  const int w = qMax(1, width());
  const int h = qMax(1, height());
  return QRect(int(m_mask.rect.x() * w), int(m_mask.rect.y() * h), int(m_mask.rect.width() * w),
               int(m_mask.rect.height() * h));
}

QRect CanvasOverlay::handleRect(const QRect &r, HitTarget corner) const {
  const int s = kHandle;
  switch (corner) {
  case HitTarget::HandleNW:
  case HitTarget::MaskNW:
  case HitTarget::ClipNW:
    return QRect(r.left() - s / 2, r.top() - s / 2, s, s);
  case HitTarget::HandleNE:
  case HitTarget::MaskNE:
  case HitTarget::ClipNE:
    return QRect(r.right() - s / 2, r.top() - s / 2, s, s);
  case HitTarget::HandleSW:
  case HitTarget::MaskSW:
  case HitTarget::ClipSW:
    return QRect(r.left() - s / 2, r.bottom() - s / 2, s, s);
  case HitTarget::HandleSE:
  case HitTarget::MaskSE:
  case HitTarget::ClipSE:
    return QRect(r.right() - s / 2, r.bottom() - s / 2, s, s);
  default:
    return {};
  }
}

CanvasOverlay::HitTarget CanvasOverlay::hitTest(const QPoint &pos) const {
  if (m_mask.enabled) {
    const QRect mr = maskPixelRect();
    for (HitTarget t :
         {HitTarget::MaskNW, HitTarget::MaskNE, HitTarget::MaskSW, HitTarget::MaskSE}) {
      if (handleRect(mr, t).contains(pos))
        return t;
    }
    if (mr.contains(pos))
      return HitTarget::MaskBody;
  }

  for (int i = m_elements.size() - 1; i >= 0; --i) {
    const CanvasElement &el = m_elements[i];
    if (el.kind != QLatin1String("text") && el.kind != QLatin1String("title") &&
        el.kind != QLatin1String("image"))
      continue;
    const QRect r = elementRect(el);
    if (el.id == m_selected) {
      for (HitTarget t :
           {HitTarget::HandleNW, HitTarget::HandleNE, HitTarget::HandleSW, HitTarget::HandleSE}) {
        if (handleRect(r, t).contains(pos))
          return t;
      }
    }
    if (r.contains(pos))
      return HitTarget::Body;
  }
  if (m_clipEdit) {
    const vs::ClipHandle h = vs::hitTestClipTransform(m_clipXf, pos, width(), height(), kHandle);
    switch (h) {
    case vs::ClipHandle::NW:
      return HitTarget::ClipNW;
    case vs::ClipHandle::NE:
      return HitTarget::ClipNE;
    case vs::ClipHandle::SW:
      return HitTarget::ClipSW;
    case vs::ClipHandle::SE:
      return HitTarget::ClipSE;
    case vs::ClipHandle::Body:
      if (!m_sphericalEdit)
        return HitTarget::ClipBody;
      break;
    default:
      break;
    }
  }
  if (m_sphericalEdit)
    return HitTarget::Spherical;
  return HitTarget::None;
}

void CanvasOverlay::updateCursorFromHit(HitTarget hit) {
  if (m_dragging) {
    if (m_dragTarget == HitTarget::Spherical)
      setCursor(Qt::ClosedHandCursor);
    else if (m_dragTarget == HitTarget::Body || m_dragTarget == HitTarget::MaskBody ||
             m_dragTarget == HitTarget::ClipBody)
      setCursor(Qt::ClosedHandCursor);
    else
      setCursor(Qt::SizeFDiagCursor);
    return;
  }
  switch (hit) {
  case HitTarget::Body:
  case HitTarget::MaskBody:
  case HitTarget::ClipBody:
    setCursor(Qt::PointingHandCursor);
    break;
  case HitTarget::HandleNW:
  case HitTarget::HandleSE:
  case HitTarget::MaskNW:
  case HitTarget::MaskSE:
  case HitTarget::ClipNW:
  case HitTarget::ClipSE:
    setCursor(Qt::SizeFDiagCursor);
    break;
  case HitTarget::HandleNE:
  case HitTarget::HandleSW:
  case HitTarget::MaskNE:
  case HitTarget::MaskSW:
  case HitTarget::ClipNE:
  case HitTarget::ClipSW:
    setCursor(Qt::SizeBDiagCursor);
    break;
  case HitTarget::Spherical:
    setCursor(Qt::OpenHandCursor);
    break;
  default:
    setCursor(Qt::ArrowCursor);
    break;
  }
}

void CanvasOverlay::applyResize(QRectF &rect, HitTarget handle, const QPointF &n) {
  QRectF r = rect;
  switch (handle) {
  case HitTarget::HandleNW:
  case HitTarget::MaskNW:
    r.setTopLeft(n);
    break;
  case HitTarget::HandleNE:
  case HitTarget::MaskNE:
    r.setTopRight(n);
    break;
  case HitTarget::HandleSW:
  case HitTarget::MaskSW:
    r.setBottomLeft(n);
    break;
  case HitTarget::HandleSE:
  case HitTarget::MaskSE:
    r.setBottomRight(n);
    break;
  default:
    return;
  }
  if (r.width() < kMinSize) {
    if (handle == HitTarget::HandleNW || handle == HitTarget::HandleSW ||
        handle == HitTarget::MaskNW || handle == HitTarget::MaskSW)
      r.setLeft(r.right() - kMinSize);
    else
      r.setRight(r.left() + kMinSize);
  }
  if (r.height() < kMinSize) {
    if (handle == HitTarget::HandleNW || handle == HitTarget::HandleNE ||
        handle == HitTarget::MaskNW || handle == HitTarget::MaskNE)
      r.setTop(r.bottom() - kMinSize);
    else
      r.setBottom(r.top() + kMinSize);
  }
  rect = r.normalized();
}

void CanvasOverlay::paintEvent(QPaintEvent *) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);

  if (m_mask.enabled) {
    const QRect mr = maskPixelRect();
    // Pixel cut lives in mpv geq; overlay is edit chrome only (outline + handles).
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.setBrush(Qt::NoBrush);
    if (m_mask.kind == QLatin1String("rect"))
      p.drawRect(mr);
    else
      p.drawEllipse(mr);
    p.setBrush(vs::theme::accent());
    p.setPen(Qt::NoPen);
    for (HitTarget t : {HitTarget::MaskNW, HitTarget::MaskNE, HitTarget::MaskSW, HitTarget::MaskSE})
      p.drawRect(handleRect(mr, t));
  }

  if (m_transitionHint.startsWith(QLatin1String("slide")) ||
      m_transitionHint.startsWith(QLatin1String("wipe"))) {
    const int band = qMax(12, width() / 14);
    QLinearGradient g(width() - band, 0, width(), 0);
    if (m_transitionHint.startsWith(QLatin1String("wipe"))) {
      g.setColorAt(0.0, Qt::transparent);
      g.setColorAt(1.0, vs::theme::scrim());
    } else {
      QColor slide = vs::theme::accentSoft();
      slide.setAlpha(160);
      g.setColorAt(0.0, Qt::transparent);
      g.setColorAt(1.0, slide);
    }
    p.fillRect(width() - band, 0, band, height(), g);
  }

  p.setOpacity(1.0);
  for (const QRectF &nr : m_pipRects) {
    const QRect pr = QRect(int(nr.x() * width()), int(nr.y() * height()), int(nr.width() * width()),
                           int(nr.height() * height()));
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.setBrush(Qt::NoBrush);
    p.drawRect(pr);
  }

  if (m_clipEdit) {
    const QRect cr = vs::clipTransformPixelRect(m_clipXf, width(), height());
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.setBrush(Qt::NoBrush);
    p.drawRect(cr);
    p.setBrush(vs::theme::accent());
    p.setPen(Qt::NoPen);
    for (HitTarget t : {HitTarget::ClipNW, HitTarget::ClipNE, HitTarget::ClipSW, HitTarget::ClipSE})
      p.drawRect(handleRect(cr, t));
  }

  p.setOpacity(m_titleOpacity);
  for (const CanvasElement &el : m_elements) {
    const QRect r = elementRect(el);
    if (el.kind == QLatin1String("image")) {
      if (!el.path.isEmpty()) {
        QPixmap px(el.path);
        if (!px.isNull())
          p.drawPixmap(r, px);
      }
      if (el.id == m_selected) {
        p.setPen(QPen(vs::theme::danger(), 1, Qt::DashLine));
        p.setBrush(Qt::NoBrush);
        p.drawRect(r);
        p.setBrush(vs::theme::danger());
        p.setPen(Qt::NoPen);
        for (HitTarget t :
             {HitTarget::HandleNW, HitTarget::HandleNE, HitTarget::HandleSW, HitTarget::HandleSE})
          p.drawRect(handleRect(r, t));
      }
      continue;
    }
    if (el.kind != QLatin1String("text") && el.kind != QLatin1String("title"))
      continue;
    QColor box = vs::theme::background();
    box.setAlpha(el.style == QLatin1String("box") ? 200 : 120);
    p.setBrush(box);
    p.setPen(Qt::NoPen);
    p.drawRoundedRect(r.adjusted(-4, -2, 4, 2), 4, 4);
    QColor fill = vs::theme::foreground();
    if (!el.fill.isEmpty())
      fill = QColor(el.fill);
    if (el.style == QLatin1String("shadow")) {
      p.setPen(vs::theme::shadowInk());
      p.drawText(r.translated(2, 2), Qt::AlignCenter,
                 el.text.isEmpty() ? QStringLiteral("Texto") : el.text);
    }
    QFont f = p.font();
    f.setBold(el.style == QLatin1String("bold"));
    p.setFont(f);
    p.setPen(fill);
    p.drawText(r, Qt::AlignCenter, el.text.isEmpty() ? QStringLiteral("Texto") : el.text);
    if (el.id == m_selected) {
      p.setPen(QPen(vs::theme::danger(), 1, Qt::DashLine));
      p.setBrush(Qt::NoBrush);
      p.drawRect(r);
      p.setBrush(vs::theme::danger());
      p.setPen(Qt::NoPen);
      for (HitTarget t :
           {HitTarget::HandleNW, HitTarget::HandleNE, HitTarget::HandleSW, HitTarget::HandleSE})
        p.drawRect(handleRect(r, t));
    }
  }
  p.setOpacity(1.0);
}

void CanvasOverlay::mousePressEvent(QMouseEvent *e) {
  const HitTarget hit = hitTest(e->pos());
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  m_dragTarget = HitTarget::None;
  m_dragging = false;

  if (hit == HitTarget::MaskBody || hit == HitTarget::MaskNW || hit == HitTarget::MaskNE ||
      hit == HitTarget::MaskSW || hit == HitTarget::MaskSE) {
    m_dragging = true;
    m_dragTarget = hit;
    m_last = n;
    updateCursorFromHit(hit);
    return;
  }

  if (hit == HitTarget::Spherical) {
    m_dragging = true;
    m_dragTarget = HitTarget::Spherical;
    m_last = n;
    updateCursorFromHit(hit);
    return;
  }

  if (hit == HitTarget::ClipBody || hit == HitTarget::ClipNW || hit == HitTarget::ClipNE ||
      hit == HitTarget::ClipSW || hit == HitTarget::ClipSE) {
    m_dragging = true;
    m_dragTarget = hit;
    m_last = n;
    m_clipUndoPending = true;
    updateCursorFromHit(hit);
    return;
  }

  m_selected.clear();
  for (int i = m_elements.size() - 1; i >= 0; --i) {
    if (m_elements[i].kind != QLatin1String("text") && m_elements[i].kind != QLatin1String("title"))
      continue;
    const QRect r = elementRect(m_elements[i]);
    if (!r.adjusted(-kHandle, -kHandle, kHandle, kHandle).contains(e->pos()))
      continue;
    m_selected = m_elements[i].id;
    beginEdit();
    m_dragging = true;
    // Re-test with selection so corner handles resolve correctly.
    m_dragTarget = hitTest(e->pos());
    if (m_dragTarget == HitTarget::None || m_dragTarget == HitTarget::Spherical ||
        m_dragTarget == HitTarget::MaskBody || m_dragTarget >= HitTarget::MaskNW)
      m_dragTarget = HitTarget::Body;
    m_last = n;
    emit selectionChanged(m_selected);
    update();
    updateCursorFromHit(m_dragTarget);
    return;
  }

  emit selectionChanged({});
  update();
  updateCursorFromHit(HitTarget::None);
}

void CanvasOverlay::mouseMoveEvent(QMouseEvent *e) {
  const HitTarget hit = hitTest(e->pos());
  if (!m_dragging)
    updateCursorFromHit(hit);
  else
    updateCursorFromHit(m_dragTarget);

  if (!m_dragging)
    return;
  const QPointF n(double(e->pos().x()) / qMax(1, width()),
                  double(e->pos().y()) / qMax(1, height()));
  const QPointF d = n - m_last;

  if (m_dragTarget == HitTarget::Spherical) {
    emit sphericalDelta(d.x() * 180.0, -d.y() * 90.0, 0.0);
    m_last = n;
    return;
  }

  if (m_dragTarget == HitTarget::MaskBody) {
    m_mask.rect.translate(d);
    m_last = n;
    emit maskChanged(m_mask);
    update();
    return;
  }
  if (m_dragTarget == HitTarget::MaskNW || m_dragTarget == HitTarget::MaskNE ||
      m_dragTarget == HitTarget::MaskSW || m_dragTarget == HitTarget::MaskSE) {
    applyResize(m_mask.rect, m_dragTarget, n);
    m_last = n;
    emit maskChanged(m_mask);
    update();
    return;
  }

  if (m_dragTarget == HitTarget::ClipBody) {
    if (m_clipUndoPending) {
      m_clipUndoPending = false;
      emit clipTransformEditBegan();
    }
    m_clipXf = vs::moveClipTransform(m_clipXf, d);
    m_last = n;
    emit clipTransformEdited(m_clipXf);
    update();
    return;
  }
  if (m_dragTarget == HitTarget::ClipNW || m_dragTarget == HitTarget::ClipNE ||
      m_dragTarget == HitTarget::ClipSW || m_dragTarget == HitTarget::ClipSE) {
    if (m_clipUndoPending) {
      m_clipUndoPending = false;
      emit clipTransformEditBegan();
    }
    vs::ClipHandle handle = vs::ClipHandle::None;
    if (m_dragTarget == HitTarget::ClipNW)
      handle = vs::ClipHandle::NW;
    else if (m_dragTarget == HitTarget::ClipNE)
      handle = vs::ClipHandle::NE;
    else if (m_dragTarget == HitTarget::ClipSW)
      handle = vs::ClipHandle::SW;
    else
      handle = vs::ClipHandle::SE;
    m_clipXf = vs::resizeClipTransform(m_clipXf, handle, n);
    m_last = n;
    emit clipTransformEdited(m_clipXf);
    update();
    return;
  }

  if (m_selected.isEmpty())
    return;
  for (CanvasElement &el : m_elements) {
    if (el.id != m_selected)
      continue;
    if (m_dragTarget == HitTarget::Body) {
      el.rect.translate(d);
      m_last = n;
    } else {
      applyResize(el.rect, m_dragTarget, n);
      m_last = n;
    }
    emit elementMoved(el.id, el.rect);
    break;
  }
  update();
}

void CanvasOverlay::mouseReleaseEvent(QMouseEvent *e) {
  m_dragging = false;
  m_dragTarget = HitTarget::None;
  m_clipUndoPending = false;
  updateCursorFromHit(hitTest(e->pos()));
}

void CanvasOverlay::wheelEvent(QWheelEvent *e) {
  if (!m_sphericalEdit) {
    e->ignore();
    return;
  }
  const double delta = e->angleDelta().y() > 0 ? -5.0 : 5.0;
  emit sphericalDelta(0.0, 0.0, delta);
  e->accept();
}

void CanvasOverlay::leaveEvent(QEvent *) { setCursor(Qt::ArrowCursor); }
