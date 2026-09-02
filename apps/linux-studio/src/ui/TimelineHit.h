#pragma once

#include "ui/TimelineCoordinate.h"
#include "ui/TimelineLane.h"

#include <QtGlobal>

namespace vs {

/// Prioridad: asa de trim > cabezal > cuerpo. El cabezal se puede agarrar
/// encima de un clip; el recorte en un extremo gana si coinciden.
enum class TimelineHitKind { None, Playhead, TrimLeft, TrimRight, Body };

struct TimelineHit {
  TimelineHitKind kind = TimelineHitKind::None;
  /// Índice en el vector `clips` pasado a `hitTestTimeline`, o -1.
  int clipIndex = -1;
};

/// Asas de recorte que dejan al menos 1 px de cuerpo. En recortes de pocos
/// píxeles, 6 px de asa a cada lado tragaban el clip y el arrastre iba a t=0.
inline int effectiveTrimHandlePx(int clipWidthPx, int trimPx) {
  if (clipWidthPx <= 0 || trimPx <= 0)
    return 0;
  const int maxEdge = (clipWidthPx - 1) / 2;
  if (maxEdge <= 0)
    return 0;
  return trimPx < maxEdge ? trimPx : maxEdge;
}

inline TimelineHit hitTestTimeline(int x, int trackId, int playheadX,
                                   const QVector<TimelineInterval> &clips, const TimelineView &view,
                                   int trimPx, int playheadPx) {
  TimelineHit hit;
  const int head = playheadPx > 0 ? playheadPx : 0;

  if (trackId >= 0) {
    for (int i = 0; i < clips.size(); ++i) {
      if (clips[i].track != trackId)
        continue;
      const int x0 = timeToX(view, clips[i].start);
      const int x1 = timeToX(view, clips[i].start + clips[i].duration);
      if (x < x0 || x > x1)
        continue;
      const int trim = effectiveTrimHandlePx(x1 - x0, trimPx);
      if (trim > 0 && x - x0 <= trim) {
        hit.kind = TimelineHitKind::TrimLeft;
        hit.clipIndex = i;
        return hit;
      }
      if (trim > 0 && x1 - x <= trim) {
        hit.kind = TimelineHitKind::TrimRight;
        hit.clipIndex = i;
        return hit;
      }
    }
  }

  if (qAbs(x - playheadX) <= head) {
    hit.kind = TimelineHitKind::Playhead;
    return hit;
  }

  if (trackId >= 0) {
    for (int i = 0; i < clips.size(); ++i) {
      if (clips[i].track != trackId)
        continue;
      const int x0 = timeToX(view, clips[i].start);
      const int x1 = timeToX(view, clips[i].start + clips[i].duration);
      if (x < x0 || x > x1)
        continue;
      hit.kind = TimelineHitKind::Body;
      hit.clipIndex = i;
      return hit;
    }
  }
  return hit;
}

} // namespace vs
