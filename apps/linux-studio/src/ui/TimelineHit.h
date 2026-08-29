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

inline TimelineHit hitTestTimeline(int x, int trackId, int playheadX,
                                   const QVector<TimelineInterval> &clips, const TimelineView &view,
                                   int trimPx, int playheadPx) {
  TimelineHit hit;
  const int trim = trimPx > 0 ? trimPx : 0;
  const int head = playheadPx > 0 ? playheadPx : 0;

  if (trackId >= 0) {
    for (int i = 0; i < clips.size(); ++i) {
      if (clips[i].track != trackId)
        continue;
      const int x0 = timeToX(view, clips[i].start);
      const int x1 = timeToX(view, clips[i].start + clips[i].duration);
      if (x < x0 || x > x1)
        continue;
      if (x - x0 <= trim) {
        hit.kind = TimelineHitKind::TrimLeft;
        hit.clipIndex = i;
        return hit;
      }
      if (x1 - x <= trim) {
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
