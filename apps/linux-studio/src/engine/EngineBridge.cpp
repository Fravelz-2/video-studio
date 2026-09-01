#include "engine/EngineBridge.h"
#include "studio_engine.h"

#include <QByteArray>

static QString takeCString(char *p) {
  if (!p)
    return {};
  QString s = QString::fromUtf8(p);
  studio_engine_string_free(p);
  return s;
}

bool EngineBridge::init() { return studio_engine_init() == 0; }

QString EngineBridge::version() {
  const char *v = studio_engine_version();
  return v ? QString::fromUtf8(v) : QString();
}

QString EngineBridge::lastError() {
  const QString s = takeCString(studio_engine_last_error());
  if (s.isEmpty())
    return QStringLiteral("Error desconocido del motor");
  return s;
}

QString EngineBridge::dataRoot() { return takeCString(studio_engine_data_root()); }

QString EngineBridge::hwEncoder() { return takeCString(studio_engine_hw_encoder()); }

QString EngineBridge::createProject(const QString &name) {
  const QByteArray utf8 = name.toUtf8();
  return takeCString(studio_engine_create_project(utf8.constData()));
}

QString EngineBridge::currentProject() { return takeCString(studio_engine_current_project()); }

QString EngineBridge::currentProjectName() {
  return takeCString(studio_engine_current_project_name());
}

QString EngineBridge::importFile(const QString &path, bool preferCopy) {
  const QByteArray utf8 = path.toUtf8();
  return takeCString(studio_engine_import_file(utf8.constData(), preferCopy ? 1 : 0));
}

QString EngineBridge::listAssetsJson() { return takeCString(studio_engine_list_assets_json()); }

QString EngineBridge::scrubPath(const QString &assetId) {
  const QByteArray utf8 = assetId.toUtf8();
  return takeCString(studio_engine_scrub_path(utf8.constData()));
}

QString EngineBridge::generateAssetThumb(const QString &assetId) {
  const QByteArray utf8 = assetId.toUtf8();
  return takeCString(studio_engine_generate_asset_thumb(utf8.constData()));
}

QString EngineBridge::extractFrame(const QString &assetId, double atSec, const QString &outPath) {
  const QByteArray id = assetId.toUtf8();
  const QByteArray out = outPath.toUtf8();
  return takeCString(studio_engine_extract_frame(id.constData(), atSec,
                                                 outPath.isEmpty() ? nullptr : out.constData()));
}

double EngineBridge::assetDuration(const QString &assetId) {
  const QByteArray utf8 = assetId.toUtf8();
  return studio_engine_asset_duration(utf8.constData());
}

bool EngineBridge::deleteAsset(const QString &assetId) {
  const QByteArray utf8 = assetId.toUtf8();
  return studio_engine_delete_asset(utf8.constData()) == 0;
}

bool EngineBridge::deleteAssetLocal(const QString &assetId, const QString &sourceHint) {
  const QByteArray utf8 = assetId.toUtf8();
  const QByteArray hint = sourceHint.toUtf8();
  return studio_engine_delete_asset_local(utf8.constData(),
                                          sourceHint.isEmpty() ? nullptr : hint.constData()) == 0;
}

int EngineBridge::proxyPendingCount() { return studio_engine_proxy_pending_count(); }

QString EngineBridge::proxyPendingJson() { return takeCString(studio_engine_proxy_pending_json()); }

qint64 EngineBridge::freeSpaceBytes() {
  return static_cast<qint64>(studio_engine_free_space_bytes());
}

QString EngineBridge::enqueueJob(const QString &assetId, const QString &preset,
                                 const QString &language, bool skipBed) {
  const QByteArray a = assetId.toUtf8();
  const QByteArray p = preset.toUtf8();
  const QByteArray l = language.toUtf8();
  return takeCString(
      studio_engine_enqueue_job(a.constData(), p.constData(), l.constData(), skipBed ? 1 : 0));
}

bool EngineBridge::cancelJob(const QString &jobId) {
  const QByteArray id = jobId.toUtf8();
  return studio_engine_cancel_job(id.constData()) == 0;
}

QString EngineBridge::listJobsJson() { return takeCString(studio_engine_list_jobs_json()); }

