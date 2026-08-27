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

/// Studio edit proxies live under data_root/proxies and include AAC audio.
inline bool isStudioProxyPath(const QString &path) {
  return path.contains(QLatin1String("/proxies/"));
}

/// Prefer the preview/proxy path (same as mpv scrub) when the file is on disk.
inline QString clipDecodePath(const QString &path, const QString &masterPath) {
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  return path;
}

/// Waveform: studio proxies have audio; capture/other preview files often do not.
inline QString clipWaveformPath(const QString &path, const QString &masterPath) {
  if (isStudioProxyPath(path) && QFileInfo::exists(path))
    return path;
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  return path;
}

/// Masters ≥ 500 MiB must not occupy the media worker for up to 120 s.
inline constexpr qint64 kLargeWaveBytes = 500LL * 1024 * 1024;
inline constexpr qint64 kLargeWaveTimeoutMs = 8000;

inline qint64 waveformTimeoutMs(qint64 fileBytes, qint64 probedMs) {
  const qint64 fallback = probedMs > 0 ? probedMs : 15000;
  if (fileBytes >= kLargeWaveBytes)
    return qMin(fallback, kLargeWaveTimeoutMs);
  return fallback;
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
