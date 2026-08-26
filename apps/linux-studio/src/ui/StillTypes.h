#pragma once

#include <QColor>
#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <QRectF>
#include <QString>
#include <QVector>
#include <QtMath>
#include <algorithm>
#include <cmath>

namespace vs {

struct StillLook {
  double brightness = 0.0;  // -1..1
  double contrast = 1.0;    // 0..2
  double saturation = 1.0;  // 0..2
  double temperature = 0.0; // -1..1
  double tint = 0.0;        // -1..1
  QString preset;
};

struct StillCrop {
  /// free | 1:1 | 9:16 | 16:9 | 4:5
  QString ratio = QStringLiteral("free");
  /// Normalized rect in source image (0–1). Empty / invalid → full frame.
  QRectF rect{0, 0, 1, 1};
};

struct StillOverlay {
  QString id;
  /// text | rect | ellipse | mask_rect | mask_ellipse
  QString kind = QStringLiteral("text");
  QRectF rect{0.2, 0.2, 0.4, 0.2};
  QString text;
  /// plain | bold | shadow | box
  QString style = QStringLiteral("plain");
  QString fill = QStringLiteral("#ffffff");
  double opacity = 1.0;
};

inline QColor stillParseColor(const QString &fill, const QColor &fallback = Qt::white) {
  if (fill.isEmpty())
    return fallback;
  QColor c(fill);
  return c.isValid() ? c : fallback;
}

inline QRect stillPixelCrop(const QSize &src, const StillCrop &crop) {
  if (src.isEmpty())
    return {};
  QRectF n = crop.rect;
  if (!n.isValid() || n.width() <= 0 || n.height() <= 0)
    n = QRectF(0, 0, 1, 1);
  n = n.intersected(QRectF(0, 0, 1, 1));
  if (n.isEmpty())
    n = QRectF(0, 0, 1, 1);

  auto fitRatio = [&](double rw, double rh) {
    const double srcAspect = double(src.width()) / double(src.height());
    const double want = rw / rh;
    double nw = 1.0, nh = 1.0;
    if (srcAspect > want) {
      nw = want / srcAspect;
      nh = 1.0;
    } else {
      nw = 1.0;
      nh = srcAspect / want;
    }
    return QRectF((1.0 - nw) * 0.5, (1.0 - nh) * 0.5, nw, nh);
  };

  if (crop.ratio == QLatin1String("1:1"))
    n = fitRatio(1, 1);
  else if (crop.ratio == QLatin1String("9:16"))
    n = fitRatio(9, 16);
  else if (crop.ratio == QLatin1String("16:9"))
    n = fitRatio(16, 9);
  else if (crop.ratio == QLatin1String("4:5"))
    n = fitRatio(4, 5);

  const int x = int(std::floor(n.x() * src.width()));
  const int y = int(std::floor(n.y() * src.height()));
  const int w = std::max(1, int(std::ceil(n.width() * src.width())));
  const int h = std::max(1, int(std::ceil(n.height() * src.height())));
  return QRect(x, y, w, h).intersected(QRect(QPoint(0, 0), src));
}

inline QImage stillApplyLook(const QImage &src, const StillLook &look) {
  if (src.isNull())
    return {};
  QImage img = src.convertToFormat(QImage::Format_ARGB32);
  const double b = look.brightness;
  const double c = look.contrast;
  const double s = look.saturation;
  const double temp = look.temperature;
  const double tint = look.tint;
  if (qFuzzyIsNull(b) && qFuzzyCompare(c, 1.0) && qFuzzyCompare(s, 1.0) && qFuzzyIsNull(temp) &&
      qFuzzyIsNull(tint))
    return img;

  for (int y = 0; y < img.height(); ++y) {
    auto *line = reinterpret_cast<QRgb *>(img.scanLine(y));
    for (int x = 0; x < img.width(); ++x) {
      QColor col = QColor::fromRgba(line[x]);
      double r = col.redF();
      double g = col.greenF();
      double bl = col.blueF();
      // Contrast around mid grey, then brightness.
      r = (r - 0.5) * c + 0.5 + b;
      g = (g - 0.5) * c + 0.5 + b;
      bl = (bl - 0.5) * c + 0.5 + b;
      const double gray = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      r = gray + (r - gray) * s;
      g = gray + (g - gray) * s;
      bl = gray + (bl - gray) * s;
      r += temp * 0.08;
      bl -= temp * 0.08;
      g += tint * 0.06;
      r = std::clamp(r, 0.0, 1.0);
      g = std::clamp(g, 0.0, 1.0);
      bl = std::clamp(bl, 0.0, 1.0);
      col.setRgbF(r, g, bl, col.alphaF());
      line[x] = col.rgba();
    }
  }
  return img;
}

inline void stillPaintOverlay(QPainter &p, const StillOverlay &o, const QSize &canvas) {
  if (canvas.isEmpty())
    return;
  QRectF r(o.rect.x() * canvas.width(), o.rect.y() * canvas.height(),
           o.rect.width() * canvas.width(), o.rect.height() * canvas.height());
  if (r.width() < 1 || r.height() < 1)
    return;
  p.save();
  p.setOpacity(std::clamp(o.opacity, 0.0, 1.0));
  QColor fill = stillParseColor(o.fill);
  if (o.kind == QLatin1String("text")) {
    QFont f = p.font();
    f.setPixelSize(std::max(12, int(r.height() * 0.55)));
    f.setBold(o.style == QLatin1String("bold") || o.style == QLatin1String("box"));
    p.setFont(f);
    if (o.style == QLatin1String("box")) {
      p.setPen(Qt::NoPen);
      p.setBrush(QColor(0, 0, 0, 160));
      p.drawRoundedRect(r, 6, 6);
    }
    if (o.style == QLatin1String("shadow")) {
      p.setPen(QColor(0, 0, 0, 180));
      p.drawText(r.translated(2, 2), Qt::AlignCenter | Qt::TextWordWrap, o.text);
    }
    p.setPen(fill);
    p.drawText(r, Qt::AlignCenter | Qt::TextWordWrap, o.text);
  } else if (o.kind == QLatin1String("rect") || o.kind == QLatin1String("mask_rect")) {
    fill.setAlphaF(std::clamp(o.opacity, 0.0, 1.0));
    p.setPen(Qt::NoPen);
    p.setBrush(fill);
    p.drawRect(r);
  } else if (o.kind == QLatin1String("ellipse") || o.kind == QLatin1String("mask_ellipse")) {
    fill.setAlphaF(std::clamp(o.opacity, 0.0, 1.0));
    p.setPen(Qt::NoPen);
    p.setBrush(fill);
    p.drawEllipse(r);
  }
  p.restore();
}

/// Compose cropped + looked base and overlays into a final image.
inline QImage stillBake(const QImage &base, const StillCrop &crop, const StillLook &look,
                        const QVector<StillOverlay> &overlays, int outWidth = 0) {
  if (base.isNull())
    return {};
  const QRect pix = stillPixelCrop(base.size(), crop);
  if (pix.isEmpty())
    return {};
  QImage cropped = base.copy(pix);
  QImage graded = stillApplyLook(cropped, look);

  // Apply mask overlays by intersecting alpha.
  QImage canvas = graded.convertToFormat(QImage::Format_ARGB32);
  bool hasMask = false;
  for (const StillOverlay &o : overlays) {
    if (o.kind.startsWith(QLatin1String("mask_"))) {
      hasMask = true;
      break;
    }
  }
  if (hasMask) {
    QImage mask(canvas.size(), QImage::Format_ARGB32);
    mask.fill(Qt::transparent);
    QPainter mp(&mask);
    mp.setRenderHint(QPainter::Antialiasing);
    for (const StillOverlay &o : overlays) {
      if (!o.kind.startsWith(QLatin1String("mask_")))
        continue;
      StillOverlay solid = o;
      solid.fill = QStringLiteral("#ffffff");
      solid.opacity = 1.0;
      stillPaintOverlay(mp, solid, canvas.size());
    }
    mp.end();
    for (int y = 0; y < canvas.height(); ++y) {
      auto *dst = reinterpret_cast<QRgb *>(canvas.scanLine(y));
      const auto *ms = reinterpret_cast<const QRgb *>(mask.constScanLine(y));
      for (int x = 0; x < canvas.width(); ++x) {
        const int a = qAlpha(ms[x]);
        QColor c = QColor::fromRgba(dst[x]);
        c.setAlpha(c.alpha() * a / 255);
        dst[x] = c.rgba();
      }
    }
  }

  {
    QPainter p(&canvas);
    p.setRenderHint(QPainter::Antialiasing);
    p.setRenderHint(QPainter::TextAntialiasing);
    for (const StillOverlay &o : overlays) {
      if (o.kind.startsWith(QLatin1String("mask_")))
        continue;
      stillPaintOverlay(p, o, canvas.size());
    }
  }

  if (outWidth > 0 && canvas.width() != outWidth && canvas.width() > 0) {
    const int h = int(std::round(double(outWidth) * canvas.height() / canvas.width()));
    return canvas.scaled(outWidth, std::max(1, h), Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
  }
  return canvas;
}

inline StillLook stillLookPreset(const QString &id) {
  StillLook l;
  l.preset = id;
  if (id == QLatin1String("vivid")) {
    l.saturation = 1.25;
    l.contrast = 1.1;
  } else if (id == QLatin1String("warm")) {
    l.temperature = 0.45;
    l.saturation = 1.05;
  } else if (id == QLatin1String("cool")) {
    l.temperature = -0.4;
    l.tint = -0.1;
  }
  return l;
}

} // namespace vs
