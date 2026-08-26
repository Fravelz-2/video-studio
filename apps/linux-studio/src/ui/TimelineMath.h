#pragma once

namespace vs {

inline double clamp(double v, double lo, double hi) {
  if (v < lo)
    return lo;
  if (v > hi)
    return hi;
  return v;
}

inline double safeSpeed(double speed) { return speed > 0.01 ? speed : 1.0; }

inline double sourceSpanForTimeline(double timelineDuration, double speed) {
  return timelineDuration * safeSpeed(speed);
}

inline double timelineDurationForSource(double sourceSpan, double speed) {
  return sourceSpan / safeSpeed(speed);
}

/// Fin de clip en fuente: sourceIn + duration * speed (speed default 1).
inline double clipSourceEnd(double sourceIn, double duration, double speed) {
  return sourceIn + sourceSpanForTimeline(duration, speed);
}

/// Tiempo de timeline desde posición de fuente bajo speed.
inline double timelineFromSource(double clipStart, double sourceIn, double sourcePos,
                                 double speed) {
  return clipStart + (sourcePos - sourceIn) / safeSpeed(speed);
}

/// Inversa de `timelineFromSource`: posición en la fuente para un tiempo del
/// timeline. Es lo que necesita el preview para pedirle un frame a mpv.
inline double sourceFromTimeline(double clipStart, double sourceIn, double timelinePos,
                                 double speed) {
  return sourceIn + (timelinePos - clipStart) * safeSpeed(speed);
}

} // namespace vs
