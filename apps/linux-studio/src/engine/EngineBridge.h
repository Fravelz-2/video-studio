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
  static QString currentProjectName();
  /// Returns JSON {id,mode,proxy_queued} or empty on error.
  static QString importFile(const QString &path, bool preferCopy = false);
  static QString listAssetsJson();
  static QString scrubPath(const QString &assetId);
  static QString generateAssetThumb(const QString &assetId);
  /// Frame grab at `atSec`; empty `outPath` → engine tmp. Returns output path or empty.
  static QString extractFrame(const QString &assetId, double atSec, const QString &outPath = {});
  static double assetDuration(const QString &assetId);
  static bool deleteAsset(const QString &assetId);
  static bool deleteAssetLocal(const QString &assetId, const QString &sourceHint = {});
  static int proxyPendingCount();
  static QString proxyPendingJson();
  static qint64 freeSpaceBytes();
  static QString enqueueJob(const QString &assetId, const QString &preset, const QString &language,
                            bool skipBed = false);
  static bool cancelJob(const QString &jobId);
  static QString listJobsJson();
  static QString jobStatusJson(const QString &jobId);
  static bool retryJob(const QString &jobId);
  static QString resumeJob(const QString &jobId, const QString &clipsJson);
  static bool saveProject(const QString &timelineJson);
  static QString loadProject();
  static QString exportTimeline(const QString &timelineJson, int height,
                                const QString &captionsSrt);
  static double exportProgress();
  static QString exportStill(const QString &timelineJson, double atSec);
  static bool cancelExport();
  static QString doctorJson();
  static QString latestCaptions();
  static QString jobCaptions(const QString &jobId, const QString &preset);
  static bool updateJobReview(const QString &jobId, const QString &clipsJson);
  static bool openProject(const QString &projectId);
  static QString listProjectsJson();
  static QString createProjectAt(const QString &path, const QString &name);
  static bool openProjectPath(const QString &path);
  static bool saveProjectAs(const QString &path, const QString &timelineJson);
  static QString currentProjectPath();
  static QString listRecentsJson();
  static bool addRecent(const QString &path);
  static int migrateSqliteIfNeeded();
  static bool relinkAsset(const QString &assetId, const QString &newPath);
};
