#pragma once

#ifdef __cplusplus
extern "C" {
#endif

const char *studio_engine_version(void);
char *studio_engine_last_error(void);
void studio_engine_string_free(char *p);
int studio_engine_init(void);
char *studio_engine_hw_encoder(void);
char *studio_engine_data_root(void);
char *studio_engine_create_project(const char *name);
char *studio_engine_current_project(void);
char *studio_engine_current_project_name(void);
char *studio_engine_import_file(const char *path, int prefer_copy);
char *studio_engine_list_assets_json(void);
char *studio_engine_scrub_path(const char *asset_id);
char *studio_engine_generate_asset_thumb(const char *asset_id);
/// Extract one frame at `at_sec` from asset master/proxy. `out_path` may be null
/// (writes under data_root/tmp). Returns malloc'd output path, or null on error.
char *studio_engine_extract_frame(const char *asset_id, double at_sec, const char *out_path);
/// Media duration in seconds (0 on error / unknown).
double studio_engine_asset_duration(const char *asset_id);
int studio_engine_delete_asset(const char *asset_id);
/// Same as delete_asset, and also unlinks the original imported file on disk.
/// `source_hint` may be null (uses the path stored at import).
int studio_engine_delete_asset_local(const char *asset_id, const char *source_hint);
int studio_engine_proxy_pending_count(void);
char *studio_engine_proxy_pending_json(void);
long long studio_engine_free_space_bytes(void);
char *studio_engine_enqueue_job(const char *asset_id, const char *preset, const char *language,
                                int skip_bed);
int studio_engine_cancel_job(const char *job_id);
char *studio_engine_list_jobs_json(void);
char *studio_engine_job_status(const char *job_id);
int studio_engine_retry_job(const char *job_id);
char *studio_engine_resume_job(const char *job_id, const char *clips_json);
int studio_engine_save_project(const char *timeline_json);
char *studio_engine_load_project(void);
char *studio_engine_export_timeline(const char *timeline_json, int height,
                                    const char *captions_srt);
double studio_engine_export_progress(void);
char *studio_engine_export_still(const char *timeline_json, double at_sec);
int studio_engine_cancel_export(void);
char *studio_engine_doctor_json(void);
char *studio_engine_latest_captions(void);
char *studio_engine_job_captions(const char *job_id, const char *preset);
int studio_engine_update_job_review(const char *job_id, const char *clips_json);
int studio_engine_open_project(const char *project_id);
char *studio_engine_list_projects_json(void);
char *studio_engine_create_project_at(const char *path, const char *name);
int studio_engine_open_project_path(const char *path);
int studio_engine_save_project_as(const char *path, const char *timeline_json);
char *studio_engine_current_project_path(void);
char *studio_engine_list_recents_json(void);
int studio_engine_add_recent(const char *path);
int studio_engine_migrate_sqlite_if_needed(void);
int studio_engine_relink_asset(const char *asset_id, const char *new_path);

#ifdef __cplusplus
}
#endif
