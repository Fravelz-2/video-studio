#include "ui/IconHelper.h"

#include <QFile>
#include <QHash>
#include <QPainter>
#include <QSvgRenderer>

namespace IconHelper {

static QByteArray svgWithColor(const QString &resourcePath, const QColor &color) {
  QFile f(resourcePath);
  if (!f.open(QIODevice::ReadOnly))
    return {};
  QByteArray data = f.readAll();
  const QByteArray hex = color.name(QColor::HexRgb).toUtf8();
  data.replace("currentColor", hex);
  return data;
}

QPixmap tintedPixmap(const QString &resourcePath, const QColor &color, int size) {
  static QHash<QString, QPixmap> cache;
  const QString key = QStringLiteral("%1|%2|%3")
                          .arg(resourcePath, color.name(QColor::HexRgb))
                          .arg(size);
  if (const auto it = cache.constFind(key); it != cache.cend())
    return *it;
  const QByteArray svg = svgWithColor(resourcePath, color);
  QSvgRenderer renderer(svg);
  QPixmap pm(size, size);
  pm.fill(Qt::transparent);
  if (renderer.isValid()) {
    QPainter p(&pm);
    renderer.render(&p, QRectF(0, 0, size, size));
  }
  cache.insert(key, pm);
  return pm;
}

QIcon tinted(const QString &resourcePath, const QColor &color, int size) {
  return QIcon(tintedPixmap(resourcePath, color, size));
}

} // namespace IconHelper
