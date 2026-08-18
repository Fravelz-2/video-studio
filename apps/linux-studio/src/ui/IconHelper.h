#pragma once

#include <QColor>
#include <QIcon>
#include <QPixmap>
#include <QString>

namespace IconHelper {

QIcon tinted(const QString &resourcePath, const QColor &color, int size = 20);
QPixmap tintedPixmap(const QString &resourcePath, const QColor &color, int size = 20);

} // namespace IconHelper
