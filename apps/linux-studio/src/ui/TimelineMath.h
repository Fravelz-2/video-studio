#pragma once

#include <cmath>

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

/// `true` si `sourcePos` cae en el recorte. Pos 0 tras loadfile no debe mover
/// el cabezal de un clip con sourceIn>0 (saltaba a la zona inicial).
inline bool sourceTimeInClip(double sourcePos, double sourceIn, double duration, double speed) {
  const double in = sourceIn < 0.0 ? 0.0 : sourceIn;
  const double end = clipSourceEnd(in, duration, speed);
  constexpr double preSlack = 0.25;
  constexpr double postSlack = 0.08;
  return sourcePos + preSlack >= in && sourcePos <= end + postSlack;
}

/// FPS de composición mientras el proyecto no expone otro (proxies/export van a 30).
inline double defaultSequenceFps() { return 30.0; }

inline double safeFps(double fps) { return fps > 0.01 ? fps : defaultSequenceFps(); }

inline double frameDurationSeconds(double fps) { return 1.0 / safeFps(fps); }

/// Un paso de cabezal sobre la rejilla de fotogramas. `maxT < 0` = sin tope.
inline double stepPlayheadByFrames(double t, int frames, double fps, double minT, double maxT) {
  const double f = safeFps(fps);
  double pos = t;
  if (pos < minT)
    pos = minT;
  if (maxT >= 0.0 && pos > maxT)
    pos = maxT;
  const double scaled = pos * f;
  const double eps = 1e-6;
  long long idx = frames >= 0 ? static_cast<long long>(std::floor(scaled + eps))
                              : static_cast<long long>(std::ceil(scaled - eps));
  idx += frames;
  double next = static_cast<double>(idx) / f;
  if (next < minT)
    next = minT;
  if (maxT >= 0.0 && next > maxT)
    next = maxT;
  return next;
}

} // namespace vs
