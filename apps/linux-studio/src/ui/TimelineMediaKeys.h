#pragma once

#include <QFileInfo>
#include <QImage>
#include <QRect>
#include <QString>
#include <QVector>
#include <QtGlobal>

#include <cmath>

namespace vs::timeline {

constexpr int kFilmstripTileW = 80;
constexpr int kFilmstripTileH = 58;

/// Round to integer milliseconds so 1.0 and 1.0000001 share a cache key.
inline qint64 timeMs(double seconds) {
  if (!std::isfinite(seconds))
    return 0;
  return qRound(seconds * 1000.0);
}

/// One tile per 0.5 s of clip, independent of zoom. Viewport stretching is paint.
inline int filmstripTileCount(double duration) {
  if (!std::isfinite(duration) || duration <= 0.0)
    return 1;
  return qBound(1, static_cast<int>(duration / 0.5), 24);
}

inline QString filmBaseKey(const QString &path, double sourceIn, double duration) {
  return QStringLiteral("%1|%2|%3").arg(path).arg(timeMs(sourceIn)).arg(timeMs(duration));
}

/// Prefer the preview/proxy path (same as mpv scrub) when the file is on disk.
inline QString clipDecodePath(const QString &path, const QString &masterPath) {
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  return path;
}

/// Waveform needs an audio stream. Capture proxies are often video-only; the master is not.
inline QString clipWaveformPath(const QString &path, const QString &masterPath) {
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  return path;
}

inline QVector<QImage> sliceFilmstripSprite(const QString &spritePath, int tileCount) {
  const QImage sprite(spritePath);
  if (sprite.isNull() || sprite.height() <= 0)
    return {};
  const int columns = qMin(qMax(1, tileCount), sprite.width() / kFilmstripTileW);
  if (columns <= 0)
    return {};
  QVector<QImage> tiles;
  tiles.reserve(columns);
  for (int i = 0; i < columns; ++i)
    tiles.push_back(sprite.copy(QRect(i * kFilmstripTileW, 0, kFilmstripTileW, sprite.height())));
  return tiles;
}

} // namespace vs::timeline
