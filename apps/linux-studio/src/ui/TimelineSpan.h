#pragma once

#include <QVector>
#include <QtGlobal>

constexpr double kTimelineMinSeconds = 10.0;

/// Visible timeline length: minSeconds when empty; otherwise the last clip, marker, or work area.
/// No trailing pad — empty track after the last media looks like missing content.
inline double computeTimelineSpan(const QVector<double> &elementEnds,
                                  double minSeconds = kTimelineMinSeconds) {
  double maxEnd = 0;
  for (double t : elementEnds) {
    if (t > maxEnd)
      maxEnd = t;
  }
  if (maxEnd <= 0)
    return minSeconds;
  return maxEnd;
}
