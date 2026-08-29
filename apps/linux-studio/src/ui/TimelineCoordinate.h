#pragma once

namespace vs {

/// Conversión entre segundos y píxeles del timeline, y entre filas de pista y Y.
/// `labelW` es el ancho de la columna de nombres de pista, que no forma parte
/// de la zona temporal, y `scroll` el desplazamiento horizontal en píxeles.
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

/// Y de una fila de pista. `vScroll` es el desplazamiento vertical en píxeles
/// (la regla no se mueve).
inline int trackRowY(int rulerH, int trackRowH, int vScroll, int row) {
  return rulerH + row * trackRowH - vScroll;
}

/// Fila bajo `y`, o -1 si cae en la regla o fuera del bloque de pistas.
inline int trackRowAtY(int rulerH, int trackRowH, int vScroll, int trackCount, int y) {
  if (trackRowH <= 0 || y < rulerH)
    return -1;
  const int row = (y - rulerH + vScroll) / trackRowH;
  if (row < 0 || row >= trackCount)
    return -1;
  return row;
}

inline int tracksContentHeight(int trackCount, int trackRowH) {
  const int n = trackCount > 0 ? trackCount : 0;
  const int rowH = trackRowH > 0 ? trackRowH : 0;
  return n * rowH;
}

inline int maxVerticalScroll(int contentH, int viewportH) {
  const int content = contentH > 0 ? contentH : 0;
  const int view = viewportH > 0 ? viewportH : 0;
  return content > view ? content - view : 0;
}

/// Scroll vertical para que `[firstRow, lastRow]` queden en el viewport.
/// Si no caben, ancla a `firstRow` (el clip que se acaba de soltar).
inline int scrollToShowRows(int firstRow, int lastRow, int trackRowH, int viewH,
                            int currentScroll) {
  if (trackRowH <= 0)
    return currentScroll > 0 ? currentScroll : 0;
  const int lo = firstRow < lastRow ? firstRow : lastRow;
  const int hi = firstRow < lastRow ? lastRow : firstRow;
  const int lo0 = lo < 0 ? 0 : lo;
  const int top = lo0 * trackRowH;
  const int bottom = (hi + 1) * trackRowH;
  const int view = viewH > 0 ? viewH : 0;
  const int cur = currentScroll > 0 ? currentScroll : 0;
  if (view <= 0)
    return top;
  if (bottom - top <= view) {
    if (top >= cur && bottom <= cur + view)
      return cur;
    if (top < cur)
      return top;
    const int aligned = bottom - view;
    return aligned > 0 ? aligned : 0;
  }
  return top;
}

} // namespace vs
