#include "ui/ExportQueue.h"
#include "engine/EngineBridge.h"
#include "ui/ExportWorker.h"

#include <QSettings>
#include <QThread>
#include <QTimer>
#include <QtGlobal>

namespace {
constexpr auto kRecentKey = "export/recentPaths";
constexpr int kRecentMax = 20;
} // namespace

ExportQueue::ExportQueue(QObject *parent) : QObject(parent) {
  m_progressTimer = new QTimer(this);
  m_progressTimer->setInterval(200);
  connect(m_progressTimer, &QTimer::timeout, this, &ExportQueue::pollProgress);
  loadRecent();
}

ExportQueue::~ExportQueue() {
  if (m_thread) {
    EngineBridge::cancelExport();
    m_thread->quit();
    m_thread->wait(4000);
  }
}

QString ExportQueue::statusLine() const {
  const int running = m_model.runningCount();
  const int queued = m_model.queuedCount();
  const int n = running + queued;
  if (n <= 0)
    return {};
  int pct = 0;
  QString title;
  if (const vs::ExportJob *j = m_model.runningJob()) {
    pct = j->progress;
    title = j->title;
  }
  const int index = m_model.doneCount() + running;
  const int total = m_model.jobs.size();
  if (title.isEmpty())
    return QStringLiteral("Exportando %1/%2").arg(index).arg(total);
  return QStringLiteral("Exportando %1/%2 · %3% · %4").arg(index).arg(total).arg(pct).arg(title);
}

void ExportQueue::enqueue(vs::ExportJob job) {
  m_model.enqueue(std::move(job));
  emit updated();
  pump();
}

void ExportQueue::cancelJob(const QString &id) {
  if (const vs::ExportJob *running = m_model.runningJob(); running && running->id == id) {
    cancelRunning();
    return;
  }
  m_model.cancelJob(id);
  emit updated();
}

void ExportQueue::cancelQueued() {
  m_model.cancelQueued();
  emit updated();
}

void ExportQueue::cancelRunning() {
  if (!m_model.runningJob())
    return;
  if (!EngineBridge::cancelExport())
    emit notice(QStringLiteral("No se pudo cancelar: %1").arg(EngineBridge::lastError()));
}

void ExportQueue::pump() {
  if (m_thread)
    return;
  if (!m_model.startNext())
    return;
  const vs::ExportJob *job = m_model.runningJob();
  if (!job)
    return;
  m_thread = new QThread(this);
  m_worker = new ExportWorker(*job);
  m_worker->moveToThread(m_thread);
  connect(m_thread, &QThread::started, m_worker, &ExportWorker::run);
  connect(m_worker, &ExportWorker::finished, this, &ExportQueue::onWorkerFinished);
  connect(m_worker, &ExportWorker::failed, this, &ExportQueue::onWorkerFailed);
  connect(m_thread, &QThread::finished, this, &ExportQueue::finishThread);
  m_progressTimer->start();
  emit updated();
  emit notice(QStringLiteral("Exportando: %1").arg(job->title));
  m_thread->start();
}

void ExportQueue::onWorkerFinished(const QString &path) {
  m_progressTimer->stop();
  m_model.finishRunning(true, path);
  pushRecent(path);
  emit notice(QStringLiteral("Listo: %1").arg(path));
  emit updated();
  if (m_thread)
    m_thread->quit();
}

void ExportQueue::onWorkerFailed(const QString &err) {
  m_progressTimer->stop();
  const bool cancelled = err.contains(QStringLiteral("cancel"), Qt::CaseInsensitive);
  if (cancelled)
    m_model.markRunningCancelled();
  else
    m_model.finishRunning(false, err);
  emit notice(cancelled ? QStringLiteral("Exportación cancelada")
                        : (err.isEmpty() ? QStringLiteral("Exportación falló") : err));
  emit updated();
  if (m_thread)
    m_thread->quit();
}

void ExportQueue::pollProgress() {
  if (!m_model.runningJob())
    return;
  const int pct = qBound(0, int(EngineBridge::exportProgress() * 100.0 + 0.5), 100);
  m_model.setRunningProgress(pct);
  emit updated();
}

void ExportQueue::pushRecent(const QString &path) {
  if (path.isEmpty())
    return;
  m_recent.removeAll(path);
  m_recent.prepend(path);
  while (m_recent.size() > kRecentMax)
    m_recent.removeLast();
  saveRecent();
}

void ExportQueue::loadRecent() {
  m_recent = QSettings().value(QString::fromLatin1(kRecentKey)).toStringList();
}

void ExportQueue::saveRecent() const {
  QSettings().setValue(QString::fromLatin1(kRecentKey), m_recent);
}

void ExportQueue::finishThread() {
  if (m_worker) {
    m_worker->deleteLater();
    m_worker = nullptr;
  }
  if (m_thread) {
    m_thread->deleteLater();
    m_thread = nullptr;
  }
  pump();
}
