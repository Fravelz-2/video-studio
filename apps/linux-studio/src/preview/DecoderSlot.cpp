#include "preview/DecoderSlot.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineMediaKeys.h"

#include <QPixmap>
#include <QtGlobal>

DecoderSlot::DecoderSlot(QObject *parent) : QObject(parent) {}

void DecoderSlot::request(const QString &path, double sourceIn, double duration) {
  if (!m_cache || path.isEmpty())
    return;
  m_cache->requestFilmstrip(path, sourceIn, duration);
}

QImage DecoderSlot::frame(const QString &path, double sourceIn, double duration,
                          double sourceTime) {
  if (!m_cache || path.isEmpty())
    return {};
  const QVector<QPixmap> tiles = m_cache->filmstrip(path, sourceIn, qMax(0.05, duration));
  if (tiles.isEmpty()) {
    request(path, sourceIn, duration);
    return {};
  }
  const double local = qBound(0.0, sourceTime - sourceIn, qMax(0.05, duration));
  const int n = tiles.size();
  int idx = int((local / qMax(0.05, duration)) * n);
  idx = qBound(0, idx, n - 1);
  const qint64 inMs = vs::timeline::timeMs(sourceIn);
  const qint64 durMs = vs::timeline::timeMs(duration);
  if (m_cachedPath == path && m_cachedInMs == inMs && m_cachedDurMs == durMs &&
      m_cachedIdx == idx && !m_cached.isNull())
    return m_cached;
  m_cached = tiles[idx].toImage();
  m_cachedPath = path;
  m_cachedInMs = inMs;
  m_cachedDurMs = durMs;
  m_cachedIdx = idx;
  return m_cached;
}
