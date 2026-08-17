#include "ui/ExportWorker.h"
#include "engine/EngineBridge.h"

ExportWorker::ExportWorker(QString timelineJson, int height, QString captionsSrt,
                           QObject *parent)
    : QObject(parent), m_timelineJson(std::move(timelineJson)), m_height(height),
      m_captionsSrt(std::move(captionsSrt)) {}

void ExportWorker::run() {
  const QString path =
      EngineBridge::exportTimeline(m_timelineJson, m_height, m_captionsSrt);
  if (path.isEmpty()) {
    const QString err = EngineBridge::lastError();
    emit failed(err.isEmpty() ? QStringLiteral("Export Studio falló.") : err);
    return;
  }
  emit finished(path);
}
