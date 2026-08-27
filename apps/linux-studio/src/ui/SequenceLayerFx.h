#pragma once

#include "ui/ProjectSession.h"
#include "ui/StillTypes.h"
#include "ui/TimelineTypes.h"

#include <QColor>
#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <QRandomGenerator>
#include <QtGlobal>
#include <QtMath>

namespace vs {

inline StillLook stillLookFromProject(const ProjectLook &look) {
  StillLook s;
  s.brightness = look.brightness;
  s.contrast = look.contrast;
  s.saturation = look.saturation;
  s.temperature = look.temperature;
  s.tint = look.tint;
  s.preset = look.preset;
  return s;
}

inline bool clipHasMedioOnlyFx(const TimelineClip &c) {
  if (c.spherical.enabled)
    return true;
  for (const ClipFilter &f : c.filters) {
    if (!f.enabled)
      continue;
    if (f.id == QLatin1String("lut3d") || f.id == QLatin1String("chromakey"))
      return true;
  }
  return false;
}

inline QImage applyClipMask(QImage img, const ClipMask &mask) {
  if (img.isNull() || !mask.enabled)
    return img;
  img = img.convertToFormat(QImage::Format_ARGB32);
  QImage alpha(img.size(), QImage::Format_ARGB32);
  alpha.fill(Qt::transparent);
  QPainter p(&alpha);
  p.setRenderHint(QPainter::Antialiasing, true);
  const QRectF r(mask.rect.x() * img.width(), mask.rect.y() * img.height(),
                 mask.rect.width() * img.width(), mask.rect.height() * img.height());
  QPainterPath path;
  if (mask.kind == QLatin1String("rect"))
    path.addRect(r);
  else
    path.addEllipse(r);
  QColor fill(255, 255, 255, 255);
  if (mask.feather > 1e-4) {
    const int rad = qMax(1, int(mask.feather * qMin(img.width(), img.height())));
    QRadialGradient g(r.center(), qMax(r.width(), r.height()) * 0.5 + rad);
    g.setColorAt(0.0, fill);
    g.setColorAt(qBound(0.0, 1.0 - mask.feather * 4.0, 0.95), fill);
    g.setColorAt(1.0, QColor(255, 255, 255, 0));
    p.fillPath(path, g);
  } else {
    p.fillPath(path, fill);
  }
  p.end();

  for (int y = 0; y < img.height(); ++y) {
    auto *dst = reinterpret_cast<QRgb *>(img.scanLine(y));
    const auto *msk = reinterpret_cast<const QRgb *>(alpha.constScanLine(y));
    for (int x = 0; x < img.width(); ++x) {
      int a = qAlpha(msk[x]);
      if (mask.invert)
        a = 255 - a;
      const int srcA = qAlpha(dst[x]);
      dst[x] = qRgba(qRed(dst[x]), qGreen(dst[x]), qBlue(dst[x]), srcA * a / 255);
    }
  }
  return img;
}

inline QImage applyCheapFilters(QImage img, const QVector<ClipFilter> &filters) {
  if (img.isNull())
    return img;
  for (const ClipFilter &f : filters) {
    if (!f.enabled)
      continue;
    if (f.id == QLatin1String("bw")) {
      QImage g = img.convertToFormat(QImage::Format_Grayscale8);
      img = g.convertToFormat(QImage::Format_ARGB32);
    } else if (f.id == QLatin1String("blur")) {
      const int r = qMax(1, int(f.amount * 8.0 + 0.5));
      const QSize small(qMax(1, img.width() / (r + 1)), qMax(1, img.height() / (r + 1)));
      img = img.scaled(small, Qt::IgnoreAspectRatio, Qt::SmoothTransformation)
                .scaled(img.size(), Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    } else if (f.id == QLatin1String("contrast") || f.id == QLatin1String("brightness")) {
      StillLook look;
      if (f.id == QLatin1String("contrast"))
        look.contrast = qBound(0.2, 0.5 + f.amount * 1.5, 2.0);
      else
        look.brightness = qBound(-0.5, (f.amount - 0.5) * 0.8, 0.5);
      img = stillApplyLook(img, look);
    } else if (f.id == QLatin1String("vignette")) {
      img = img.convertToFormat(QImage::Format_ARGB32);
      QPainter p(&img);
      QRadialGradient g(QPointF(img.width() / 2.0, img.height() / 2.0),
                        qMax(img.width(), img.height()) * 0.65);
      g.setColorAt(0.45, QColor(0, 0, 0, 0));
      g.setColorAt(1.0, QColor(0, 0, 0, int(qBound(0.0, f.amount, 1.0) * 180)));
      p.fillRect(img.rect(), g);
      p.end();
    } else if (f.id == QLatin1String("grain")) {
      img = img.convertToFormat(QImage::Format_ARGB32);
      auto *rng = QRandomGenerator::global();
      const int amp = int(qBound(0.0, f.amount, 1.0) * 28);
      for (int y = 0; y < img.height(); ++y) {
        auto *line = reinterpret_cast<QRgb *>(img.scanLine(y));
        for (int x = 0; x < img.width(); ++x) {
          const int n = int(rng->bounded(amp * 2 + 1)) - amp;
          line[x] = qRgba(qBound(0, qRed(line[x]) + n, 255), qBound(0, qGreen(line[x]) + n, 255),
                          qBound(0, qBlue(line[x]) + n, 255), qAlpha(line[x]));
        }
      }
    }
  }
  return img;
}

inline QImage applySequenceLayerFx(QImage img, const ProjectLook &look,
                                   const QVector<ClipFilter> &filters, const ClipMask &mask) {
  img = stillApplyLook(img, stillLookFromProject(look));
  img = applyCheapFilters(img, filters);
  img = applyClipMask(img, mask);
  return img;
}

} // namespace vs
