#pragma once

#include <QtGlobal>

constexpr int kTimelineRangeHandleHit = 10;
constexpr double kTimelineRangeMinDur = 0.05;

enum class TimelineRangeHit { None, LeftHandle, RightHandle, Body };

struct TimelineWorkArea {
  double in = 0;
  double out = -1;
};

inline TimelineRangeHit timelineRangeHitAtX(int x, int xIn, int xOut, int handlePx, int labelW) {
  if (xOut - xIn < 4)
    return TimelineRangeHit::None;
  if (qAbs(x - xIn) <= handlePx && x >= labelW - handlePx)
    return TimelineRangeHit::LeftHandle;
  if (qAbs(x - xOut) <= handlePx)
    return TimelineRangeHit::RightHandle;
  if (x > xIn + handlePx && x < xOut - handlePx && x >= labelW)
    return TimelineRangeHit::Body;
  return TimelineRangeHit::None;
}

inline TimelineWorkArea makeWorkArea(double in, double out, double span,
                                     double minDur = kTimelineRangeMinDur) {
  if (minDur < 0.01)
    minDur = 0.01;
  if (span < minDur)
    span = minDur;
  in = qBound(0.0, in, qMax(0.0, span - minDur));
  out = qBound(in + minDur, out, span);
  if (out - in < minDur)
    in = qMax(0.0, out - minDur);
  return {in, out};
}

inline TimelineWorkArea moveWorkArea(const TimelineWorkArea &wa, double pointerTime,
                                     double grabOffset, double span) {
  const double dur = qMax(kTimelineRangeMinDur, wa.out - wa.in);
  double newIn = pointerTime - grabOffset;
  if (newIn < 0)
    newIn = 0;
  if (span < dur)
    return {0.0, span};
  if (newIn + dur > span)
    newIn = span - dur;
  return {newIn, newIn + dur};
}

inline TimelineWorkArea resizeWorkAreaIn(const TimelineWorkArea &wa, double pointerTime,
                                         double span) {
  return makeWorkArea(qMin(pointerTime, wa.out - kTimelineRangeMinDur), wa.out, span);
}

inline TimelineWorkArea resizeWorkAreaOut(const TimelineWorkArea &wa, double pointerTime,
                                          double span) {
  return makeWorkArea(wa.in, qMax(pointerTime, wa.in + kTimelineRangeMinDur), span);
}
