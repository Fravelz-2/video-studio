#pragma once

#include <QRect>
#include <QSize>
#include <QString>

namespace vs::aspect {

inline double ratio(const QString &aspect) {
  if (aspect == QLatin1String("9:16"))
    return 9.0 / 16.0;
  if (aspect == QLatin1String("1:1"))
    return 1.0;
  return 16.0 / 9.0;
}

inline QRect frameRect(const QSize &container, const QString &aspect) {
  const int cw = container.width();
  const int ch = container.height();
  if (cw <= 0 || ch <= 0)
    return {};
  const double ar = ratio(aspect);
  const double containerAr = double(cw) / ch;
  int fw = 0;
  int fh = 0;
  if (containerAr > ar) {
    fh = ch;
    fw = int(ch * ar);
  } else {
    fw = cw;
    fh = int(cw / ar);
  }
  return QRect((cw - fw) / 2, (ch - fh) / 2, fw, fh);
}

inline QString label(const QString &aspect) {
  if (aspect == QLatin1String("9:16"))
    return QStringLiteral("9:16");
  if (aspect == QLatin1String("1:1"))
    return QStringLiteral("1:1");
  return QStringLiteral("16:9");
}

inline QString menuLabel(const QString &aspect) {
  if (aspect == QLatin1String("9:16"))
    return QStringLiteral("9:16 vertical");
  if (aspect == QLatin1String("1:1"))
    return QStringLiteral("1:1 cuadrado");
  return QStringLiteral("16:9 horizontal");
}

} // namespace vs::aspect