QString EngineBridge::jobStatusJson(const QString &jobId) {
  const QByteArray id = jobId.toUtf8();
  return takeCString(studio_engine_job_status(id.constData()));
}

bool EngineBridge::retryJob(const QString &jobId) {
  const QByteArray id = jobId.toUtf8();
  return studio_engine_retry_job(id.constData()) == 0;
}

QString EngineBridge::resumeJob(const QString &jobId, const QString &clipsJson) {
  const QByteArray id = jobId.toUtf8();
  const QByteArray clips = clipsJson.toUtf8();
  return takeCString(studio_engine_resume_job(id.constData(), clips.constData()));
}

bool EngineBridge::saveProject(const QString &timelineJson) {
  const QByteArray json = timelineJson.toUtf8();
  return studio_engine_save_project(json.constData()) == 0;
}

QString EngineBridge::loadProject() { return takeCString(studio_engine_load_project()); }

QString EngineBridge::exportTimeline(const QString &timelineJson, int height,
                                     const QString &captionsSrt) {
  const QByteArray json = timelineJson.toUtf8();
  const QByteArray srt = captionsSrt.toUtf8();
  return takeCString(studio_engine_export_timeline(json.constData(), height, srt.constData()));
}

double EngineBridge::exportProgress() { return studio_engine_export_progress(); }

QString EngineBridge::exportStill(const QString &timelineJson, double atSec) {
  const QByteArray json = timelineJson.toUtf8();
  return takeCString(studio_engine_export_still(json.constData(), atSec));
}

bool EngineBridge::cancelExport() { return studio_engine_cancel_export() == 0; }

QString EngineBridge::doctorJson() { return takeCString(studio_engine_doctor_json()); }

QString EngineBridge::latestCaptions() { return takeCString(studio_engine_latest_captions()); }

QString EngineBridge::jobCaptions(const QString &jobId, const QString &preset) {
  const QByteArray id = jobId.toUtf8();
  const QByteArray p = preset.toUtf8();
  return takeCString(studio_engine_job_captions(id.constData(), p.constData()));
}

bool EngineBridge::updateJobReview(const QString &jobId, const QString &clipsJson) {
  const QByteArray id = jobId.toUtf8();
  const QByteArray clips = clipsJson.toUtf8();
  return studio_engine_update_job_review(id.constData(), clips.constData()) == 0;
}

bool EngineBridge::openProject(const QString &projectId) {
  const QByteArray id = projectId.toUtf8();
  return studio_engine_open_project(id.constData()) == 0;
}

QString EngineBridge::listProjectsJson() { return takeCString(studio_engine_list_projects_json()); }

QString EngineBridge::createProjectAt(const QString &path, const QString &name) {
  const QByteArray p = path.toUtf8();
  const QByteArray n = name.toUtf8();
  return takeCString(studio_engine_create_project_at(p.constData(), n.constData()));
}

bool EngineBridge::openProjectPath(const QString &path) {
  const QByteArray utf8 = path.toUtf8();
  return studio_engine_open_project_path(utf8.constData()) == 0;
}

bool EngineBridge::saveProjectAs(const QString &path, const QString &timelineJson) {
  const QByteArray p = path.toUtf8();
  const QByteArray json = timelineJson.toUtf8();
  return studio_engine_save_project_as(p.constData(), json.constData()) == 0;
}

QString EngineBridge::currentProjectPath() {
  return takeCString(studio_engine_current_project_path());
}

QString EngineBridge::listRecentsJson() { return takeCString(studio_engine_list_recents_json()); }

bool EngineBridge::addRecent(const QString &path) {
  const QByteArray utf8 = path.toUtf8();
  return studio_engine_add_recent(utf8.constData()) == 0;
}

int EngineBridge::migrateSqliteIfNeeded() { return studio_engine_migrate_sqlite_if_needed(); }

bool EngineBridge::relinkAsset(const QString &assetId, const QString &newPath) {
  const QByteArray id = assetId.toUtf8();
  const QByteArray path = newPath.toUtf8();
  return studio_engine_relink_asset(id.constData(), path.constData()) == 0;
}
