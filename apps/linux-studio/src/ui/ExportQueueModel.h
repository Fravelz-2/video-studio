#pragma once

#include <QString>
#include <QtGlobal>
#include <QVector>

/// In-memory serial export queue. One running job at a time; no widgets.
namespace vs {

enum class ExportKind { Sequence, Clip, AudioOnly, Thumbnail };

enum class ExportJobStatus { Queued, Running, Done, Failed, Cancelled };

struct ExportJob {
  QString id;
  ExportKind kind = ExportKind::Sequence;
  QString title;
  QString timelineJson;
  QString fileStem;
  QString captionsSrt;
  QString quality = QStringLiteral("fast");
  QString aspect = QStringLiteral("16:9");
  int height = 1080;
  bool burnCaptions = false;
  bool audioOnly = false;
  bool writeSidecarSrt = false;
  double stillAtSec = -1.0;
  ExportJobStatus status = ExportJobStatus::Queued;
  int progress = 0;
  QString error;
  QString outputPath;
};

inline int exportQueueRunningIndex(const QVector<ExportJob> &jobs) {
  for (int i = 0; i < jobs.size(); ++i) {
    if (jobs[i].status == ExportJobStatus::Running)
      return i;
  }
  return -1;
}

inline int exportQueueNextQueuedIndex(const QVector<ExportJob> &jobs) {
  for (int i = 0; i < jobs.size(); ++i) {
    if (jobs[i].status == ExportJobStatus::Queued)
      return i;
  }
  return -1;
}

struct ExportQueueModel {
  QVector<ExportJob> jobs;
  int seq = 0;

  QString enqueue(ExportJob job) {
    if (job.id.isEmpty())
      job.id = QStringLiteral("e%1").arg(++seq);
    job.status = ExportJobStatus::Queued;
    job.progress = 0;
    job.error.clear();
    job.outputPath.clear();
    jobs.push_back(std::move(job));
    return jobs.back().id;
  }

  bool startNext() {
    if (exportQueueRunningIndex(jobs) >= 0)
      return false;
    const int i = exportQueueNextQueuedIndex(jobs);
    if (i < 0)
      return false;
    jobs[i].status = ExportJobStatus::Running;
    jobs[i].progress = 0;
    return true;
  }

  ExportJob *runningJob() {
    const int i = exportQueueRunningIndex(jobs);
    return i >= 0 ? &jobs[i] : nullptr;
  }

  const ExportJob *runningJob() const {
    const int i = exportQueueRunningIndex(jobs);
    return i >= 0 ? &jobs[i] : nullptr;
  }

  void setRunningProgress(int pct) {
    if (ExportJob *j = runningJob())
      j->progress = qBound(0, pct, 100);
  }

  void finishRunning(bool ok, const QString &pathOrError) {
    ExportJob *j = runningJob();
    if (!j)
      return;
    if (ok) {
      j->status = ExportJobStatus::Done;
      j->progress = 100;
      j->outputPath = pathOrError;
      j->error.clear();
    } else {
      j->status = ExportJobStatus::Failed;
      j->error = pathOrError;
    }
  }

  void markRunningCancelled() {
    if (ExportJob *j = runningJob()) {
      j->status = ExportJobStatus::Cancelled;
      j->error.clear();
    }
  }

  /// Pending only. Running is left for the caller to kill FFmpeg.
  bool cancelJob(const QString &id) {
    for (ExportJob &j : jobs) {
      if (j.id != id)
        continue;
      if (j.status != ExportJobStatus::Queued)
        return false;
      j.status = ExportJobStatus::Cancelled;
      return true;
    }
    return false;
  }

  void cancelQueued() {
    for (ExportJob &j : jobs) {
      if (j.status == ExportJobStatus::Queued)
        j.status = ExportJobStatus::Cancelled;
    }
  }

  int queuedCount() const {
    int n = 0;
    for (const ExportJob &j : jobs)
      if (j.status == ExportJobStatus::Queued)
        ++n;
    return n;
  }

  int runningCount() const { return exportQueueRunningIndex(jobs) >= 0 ? 1 : 0; }

  int doneCount() const {
    int n = 0;
    for (const ExportJob &j : jobs)
      if (j.status == ExportJobStatus::Done)
        ++n;
    return n;
  }

  int activeCount() const { return queuedCount() + runningCount(); }
};

} // namespace vs
