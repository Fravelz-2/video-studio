#include "ui/ExportWorker.h"
#include "engine/EngineBridge.h"

#include <QJsonDocument>
#include <QJsonObject>

ExportWorker::ExportWorker(QString timelineJson, int height, QString aspect,
                           bool burnCaptions, QString captionsSrt, QObject *parent)
    : QObject(parent), m_timelineJson(std::move(timelineJson)), m_height(height),
      m_aspect(std::move(aspect)), m_burnCaptions(burnCaptions),
      m_captionsSrt(std::move(captionsSrt)) {}

void ExportWorker::run() {
  QJsonObject root =
      QJsonDocument::fromJson(m_timelineJson.toUtf8()).object();
  QJsonObject exp;
  exp.insert(QStringLiteral("height"), m_height);
  exp.insert(QStringLiteral("aspect"), m_aspect);
  exp.insert(QStringLiteral("burnCaptions"), m_burnCaptions);
  root.insert(QStringLiteral("export"), exp);
  const QString json =
      QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));

  const QString path = EngineBridge::exportTimeline(json, m_height, m_captionsSrt);
  if (path.isEmpty()) {
    const QString err = EngineBridge::lastError();
    emit failed(err.isEmpty() ? QStringLiteral("La exportación falló.") : err);
    return;
  }
  emit finished(path);
}
