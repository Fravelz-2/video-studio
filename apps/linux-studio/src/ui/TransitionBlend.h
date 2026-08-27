#pragma once

#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <QString>
#include <QtMath>

namespace vs {

/// Blend two frames for a CapCut-class transition. `mix` 0 = only A, 1 = only B.
inline QImage blendTransition(const QImage &a, const QImage &b, const QString &id, double mix) {
  const double u = mix < 0 ? 0 : (mix > 1 ? 1 : mix);
  QImage out = QImage(a.size().isEmpty() ? b.size() : a.size(), QImage::Format_ARGB32);
  if (out.isNull())
    return b.isNull() ? a : b;
  out.fill(Qt::transparent);
  QPainter p(&out);
  p.setRenderHint(QPainter::SmoothPixmapTransform, true);
  const QRect r = out.rect();
  const QString tid = id == QLatin1String("slide")  ? QStringLiteral("slideleft")
                      : id == QLatin1String("wipe") ? QStringLiteral("wipeleft")
                                                    : id;

  if (tid == QLatin1String("fadeblack") || tid == QLatin1String("fadewhite")) {
    const QColor mid = tid == QLatin1String("fadeblack") ? Qt::black : Qt::white;
    if (u < 0.5) {
      if (!a.isNull())
        p.drawImage(r, a);
      p.fillRect(r, QColor(mid.red(), mid.green(), mid.blue(), int(u * 2.0 * 255)));
    } else {
      if (!b.isNull())
        p.drawImage(r, b);
      p.fillRect(r, QColor(mid.red(), mid.green(), mid.blue(), int((1.0 - u) * 2.0 * 255)));
    }
    return out;
  }

  if (tid.startsWith(QLatin1String("slide"))) {
    const int dx = r.width();
    const int dy = r.height();
    QPoint offA(0, 0);
    QPoint offB(0, 0);
    if (tid == QLatin1String("slideleft")) {
      offA = QPoint(int(-u * dx), 0);
      offB = QPoint(int((1.0 - u) * dx), 0);
    } else if (tid == QLatin1String("slideright")) {
      offA = QPoint(int(u * dx), 0);
      offB = QPoint(int((u - 1.0) * dx), 0);
    } else if (tid == QLatin1String("slideup")) {
      offA = QPoint(0, int(-u * dy));
      offB = QPoint(0, int((1.0 - u) * dy));
    } else {
      offA = QPoint(0, int(u * dy));
      offB = QPoint(0, int((u - 1.0) * dy));
    }
    if (!a.isNull())
      p.drawImage(r.translated(offA), a);
    if (!b.isNull())
      p.drawImage(r.translated(offB), b);
    return out;
  }

  if (tid.startsWith(QLatin1String("wipe")) || tid.startsWith(QLatin1String("circle"))) {
    if (!a.isNull())
      p.drawImage(r, a);
    p.save();
    QPainterPath path;
    if (tid == QLatin1String("wipeleft"))
      path.addRect(QRectF(r.width() * (1.0 - u), 0, r.width() * u, r.height()));
    else if (tid == QLatin1String("wiperight"))
      path.addRect(QRectF(0, 0, r.width() * u, r.height()));
    else if (tid == QLatin1String("wipeup"))
      path.addRect(QRectF(0, r.height() * (1.0 - u), r.width(), r.height() * u));
    else if (tid == QLatin1String("wipedown"))
      path.addRect(QRectF(0, 0, r.width(), r.height() * u));
    else {
      const double rad = u * qHypot(r.width(), r.height()) * 0.5;
      path.addEllipse(r.center(), rad, rad);
      if (tid == QLatin1String("circleclose")) {
        QPainterPath full;
        full.addRect(r);
        path = full.subtracted(path);
      }
    }
    p.setClipPath(path);
    if (!b.isNull())
      p.drawImage(r, b);
    p.restore();
    return out;
  }

  // fade / dissolve / pixelize / zoomin fallback: crossfade
  if (!a.isNull()) {
    p.setOpacity(1.0 - u);
    p.drawImage(r, a);
  }
  if (!b.isNull()) {
    p.setOpacity(u);
    p.drawImage(r, b);
  }
  return out;
}

} // namespace vs
