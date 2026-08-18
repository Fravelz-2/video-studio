#pragma once

#include <QVector>
#include <QtGlobal>

constexpr double kTimelineMinSeconds = 10.0;
constexpr double kTimelinePadSeconds = 2.0;

/// Visible timeline length: at least 10s when empty; otherwise last element + pad.
inline double computeTimelineSpan(const QVector<double> &elementEnds,
                                  double minSeconds = kTimelineMinSeconds,
                                  double padSeconds = kTimelinePadSeconds) {
  double maxEnd = 0;
  for (double t : elementEnds) {
    if (t > maxEnd)
      maxEnd = t;
  }
  if (maxEnd <= 0)
    return minSeconds;
  return qMax(minSeconds, maxEnd + padSeconds);
}
