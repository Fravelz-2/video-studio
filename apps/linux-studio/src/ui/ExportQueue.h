#pragma once

#include "ui/ExportQueueModel.h"

#include <QObject>
#include <QString>
#include <QStringList>

class QThread;
class QTimer;
class ExportWorker;

/// Serial export runner: one FFmpeg at a time, snapshots JSON at enqueue.
class ExportQueue : public QObject {
  Q_OBJECT
public:
  explicit ExportQueue(QObject *parent = nullptr);
  ~ExportQueue() override;

  vs::ExportQueueModel &model() { return m_model; }
  const vs::ExportQueueModel &model() const { return m_model; }

  bool isBusy() const { return m_model.runningCount() > 0; }
  QString statusLine() const;
  QStringList recentPaths() const { return m_recent; }

  void enqueue(vs::ExportJob job);
  void cancelJob(const QString &id);
  void cancelQueued();
  void cancelRunning();

signals:
  void updated();
  void notice(const QString &text);
  void playRequested(const QString &path);

private:
  void pump();
  void onWorkerFinished(const QString &path);
  void onWorkerFailed(const QString &err);
  void pollProgress();
  void pushRecent(const QString &path);
  void loadRecent();
  void saveRecent() const;
  void finishThread();

  vs::ExportQueueModel m_model;
  QStringList m_recent;
  QTimer *m_progressTimer = nullptr;
  QThread *m_thread = nullptr;
  ExportWorker *m_worker = nullptr;
};
