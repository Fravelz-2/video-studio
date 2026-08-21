#pragma once

#include "ui/TimelineMath.h"
#include "ui/TimelineTypes.h"

#include <QString>
#include <QStringList>
#include <QtGlobal>

namespace vs {

/// Matches studio-engine `composite::XFADE_SECS`.
inline constexpr double kXfadeSecs = 0.5;

/// First matching transition id on the outgoing clip, or empty for hard cut.
inline QString outgoingTransitionId(const QStringList &effects) {
  for (const QString &e : effects) {
    if (e == QLatin1String("fade") || e == QLatin1String("slide") ||
        e == QLatin1String("fadeblack") || e == QLatin1String("wipe"))
      return e;
  }
  return {};
}

/// Opacity of the outgoing clip during the last `fadeSecs` of its timeline span.
/// 1 outside the window; linear to 0 at the end.
inline double transitionOutAlpha(double timeToEnd, double fadeSecs = kXfadeSecs) {
  const double d = fadeSecs > 1e-6 ? fadeSecs : kXfadeSecs;
  if (timeToEnd >= d)
    return 1.0;
  if (timeToEnd <= 0.0)
    return 0.0;
  return timeToEnd / d;
}

/// Title opacity matching export `canvas_text_vf_ex` over concat/span duration.
inline double titleAnimAlpha(double t, double totalDur, bool animIn, bool animOut,
                             double fadeSecs = kXfadeSecs) {
  if (!animIn && !animOut)
    return 1.0;
  const double fade = fadeSecs > 1e-6 ? fadeSecs : kXfadeSecs;
  t = clamp(t, 0.0, totalDur > 0.0 ? totalDur : t);
  if (animIn && animOut && totalDur > fade * 2.0) {
    if (t < fade)
      return t / fade;
    if (t > totalDur - fade)
      return (totalDur - t) / fade;
    return 1.0;
  }
  if (animIn) {
    if (t < fade)
      return t / fade;
    return 1.0;
  }
  if (animOut && totalDur > fade) {
    if (t > totalDur - fade)
      return (totalDur - t) / fade;
    return 1.0;
  }
  return 1.0;
}

/// Source-time start of an outgoing fade covering the last `fadeSecs` of timeline duration.
inline double transitionFadeSourceStart(double sourceIn, double timelineDuration, double speed,
                                        double fadeSecs = kXfadeSecs) {
  const double srcEnd = clipSourceEnd(sourceIn, timelineDuration, speed);
  const double srcFade = sourceSpanForTimeline(fadeSecs, speed);
  return srcEnd - srcFade;
}

/// libmpv `geq` mask matching studio-engine `clip_mask_vf` (soft edge toward black).
inline QString clipMaskVf(const ClipMask &mask) {
  if (!mask.enabled)
    return {};
  const QString kind = mask.kind;
  if (kind != QLatin1String("rect") && kind != QLatin1String("ellipse"))
    return {};
  const double x = mask.rect.x();
  const double y = mask.rect.y();
  const double w = qMax(0.01, mask.rect.width());
  const double h = qMax(0.01, mask.rect.height());
  const double feather = qBound(0.0, mask.feather, 0.25);
  const double soft = qMax(0.001, feather);
  const double cx = x + w * 0.5;
  const double cy = y + h * 0.5;
  const double rx = qMax(0.005, w * 0.5);
  const double ry = qMax(0.005, h * 0.5);
  const double x2 = x + w;
  const double y2 = y + h;
  QString alpha;
  if (mask.invert) {
    if (kind == QLatin1String("rect")) {
      alpha = QStringLiteral(
                  "clip(1-min(min((X-W*%1)/(W*%2)\\,(W*%3-X)/(W*%2))\\,min((Y-H*%4)/(H*%2)\\,(H*%5-Y)/"
                  "(H*%2)))\\,0\\,1)")
                  .arg(x, 0, 'f', 4)
                  .arg(soft, 0, 'f', 4)
                  .arg(x2, 0, 'f', 4)
                  .arg(y, 0, 'f', 4)
                  .arg(y2, 0, 'f', 4);
    } else {
      alpha = QStringLiteral(
                  "clip((hypot((X-W*%1)/(W*%2)\\,(Y-H*%3)/(H*%4))-1)/%5\\,0\\,1)")
                  .arg(cx, 0, 'f', 4)
                  .arg(rx, 0, 'f', 4)
                  .arg(cy, 0, 'f', 4)
                  .arg(ry, 0, 'f', 4)
                  .arg(soft, 0, 'f', 4);
    }
  } else if (kind == QLatin1String("rect")) {
    alpha = QStringLiteral(
                "clip(min(min((X-W*%1)/(W*%2)\\,(W*%3-X)/(W*%2))\\,min((Y-H*%4)/(H*%2)\\,(H*%5-Y)/"
                "(H*%2)))\\,0\\,1)")
                .arg(x, 0, 'f', 4)
                .arg(soft, 0, 'f', 4)
                .arg(x2, 0, 'f', 4)
                .arg(y, 0, 'f', 4)
                .arg(y2, 0, 'f', 4);
  } else {
    alpha = QStringLiteral(
                "clip((1-hypot((X-W*%1)/(W*%2)\\,(Y-H*%3)/(H*%4)))/%5\\,0\\,1)")
                .arg(cx, 0, 'f', 4)
                .arg(rx, 0, 'f', 4)
                .arg(cy, 0, 'f', 4)
                .arg(ry, 0, 'f', 4)
                .arg(soft, 0, 'f', 4);
  }
  return QStringLiteral(
             "geq=lum='lum(X\\,Y)*(%1)':cb='128+(cb(X\\,Y)-128)*(%1)':cr='128+(cr(X\\,Y)-128)*(%1)'")
      .arg(alpha);
}

} // namespace vs
