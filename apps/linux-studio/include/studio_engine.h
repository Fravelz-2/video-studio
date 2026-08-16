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
char *studio_engine_import_file(const char *path, int prefer_copy);
char *studio_engine_list_assets_json(void);
char *studio_engine_scrub_path(const char *asset_id);
int studio_engine_proxy_pending_count(void);
long long studio_engine_free_space_bytes(void);
char *studio_engine_enqueue_job(const char *asset_id, const char *preset,
                                const char *language);
int studio_engine_cancel_job(const char *job_id);
char *studio_engine_list_jobs_json(void);
char *studio_engine_job_status(const char *job_id);

#ifdef __cplusplus
}
#endif
