#pragma once

#include "ui/ExportQueueModel.h"

#include <QObject>
#include <QString>

class ExportWorker : public QObject {
  Q_OBJECT
public:
  explicit ExportWorker(vs::ExportJob job, QObject *parent = nullptr);

public slots:
  void run();

signals:
  void finished(const QString &path);
  void failed(const QString &error);

private:
  vs::ExportJob m_job;
};
