#pragma once

#include "ui/TimelineMath.h"

#include <QString>
#include <QStringList>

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

} // namespace vs
