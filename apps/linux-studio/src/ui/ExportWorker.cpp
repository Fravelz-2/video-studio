#include "ui/ExportWorker.h"
#include "engine/EngineBridge.h"
#include "ui/EngineJson.h"

#include <QJsonDocument>
#include <QJsonObject>

ExportWorker::ExportWorker(vs::ExportJob job, QObject *parent)
    : QObject(parent), m_job(std::move(job)) {}

void ExportWorker::run() {
  if (m_job.kind == vs::ExportKind::Thumbnail) {
    const QString path = EngineBridge::exportStill(m_job.timelineJson, m_job.stillAtSec);
    if (path.isEmpty()) {
      const QString err = EngineBridge::lastError();
      emit failed(err.isEmpty() ? QStringLiteral("No hay fotograma en el cabezal.") : err);
      return;
    }
    emit finished(path);
    return;
  }

  QJsonObject root = QJsonDocument::fromJson(m_job.timelineJson.toUtf8()).object();
  root = vs::engine::mergeExportFields(root, m_job.height, m_job.aspect, m_job.burnCaptions,
                                       m_job.quality, m_job.audioOnly, m_job.writeSidecarSrt,
                                       m_job.fileStem);
  const QString json = QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
  const QString captions =
      m_job.burnCaptions || m_job.writeSidecarSrt ? m_job.captionsSrt : QString();
  const QString path = EngineBridge::exportTimeline(json, m_job.height, captions);
  if (path.isEmpty()) {
    const QString err = EngineBridge::lastError();
    emit failed(err.isEmpty() ? QStringLiteral("La exportación falló.") : err);
    return;
  }
  emit finished(path);
}
