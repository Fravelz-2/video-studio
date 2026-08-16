#pragma once

#include <QString>

class EngineBridge {
public:
  static bool init();
  static QString version();
  static QString lastError();
  static QString dataRoot();
  static QString hwEncoder();
  static QString createProject(const QString &name);
  static QString currentProject();
  /// Returns JSON {id,mode,proxy_queued} or empty on error.
  static QString importFile(const QString &path, bool preferCopy = false);
  static QString listAssetsJson();
  static QString scrubPath(const QString &assetId);
  static int proxyPendingCount();
  static qint64 freeSpaceBytes();
  static QString enqueueJob(const QString &assetId, const QString &preset,
                            const QString &language);
  static bool cancelJob(const QString &jobId);
  static QString listJobsJson();
  static QString jobStatusJson(const QString &jobId);
};
