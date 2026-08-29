#pragma once

#include "ui/EffectCatalog.h"
#include "ui/TimelineTypes.h"

#include <QPoint>
#include <QPointF>
#include <QRect>
#include <QRectF>
#include <QString>
#include <QStringList>
#include <QtGlobal>

namespace vs {

inline constexpr double kClipScaleMin = 0.05;
inline constexpr double kClipScaleMax = 3.0;
inline constexpr int kClipHandlePx = 8;

enum class ClipHandle { None, Body, NW, NE, SW, SE };

inline QRectF clipTransformRect(const ClipTransform &xf) {
  const double w = qBound(0.02, xf.w * xf.scale, 2.0);
  const double h = qBound(0.02, xf.h * xf.scale, 2.0);
  return QRectF(xf.x, xf.y, w, h);
}

inline QRect clipTransformPixelRect(const ClipTransform &xf, int widgetW, int widgetH) {
  const QRectF n = clipTransformRect(xf);
  const int w = qMax(1, widgetW);
  const int h = qMax(1, widgetH);
  return QRect(int(n.x() * w), int(n.y() * h), int(n.width() * w), int(n.height() * h));
}

inline QRect clipHandleRect(const QRect &r, ClipHandle corner, int handlePx = kClipHandlePx) {
  const int s = handlePx > 0 ? handlePx : kClipHandlePx;
  switch (corner) {
  case ClipHandle::NW:
    return QRect(r.left() - s / 2, r.top() - s / 2, s, s);
  case ClipHandle::NE:
    return QRect(r.right() - s / 2, r.top() - s / 2, s, s);
  case ClipHandle::SW:
    return QRect(r.left() - s / 2, r.bottom() - s / 2, s, s);
  case ClipHandle::SE:
    return QRect(r.right() - s / 2, r.bottom() - s / 2, s, s);
  default:
    return {};
  }
}

inline ClipHandle hitTestClipTransform(const ClipTransform &xf, QPoint pos, int widgetW,
                                       int widgetH, int handlePx = kClipHandlePx) {
  const QRect r = clipTransformPixelRect(xf, widgetW, widgetH);
  for (ClipHandle h : {ClipHandle::NW, ClipHandle::NE, ClipHandle::SW, ClipHandle::SE}) {
    if (clipHandleRect(r, h, handlePx).contains(pos))
      return h;
  }
  if (r.contains(pos))
    return ClipHandle::Body;
  return ClipHandle::None;
}

inline ClipTransform moveClipTransform(ClipTransform xf, QPointF delta) {
  xf.x += delta.x();
  xf.y += delta.y();
  return xf;
}

inline ClipTransform resizeClipTransform(ClipTransform xf, ClipHandle handle, QPointF n) {
  const QRectF r = clipTransformRect(xf);
  const double baseW = qMax(0.02, xf.w);
  const double baseH = qMax(0.02, xf.h);
  QPointF anchor;
  double sx = 0;
  double sy = 0;
  switch (handle) {
  case ClipHandle::SE:
    anchor = r.topLeft();
    sx = (n.x() - anchor.x()) / baseW;
    sy = (n.y() - anchor.y()) / baseH;
    break;
  case ClipHandle::NW:
    anchor = r.bottomRight();
    sx = (anchor.x() - n.x()) / baseW;
    sy = (anchor.y() - n.y()) / baseH;
    break;
  case ClipHandle::NE:
    anchor = r.bottomLeft();
    sx = (n.x() - anchor.x()) / baseW;
    sy = (anchor.y() - n.y()) / baseH;
    break;
  case ClipHandle::SW:
    anchor = r.topRight();
    sx = (anchor.x() - n.x()) / baseW;
    sy = (n.y() - anchor.y()) / baseH;
    break;
  default:
    return xf;
  }
  const double scale = qBound(kClipScaleMin, qMin(sx, sy), kClipScaleMax);
  xf.scale = scale;
  switch (handle) {
  case ClipHandle::SE:
    xf.x = anchor.x();
    xf.y = anchor.y();
    break;
  case ClipHandle::NW:
    xf.x = anchor.x() - baseW * scale;
    xf.y = anchor.y() - baseH * scale;
    break;
  case ClipHandle::NE:
    xf.x = anchor.x();
    xf.y = anchor.y() - baseH * scale;
    break;
  case ClipHandle::SW:
    xf.x = anchor.x() - baseW * scale;
    xf.y = anchor.y();
    break;
  default:
    break;
  }
  return xf;
}

/// libmpv/FFmpeg chain matching engine `sampled_transform_vf` with source-relative iw/ih.
inline QString clipTransformVf(const ClipTransform &xf) {
  if (clipTransformIdentity(xf))
    return {};
  const double dw = qBound(0.02, xf.w * xf.scale, 2.0);
  const double dh = qBound(0.02, xf.h * xf.scale, 2.0);
  QStringList parts;
  parts << QStringLiteral("scale=iw*%1:ih*%2:force_original_aspect_ratio=decrease")
               .arg(dw, 0, 'f', 4)
               .arg(dh, 0, 'f', 4);
  if (qAbs(xf.rotation) >= 0.5)
    parts
        << QStringLiteral("rotate=%1*PI/180:ow=rotw:oh=roth:c=black@0").arg(xf.rotation, 0, 'f', 2);
  if (dw <= 1.0 + 1e-6 && dh <= 1.0 + 1e-6) {
    parts << QStringLiteral("pad=iw/%1:ih/%2:%3*iw/%1:%4*ih/%2:black")
                 .arg(dw, 0, 'f', 4)
                 .arg(dh, 0, 'f', 4)
                 .arg(xf.x, 0, 'f', 4)
                 .arg(xf.y, 0, 'f', 4);
  }
  if (qAbs(xf.opacity - 1.0) >= 0.01)
    parts << QStringLiteral("format=yuva420p,colorchannelmixer=aa=%1")
                 .arg(qBound(0.0, xf.opacity, 1.0), 0, 'f', 3);
  return parts.join(QLatin1Char(','));
}

} // namespace vs
