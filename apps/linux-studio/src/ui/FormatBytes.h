#pragma once

#include <QString>
#include <QtGlobal>

namespace vs {

/// Human-readable size for catalog rows and dialogs (binary 1024 steps).
/// When the value would show four-digit thousands, bump to the next unit.
inline QString formatBytes(qint64 bytes) {
  if (bytes < 0)
    bytes = 0;
  static const char *const kUnits[] = {"B", "KB", "MB", "GB", "TB", "PB"};
  if (bytes < 1024)
    return QStringLiteral("%1 B").arg(bytes);
  double value = static_cast<double>(bytes);
  int unit = 0;
  while (value >= 1024.0 && unit < 5) {
    value /= 1024.0;
    ++unit;
  }
  if (unit == 1)
    return QStringLiteral("%1 KB").arg(static_cast<qint64>(value));
  return QStringLiteral("%1 %2").arg(value, 0, 'f', 1).arg(QLatin1String(kUnits[unit]));
}

} // namespace vs
