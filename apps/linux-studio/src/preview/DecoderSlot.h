#pragma once

#include <QImage>
#include <QObject>
#include <QString>

class TimelineMediaCache;

/// Picks a preview frame from the filmstrip cache (RAM). Requests tiles async.
class DecoderSlot : public QObject {
  Q_OBJECT
public:
  explicit DecoderSlot(QObject *parent = nullptr);
  void setCache(TimelineMediaCache *cache) { m_cache = cache; }
  QImage frame(const QString &path, double sourceIn, double duration, double sourceTime);
  void request(const QString &path, double sourceIn, double duration);

private:
  TimelineMediaCache *m_cache = nullptr;
};
