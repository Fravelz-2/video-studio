#pragma once

namespace vs {

/// Conversión entre segundos y píxeles del timeline. `labelW` es el ancho de la
/// columna de nombres de pista, que no forma parte de la zona temporal, y
/// `scroll` el desplazamiento horizontal en píxeles.
///
/// Vive fuera del widget porque `TimelinePaint.cpp` la usa en cada repintado y
/// un error de un píxel aquí desalinea la regla, los clips y el playhead a la
/// vez, sin que ningún test lo detecte.
struct TimelineView {
  double pps = 100.0; ///< píxeles por segundo; nunca <= 0
  double scroll = 0.0;
  int labelW = 0;
};

inline double xToTime(const TimelineView &v, int x) {
  const double pps = v.pps > 0.0 ? v.pps : 1.0;
  return (x - v.labelW + v.scroll) / pps;
}

inline int timeToX(const TimelineView &v, double t) { return v.labelW + int(t * v.pps - v.scroll); }

} // namespace vs
