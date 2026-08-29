#pragma once

#include <QString>
#include <QtGlobal>

namespace vs {

/// Timeline ruler and the single transport clock: minutes:seconds, no hours.
inline QString formatTime(double sec) {
  sec = qMax(0.0, sec);
  const int total = int(sec);
  return QStringLiteral("%1:%2").arg(total / 60).arg(total % 60, 2, 10, QChar('0'));
}

} // namespace vs
