#pragma once

#include <QObject>
#include <QString>

class ExportWorker : public QObject {
  Q_OBJECT
public:
  explicit ExportWorker(QString timelineJson, int height, QString aspect,
                        bool burnCaptions, QString captionsSrt,
                        QObject *parent = nullptr);

public slots:
  void run();

signals:
  void finished(const QString &path);
  void failed(const QString &error);

private:
  QString m_timelineJson;
  int m_height = 1080;
  QString m_aspect = QStringLiteral("16:9");
  bool m_burnCaptions = true;
  QString m_captionsSrt;
};
